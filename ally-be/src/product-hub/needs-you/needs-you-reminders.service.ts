import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  DAILY_EMAIL_HOUR_IST,
  NEEDS_YOU_TICK,
  PASS_LIMITS,
} from './needs-you.constants';
import { HUB_MAILER, type HubMailerPort } from './needs-you.mailer';
import { daysWaiting, istDay, istHour, reminderDue } from './needs-you.rules';
import {
  NEEDS_YOU_STORE,
  type HeldCard,
  type NeedsYouStorePort,
} from './needs-you.store';

const envNumber = (name: string): number | null => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && process.env[name]?.trim() ? n : null;
};

/**
 * Reminders and the daily Needs you email (chunk 07), on the shared scheduler's 15-minute tick
 * (one replica per tick, its advisory lock).
 *
 *  - **Reminder:** a passed card that waited Settings' working days gets one nudge, as a Hub update
 *    to its holder. It isn't a second email: the next daily email carries it, marked as waiting
 *    longest ([FP-1059]: keep what waits on people manageable, one email a day at most).
 *  - **Daily email:** from 09:00 IST, once per person per IST day, only on days something waits.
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
    const reminded = await this.remind(holders, now);
    const emailed = await this.email(holders, now);
    if (reminded || emailed) {
      this.logger.info(
        `[PRODUCT_HUB_NEEDS_YOU] reminded=${reminded} emailed=${emailed}`,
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
      const cards = await this.store.held(userId);
      if (!cards.length) continue;
      if (!(await this.store.claimDailyEmail(userId, day, cards.length)))
        continue;
      const names = await this.store.names(cards.map((c) => c.ownerUserId));
      const sent = await this.mailer
        .send({
          to,
          subject: subjectFor(cards.length),
          body: bodyFor(
            contacts.get(userId)?.name ?? null,
            cards,
            names,
            now,
            this.mailer.needsYouUrl(),
          ),
        })
        .catch(() => false);
      if (sent) n += 1;
      else await this.store.releaseDailyEmail(userId, day);
    }
    return n;
  }
}

export const subjectFor = (n: number): string =>
  n === 1
    ? '1 question is waiting on you in the Product Hub'
    : `${n} questions are waiting on you in the Product Hub`;

/** Plain text: what waits, longest first, about 30 seconds each, and the link. */
export function bodyFor(
  name: string | null,
  cards: HeldCard[],
  owners: Map<number, string | null>,
  now: Date,
  url: string,
): string {
  const sorted = [...cards].sort(
    (a, b) =>
      new Date(a.heldSince ?? a.createdAt).getTime() -
      new Date(b.heldSince ?? b.createdAt).getTime(),
  );
  const lines = sorted.map((c) => {
    const days = daysWaiting(new Date(c.heldSince ?? c.createdAt), now);
    const waited =
      days === 0
        ? 'since today'
        : days === 1
          ? 'waiting 1 day'
          : `waiting ${days} days`;
    const owner = owners.get(c.ownerUserId) ?? c.ownerName ?? 'a colleague';
    return `- "${c.text}"\n  ${owner}'s idea "${c.ideaTitle}" · ${waited}`;
  });
  const n = cards.length;
  return [
    `Hi${name ? ` ${name}` : ''},`,
    '',
    n === 1
      ? 'One question only you can answer is waiting. It takes about 30 seconds.'
      : `${n} questions only you can answer are waiting. Each takes about 30 seconds.`,
    '',
    ...lines,
    '',
    `Open Needs you: ${url}`,
    '',
    'You get this email only on days something is waiting on you.',
  ].join('\n');
}
