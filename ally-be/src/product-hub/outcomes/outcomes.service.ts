import { Inject, Injectable, OnModuleInit, Optional } from '@nestjs/common';
import {
  AnalyticsAgentService,
  type AnalyticsTotalsAnswer,
} from 'src/analytics-agent/service/analytics-agent.service';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  DecisionCardRetry,
  DecisionCardsService,
} from '../decision-cards/decision-cards.service';
import type { DecisionCardRow } from '../decision-cards/decision-cards.store';
import { GENERATOR_LIMITS } from '../generator/generator.constants';
import { waitedLongEnough } from '../needs-you/needs-you.rules';
import {
  OWNER_DECISION_STORE,
  type OwnerDecisionStorePort,
} from '../owner-decisions/owner-decisions.store';
import { askReport } from './bet-result.rules';
import { HubBetResultsService } from './bet-result.service';
import {
  OUTCOME_ANSWERS,
  OUTCOME_LIMITS,
  type OutcomeFigure,
} from './outcomes.constants';
import {
  canRepeat,
  cardRef,
  checkOfRef,
  figureFrom,
  figureQuestion,
  noFigure,
  OUTCOME_SOURCE,
  outcomeCard,
} from './outcomes.rules';
import {
  OUTCOME_STORE,
  type OpenOutcomeCheck,
  type OutcomeStorePort,
} from './outcomes.store';

const WEEK_MS = 7 * 86_400_000;

/**
 * What became of the Hub agent's accepted proposals (12-25, owner): the success signal's figure on
 * the day of the accept, and "Did this solve the problem?" in Decisions some weeks after release.
 * Its leader is asked; without one who holds the Hub, or with no answer within Settings' working
 * days, the product owners are (the first answer settles it).
 * 12-30: one with a bet is asked on the bet's own day, with what its metric did (`bet-result.*`); the
 * agent reads those results before it writes and ranks.
 */
@Injectable()
export class HubOutcomesService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(HubOutcomesService.name);

  constructor(
    @Inject(OUTCOME_STORE) private readonly store: OutcomeStorePort,
    private readonly cards: DecisionCardsService,
    @Inject(OWNER_DECISION_STORE)
    private readonly people: Pick<OwnerDecisionStorePort, 'ownerIds'>,
    private readonly toggles: FeatureToggleService,
    @Optional() private readonly analytics?: AnalyticsAgentService,
    /** 12-30: the bets' results (absent in older specs). */
    @Optional() private readonly bets?: HubBetResultsService,
  ) {}

  onModuleInit(): void {
    this.cards.registerResume(OUTCOME_SOURCE, (card) => this.answered(card), {
      reopenable: false,
    });
  }

  /** After an accept commits. Never throws: the accept stands with or without a figure. */
  async captureBefore(opportunityId: string): Promise<void> {
    try {
      const o = await this.store.toCapture(opportunityId);
      if (o)
        await this.store.saveBefore(
          opportunityId,
          await this.figureBefore(o.signal),
        );
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_OUTCOME] opportunity=${opportunityId} no figure saved: ${(e as Error)?.message}`,
      );
    }
  }

  /** On the Hub agent's tick: asks what is due, and moves on or takes back what waits. */
  async advance(now: Date): Promise<void> {
    await this.store.openDue(
      new Date(now.getTime() - OUTCOME_LIMITS.ASK_AFTER_WEEKS * WEEK_MS),
      now,
    );
    const open = await this.store.open();
    if (!open.length) return;
    const workingDays = await this.store.reminderWorkingDays();
    const owners = await this.withHub(await this.people.ownerIds());
    for (const c of open)
      try {
        await this.tend(c, owners, workingDays, now);
      } catch (e) {
        this.logger.warn(
          `[PRODUCT_HUB_OUTCOME] check=${c.id} not moved on: ${(e as Error)?.message}`,
        );
      }
  }

  private async tend(
    c: OpenOutcomeCheck,
    owners: number[],
    workingDays: number,
    now: Date,
  ): Promise<void> {
    if (!c.live) {
      await this.withdrawCards(c.id, c.askedUserIds);
      return this.store.withdraw(c.id);
    }
    const read =
      c.page && c.opportunityId
        ? await this.bets?.one(c.opportunityId, now)
        : null;
    const bet = read ? { page: read.bet.page, result: read.result } : null;
    // Asked once the metric has its value, so the builder reports with the number in front of them.
    if (bet && !c.askedUserIds.length && !askReport(bet.result, bet.page, now))
      return;
    let asked = c.askedUserIds;
    const next = await this.nextAsked(c, owners, workingDays, now);
    if (next.length) {
      if (!(await this.store.ask(c.id, asked, [...asked, ...next], now)))
        return;
      // A leader who is a product owner keeps the card they have.
      await this.withdrawCards(
        c.id,
        asked.filter((id) => !owners.includes(id)),
      );
      asked = [...asked, ...next];
    }
    if (!asked.length) return;
    const figureAfter = bet
      ? null
      : (c.figureAfter ??
        (await this.store.saveAfter(
          c.id,
          await this.figureAfter(c.figureBefore),
        )));
    // Posting the same card twice is safe, so a post that failed is made good on the next tick.
    for (const userId of asked)
      await this.cards.post(outcomeCard({ ...c, figureAfter, bet }, userId));
  }

  /** Who is asked now, besides those already asked. */
  private async nextAsked(
    c: OpenOutcomeCheck,
    owners: number[],
    workingDays: number,
    now: Date,
  ): Promise<number[]> {
    if (!c.askedUserIds.length) {
      const leader =
        c.leaderUserId == null ? [] : await this.withHub([c.leaderUserId]);
      return leader.length ? leader : owners;
    }
    const late =
      waitedLongEnough({ since: new Date(c.movedAt), now, workingDays }) ||
      !(await this.withHub(c.askedUserIds)).length;
    return late ? owners.filter((id) => !c.askedUserIds.includes(id)) : [];
  }

  private async answered(card: DecisionCardRow): Promise<void> {
    const answer = OUTCOME_ANSWERS.find((a) => a === card.answer?.optionKey);
    if (!answer)
      throw new DecisionCardRetry(
        'Choose one of the answers. A note can go with it.',
      );
    const note = card.answer?.text?.trim() || null;
    if (note && note.length > OUTCOME_LIMITS.NOTE_MAX)
      throw new DecisionCardRetry(
        `Keep the note to ${OUTCOME_LIMITS.NOTE_MAX} characters.`,
      );
    const id = checkOfRef(card.externalRef);
    const asked = await this.store.settle(
      id,
      answer,
      note,
      card.answeredBy ?? card.recipientUserId,
      new Date(),
    );
    // Null: another product owner answered first, and theirs stands.
    if (asked) await this.withdrawCards(id, asked);
  }

  private async figureBefore(signal: string | null): Promise<OutcomeFigure> {
    if (!signal?.trim())
      return noFigure('The proposal names no success signal.', new Date());
    return this.figure((a) => a.askTotals(figureQuestion(signal)));
  }

  /** The same query as before: a new one could count something else. */
  private async figureAfter(
    before: OutcomeFigure | null,
  ): Promise<OutcomeFigure> {
    if (!canRepeat(before))
      return noFigure('There is no figure to compare with.', new Date());
    return this.figure((a) => a.repeatTotals(before.sql));
  }

  /** A figure, or why there is none. Totals only, never a person. */
  private async figure(
    look: (a: AnalyticsAgentService) => Promise<AnalyticsTotalsAnswer>,
  ): Promise<OutcomeFigure> {
    const now = new Date();
    let timer: NodeJS.Timeout | undefined;
    try {
      if (!this.analytics) throw new Error('no Analytics Agent');
      const out = await Promise.race([
        look(this.analytics),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('no answer in time')),
            GENERATOR_LIMITS.ANALYTICS_QUESTION_TIMEOUT_MS,
          );
        }),
      ]);
      return figureFrom(out, now);
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_OUTCOME] figure not looked up: ${(e as Error)?.message}`,
      );
      return noFigure("The figure couldn't be looked up.", now);
    } finally {
      clearTimeout(timer);
    }
  }

  private async withdrawCards(id: string, userIds: number[]): Promise<void> {
    for (const userId of userIds)
      await this.cards.withdraw(OUTCOME_SOURCE, cardRef(id, userId));
  }

  private async withHub(userIds: number[]): Promise<number[]> {
    const out: number[] = [];
    for (const id of userIds)
      if (
        await this.toggles
          .hasToggle(id, FeatureToggleKey.PRODUCT_HUB)
          .catch(() => false)
      )
        out.push(id);
    return out;
  }
}
