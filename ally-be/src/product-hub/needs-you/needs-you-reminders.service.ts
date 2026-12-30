import { Inject, Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import { QuestionBudgetService } from '../question-budget/question-budget.service';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import type { DecisionCardRow } from '../decision-cards/decision-cards.store';
import { InterviewService } from '../interview/interview.service';
import {
  BET_DECISION_STORE,
  type BetDecisionStorePort,
  type HeldBetDecision,
} from '../interview/bet-decision.store';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  DAILY_EMAIL_HOUR_IST,
  EMAILED_UPDATE_KINDS,
  NEEDS_YOU_TICK,
  PASS_LIMITS,
} from './needs-you.constants';
import { HUB_MAILER, type HubMailerPort } from './needs-you.mailer';
import {
  daysWaiting,
  istDay,
  istHour,
  reminderDue,
  waitedLongEnough,
} from './needs-you.rules';
import { nextToAsk } from '../roles/hub-roles.rules';
import {
  NEEDS_YOU_STORE,
  type HeldCard,
  type NeedsYouStorePort,
  type NotificationRow,
} from './needs-you.store';

const envNumber = (name: string): number | null => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && process.env[name]?.trim() ? n : null;
};

/**
 * Reminders and the daily Needs you email (chunk 07), on the shared scheduler's 15-minute tick
 * (one replica per tick, its advisory lock).
 *
 *  - **Next person (12-25):** a passed card that waited Settings' working days goes to the next
 *    person Settings lists for its piece. Each person is asked once.
 *  - **Reminder:** when nobody is left to ask, its holder gets one nudge, as a Hub update. It
 *    isn't a second email: the next daily email carries it, marked as waiting
 *    longest ([FP-1059]: keep what waits on people manageable, one email a day at most).
 *  - **Daily email:** from 09:00 IST, once per person per IST day, only on days something waits.
 *    Since chunk 08 it also carries, once each, the Opportunity updates not yet read: your idea
 *    is an Opportunity, you lead one, you choose one's leader.
 *
 *  - **Strategy fit conflicts (chunk 09):** a conflict card the strategy owner settled on their
 *    feed comes back to its idea (the idea page also checks when it opens).
 *
 * Only people who hold PRODUCT_HUB are ever read, reminded or emailed (CONTEXT rule 9): with
 * nobody holding it, a tick reads one toggle list and stops.
 */
@Injectable()
export class NeedsYouRemindersService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    NeedsYouRemindersService.name,
  );

  constructor(
    @Inject(NEEDS_YOU_STORE) private readonly store: NeedsYouStorePort,
    @Inject(HUB_MAILER) private readonly mailer: HubMailerPort,
    private readonly toggles: FeatureToggleService,
    @Optional() private readonly interview?: InterviewService,
    @Optional()
    @Inject(BET_DECISION_STORE)
    private readonly bets?: BetDecisionStorePort,
    @Optional() private readonly decisionCards?: DecisionCardsService,
    /** 12-29: the day's questions for whoever decides (absent in older specs: no limit). */
    @Optional() private readonly budget?: QuestionBudgetService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register(
      NEEDS_YOU_TICK.interval,
      NEEDS_YOU_TICK.task,
      async () => {
        await this.tick();
      },
    );
  }

  async tick(now = new Date()): Promise<{ reminded: number; emailed: number }> {
    const holders = await this.holders();
    if (!holders.length) return { reminded: 0, emailed: 0 };
    await (this.interview?.syncAllConflicts() ?? Promise.resolve(0)).catch(
      (e) =>
        this.logger.warn(
          `[PRODUCT_HUB_NEEDS_YOU] conflicts not synced: ${(e as Error)?.message}`,
        ),
    );
    await (
      this.interview?.settleAllOpportunities?.() ?? Promise.resolve(0)
    ).catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_NEEDS_YOU] opportunities not settled: ${(e as Error)?.message}`,
      ),
    );
    // A run cut by a release (or an error) leaves an idea with no next question: restart it.
    await (this.interview?.restartFailedRuns?.() ?? Promise.resolve(0)).catch(
      (e) =>
        this.logger.warn(
          `[PRODUCT_HUB_NEEDS_YOU] failed runs not restarted: ${(e as Error)?.message}`,
        ),
    );
    const movedOn = await this.askNext(new Set(holders), now);
    const reminded =
      (await this.remind(holders, now)) + (await this.remindBets(holders, now));
    const emailed = await this.email(holders, now);
    if (movedOn || reminded || emailed) {
      this.logger.info(
        `[PRODUCT_HUB_NEEDS_YOU] movedOn=${movedOn} reminded=${reminded} emailed=${emailed}`,
      );
    }
    return { reminded, emailed };
  }

  private async holders(): Promise<number[]> {
    const ids = await this.toggles
      .listEnabledHolderIds(FeatureToggleKey.PRODUCT_HUB)
      .catch(() => [] as number[]);
    const out: number[] = [];
    for (const id of ids) {
      const on = await this.toggles
        .hasToggle(id, FeatureToggleKey.PRODUCT_HUB)
        .catch(() => false);
      if (on) out.push(id);
    }
    return out;
  }

  /** Moves each card that waited too long to the next person listed for its piece. */
  private async askNext(hub: ReadonlySet<number>, now: Date): Promise<number> {
    const due = (await this.store.waiting()).filter(
      (c) => c.heldSince && c.holderUserId != null,
    );
    if (!due.length) return 0;
    const workingDays = await this.store.reminderWorkingDays();
    const overrideMinutes = envNumber('PRODUCT_HUB_REMINDER_AFTER_MINUTES');
    let n = 0;
    for (const card of due) {
      const from = card.holderUserId!;
      if (
        !waitedLongEnough({
          since: new Date(card.heldSince!),
          now,
          workingDays,
          overrideMinutes,
        })
      )
        continue;
      const moves = await this.store.moves([card.id]);
      const next = nextToAsk(
        await this.store.answererIds(card),
        // The idea's owner is who asked; anyone it has been with had their turn.
        new Set([
          card.ownerUserId,
          from,
          ...moves
            .flatMap((m) => [m.fromUserId, m.toUserId])
            .filter((x): x is number => x != null),
        ]),
        hub,
      );
      if (next == null) continue;
      if (
        !(await this.store.passCard(
          card.id,
          { status: 'passed', holderUserId: from },
          next,
        ))
      )
        continue;
      await this.store.insertMove({
        questionId: card.id,
        ideaId: card.ideaId,
        kind: 'pass_on',
        fromUserId: null,
        toUserId: next,
        note: null,
      });
      const tell = (userId: number, text: string) =>
        this.store.notify({
          userId,
          kind: 'passed_to_you',
          ideaId: card.ideaId,
          questionId: card.id,
          actorUserId: null,
          text: text.slice(0, PASS_LIMITS.TEXT_MAX),
        });
      await tell(
        next,
        `A question on "${card.ideaTitle}" is with you now: nobody before you answered.`,
      );
      if (hub.has(from))
        await tell(
          from,
          `Your question on "${card.ideaTitle}" went to the next person.`,
        );
      n += 1;
    }
    return n;
  }

  private async remind(holders: number[], now: Date): Promise<number> {
    const cards = await this.store.unreminded(holders);
    if (!cards.length) return 0;
    const workingDays = await this.store.reminderWorkingDays();
    const minutes = envNumber('PRODUCT_HUB_REMINDER_AFTER_MINUTES');
    let n = 0;
    for (const card of cards) {
      if (!card.heldSince || card.holderUserId == null) continue;
      if (
        !reminderDue({
          heldSince: new Date(card.heldSince),
          remindedAt: card.remindedAt,
          now,
          workingDays,
          overrideMinutes: minutes,
        })
      )
        continue;
      if (!(await this.store.markReminded(card.id, card.holderUserId)))
        continue;
      await this.store.notify({
        userId: card.holderUserId,
        kind: 'reminder',
        ideaId: card.ideaId,
        questionId: card.id,
        actorUserId: null,
        text: `Still waiting on you: "${card.text}"`.slice(
          0,
          PASS_LIMITS.TEXT_MAX,
        ),
      });
      n += 1;
    }
    return n;
  }

  /** The same one reminder for an open "outside the strategy bets" decision. */
  private async remindBets(holders: number[], now: Date): Promise<number> {
    if (!this.bets) return 0;
    const open = await this.bets.unreminded(holders);
    if (!open.length) return 0;
    const workingDays = await this.store.reminderWorkingDays();
    const minutes = envNumber('PRODUCT_HUB_REMINDER_AFTER_MINUTES');
    let n = 0;
    for (const d of open) {
      if (d.deciderUserId == null) continue;
      if (
        !reminderDue({
          heldSince: new Date(d.createdAt),
          remindedAt: d.remindedAt ?? null,
          now,
          workingDays,
          overrideMinutes: minutes,
        })
      )
        continue;
      if (!(await this.bets.markReminded(d.id, d.deciderUserId))) continue;
      await this.store.notify({
        userId: d.deciderUserId,
        kind: 'reminder',
        ideaId: d.ideaId,
        questionId: null,
        actorUserId: null,
        text: `Still waiting on you: decide whether "${d.ideaTitle}" is worth doing outside the strategy bets`.slice(
          0,
          PASS_LIMITS.TEXT_MAX,
        ),
      });
      n += 1;
    }
    return n;
  }

  private async email(holders: number[], now: Date): Promise<number> {
    const hour =
      envNumber('PRODUCT_HUB_DAILY_EMAIL_HOUR_IST') ?? DAILY_EMAIL_HOUR_IST;
    if (istHour(now) < hour) return 0;
    const day = istDay(now);
    const contacts = await this.store.emails(holders);
    let n = 0;
    for (const userId of holders) {
      const to = contacts.get(userId)?.email;
      if (!to) continue;
      const held = await this.store.held(userId);
      const waiting = this.bets
        ? await this.bets.heldBy(userId).catch(() => [] as HeldBetDecision[])
        : [];
      const cards = this.budget
        ? await this.budget.only(userId, 'passed', held, (c) => c.id)
        : held;
      const bets = this.budget
        ? await this.budget.only(userId, 'bet', waiting, (b) => b.id)
        : waiting;
      const updates = await this.store.unemailedUpdates(
        userId,
        EMAILED_UPDATE_KINDS,
      );
      // Decision cards agents posted (Strategy, Agents v2 …) wait here too, in the order shown.
      const agentCards = this.decisionCards
        ? await this.decisionCards
            .waiting(userId)
            .catch(() => [] as DecisionCardRow[])
        : [];
      if (
        !cards.length &&
        !bets.length &&
        !updates.length &&
        !agentCards.length
      )
        continue;
      if (
        !(await this.store.claimDailyEmail(
          userId,
          day,
          cards.length + bets.length + updates.length + agentCards.length,
        ))
      )
        continue;
      const names = await this.store.names(cards.map((c) => c.ownerUserId));
      const sent = await this.mailer
        .send({
          to,
          subject: subjectFor(
            cards.length,
            updates.length,
            bets.length,
            agentCards.length,
          ),
          body: bodyFor(
            contacts.get(userId)?.name ?? null,
            cards,
            names,
            now,
            this.mailer.needsYouUrl(),
            updates,
            bets,
            agentCards,
          ),
        })
        .catch(() => false);
      if (sent) await this.store.markEmailed(updates.map((u) => u.id));
      if (sent) n += 1;
      else await this.store.releaseDailyEmail(userId, day);
    }
    return n;
  }
}

export const subjectFor = (
  n: number,
  updates = 0,
  bets = 0,
  agentCards = 0,
): string =>
  agentCards > 0
    ? n + bets + agentCards === 1
      ? '1 decision is waiting on you in the Product Hub'
      : `${n + bets + agentCards} decisions are waiting on you in the Product Hub`
    : subjectOld(n, updates, bets);

const subjectOld = (n: number, updates: number, bets: number): string =>
  n === 0 && bets > 0
    ? bets === 1
      ? '1 decision is waiting on you in the Product Hub'
      : `${bets} decisions are waiting on you in the Product Hub`
    : n === 0
      ? updates === 1
        ? 'An update from the Product Hub'
        : `${updates} updates from the Product Hub`
      : n + bets === 1
        ? '1 question is waiting on you in the Product Hub'
        : bets > 0
          ? `${n + bets} questions and decisions are waiting on you in the Product Hub`
          : `${n} questions are waiting on you in the Product Hub`;

const waitedFor = (since: Date, now: Date): string => {
  const days = daysWaiting(since, now);
  return days === 0
    ? 'since today'
    : days === 1
      ? 'waiting 1 day'
      : `waiting ${days} days`;
};

/** Plain text: what waits, longest first, about 30 seconds each, and the link. */
export function bodyFor(
  name: string | null,
  cards: HeldCard[],
  owners: Map<number, string | null>,
  now: Date,
  url: string,
  updates: NotificationRow[] = [],
  bets: HeldBetDecision[] = [],
  agentCards: DecisionCardRow[] = [],
): string {
  const sorted = [...cards].sort(
    (a, b) =>
      new Date(a.heldSince ?? a.createdAt).getTime() -
      new Date(b.heldSince ?? b.createdAt).getTime(),
  );
  const lines = sorted.map((c) => {
    const waited = waitedFor(new Date(c.heldSince ?? c.createdAt), now);
    const owner = owners.get(c.ownerUserId) ?? c.ownerName ?? 'a colleague';
    return `- "${c.text}"\n  ${owner}'s idea "${c.ideaTitle}" · ${waited}`;
  });
  const n = cards.length;
  // "Outside the strategy bets" decisions the product owner makes, oldest first.
  const decisions = bets.length
    ? [
        bets.length === 1
          ? 'One decision is yours: is this idea worth doing outside the strategy bets?'
          : `${bets.length} decisions are yours: are these ideas worth doing outside the strategy bets?`,
        '',
        ...bets.map(
          (d) =>
            `- "${d.ideaTitle}" (${d.ownerName ?? 'a colleague'}'s idea) · ${waitedFor(new Date(d.createdAt), now)}\n  Their reason: "${d.reason.slice(0, 300)}"`,
        ),
        '',
      ]
    : [];
  // Cards from agents, in the order Decisions shows them (priority, then oldest).
  const fromAgents = agentCards.length
    ? [
        agentCards.length === 1
          ? 'One decision from an agent is waiting:'
          : `${agentCards.length} decisions from agents are waiting:`,
        '',
        ...agentCards.map(
          (c) => `- "${c.title}" · ${waitedFor(new Date(c.createdAt), now)}`,
        ),
        '',
      ]
    : [];
  // Chunk 08: Opportunity updates, each once, after the questions.
  const news = updates.length
    ? [
        updates.length === 1 ? 'An update:' : 'Updates:',
        ...updates.map((u) => `- ${u.text}`),
        '',
      ]
    : [];
  return [
    `Hi${name ? ` ${name}` : ''},`,
    '',
    ...(n === 0
      ? []
      : [
          n === 1
            ? 'One question only you can answer is waiting. It takes about 30 seconds.'
            : `${n} questions only you can answer are waiting. Each takes about 30 seconds.`,
          '',
          ...lines,
          '',
        ]),
    ...decisions,
    ...fromAgents,
    ...news,
    `Open Needs you: ${url}`,
    '',
    'You get this email only on days something is waiting on you.',
  ].join('\n');
}
