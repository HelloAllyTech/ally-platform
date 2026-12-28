import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CheckupService } from 'src/bot-draft/checkup/checkup.service';
import { GapsService } from 'src/bot-draft/gaps/gaps.service';
import { ReadinessService } from 'src/bot-draft/home/readiness/readiness';
import { InboxService } from 'src/chatbot/inbox/inbox.service';
import { ListRecordsService } from 'src/chatbot/lists/list-records.service';
import type { ScopedBot } from '../across/cross-bot-scope';
import { openLink } from '../across/open-links';
import { type CopilotTextLanguage, copilotText } from '../texts/copilot-texts';
import { waitText } from './report-schedule';

/**
 * AF3-R "Needs you" (TEXTS-AF3 §3): what waits on the builder across their bots, found by code
 * from the screens' own reads, never by a model. Safety first, then people waiting, then the
 * rest; at most `NEEDS_YOU_SHOWN`, then "and {n} more". Crisis alerting is untouched: a safety
 * item only reminds (NY-12).
 */
export const NEEDS_YOU_SHOWN = 8;
/** NY-8 counts questions last asked in this window. */
const WEEK_MS = 7 * 86_400_000;

export interface NeedsYouItem {
  text_id: string;
  values: Record<string, string | number>;
  /** 0 = safety, 1 = people waiting, 2 = the rest. */
  rank: number;
  bot: string;
  open: string;
}

/** The order the list shows: safety, then waiting (longest first), then the rest by bot. */
export function orderNeedsYou(items: NeedsYouItem[]): NeedsYouItem[] {
  return [...items].sort(
    (a, b) =>
      a.rank - b.rank ||
      Number(b.values.minutes ?? 0) - Number(a.values.minutes ?? 0) ||
      a.bot.localeCompare(b.bot),
  );
}

/** The list as lines in the person's language: NY-1, the items, NY-10, NY-12; or NY-11. */
export function needsYouLines(
  items: NeedsYouItem[],
  lang: CopilotTextLanguage,
): { text: string; open?: string; bot?: string }[] {
  if (!items.length) return [{ text: copilotText('NY-11', lang) }];
  const ordered = orderNeedsYou(items);
  const shown = ordered.slice(0, NEEDS_YOU_SHOWN);
  const lines: { text: string; open?: string; bot?: string }[] = [
    { text: copilotText('NY-1', lang, { n: items.length }) },
    ...shown.map((i) => ({
      text: copilotText(i.text_id, lang, {
        ...i.values,
        ...(i.text_id === 'NY-3'
          ? { wait: waitText(Number(i.values.minutes), lang) }
          : {}),
      }),
      open: i.open,
      bot: i.bot,
    })),
  ];
  if (ordered.length > shown.length)
    lines.push({
      text: copilotText('NY-10', lang, { n: ordered.length - shown.length }),
    });
  if (items.some((i) => i.rank === 0))
    lines.push({ text: copilotText('NY-12', lang) });
  return lines;
}

/** The screens' reads it takes, so the spec can give its own. */
export interface NeedsYouReads {
  safetyUnseen(botId: string): Promise<number>;
  waiting(botId: string): Promise<{ n: number; minutes: number }>;
  callbacks(botId: string, userId: number): Promise<number>;
  fullEvents(
    botId: string,
    userId: number,
  ): Promise<{ event: string; taken: number; seats: number }[]>;
  leftToDo(botId: string): Promise<number>;
  failedChecks(botId: string): Promise<string[]>;
  unansweredThisWeek(botId: string, now: Date): Promise<number>;
}

/** Every item for the scope's bots, from the reads. A read that fails leaves its item out. */
export async function needsYouOf(
  reads: NeedsYouReads,
  bots: ScopedBot[],
  userId: number,
  now = new Date(),
  onError: (what: string, error: unknown) => void = () => undefined,
): Promise<NeedsYouItem[]> {
  const items: NeedsYouItem[] = [];
  const safe = async <T>(what: string, run: () => Promise<T>, none: T) => {
    try {
      return await run();
    } catch (error) {
      onError(what, error);
      return none;
    }
  };
  for (const bot of bots) {
    const at = (screen: Parameters<typeof openLink>[1]) =>
      openLink(bot.id, screen);
    const add = (
      text_id: string,
      rank: number,
      values: NeedsYouItem['values'],
      open: string,
    ) =>
      items.push({
        text_id,
        rank,
        values: { bot: bot.name, ...values },
        bot: bot.name,
        open,
      });
    const safety = await safe('safety', () => reads.safetyUnseen(bot.id), 0);
    if (safety > 0) add('NY-2', 0, { n: safety }, inboxOf(bot.id, 'all'));
    const waiting = await safe('waiting', () => reads.waiting(bot.id), {
      n: 0,
      minutes: 0,
    });
    if (waiting.n > 0)
      add(
        'NY-3',
        1,
        { n: waiting.n, minutes: waiting.minutes },
        inboxOf(bot.id, 'needs_person'),
      );
    const callbacks = await safe(
      'callbacks',
      () => reads.callbacks(bot.id, userId),
      0,
    );
    if (callbacks > 0) add('NY-4', 2, { n: callbacks }, at('lists'));
    for (const e of await safe(
      'events',
      () => reads.fullEvents(bot.id, userId),
      [],
    ))
      add(
        'NY-5',
        2,
        { event: e.event, taken: e.taken, seats: e.seats },
        at('lists'),
      );
    if (bot.status === 'draft') {
      const left = await safe('readiness', () => reads.leftToDo(bot.id), 0);
      if (left > 0) add('NY-6', 2, { n: left }, at('overview'));
    }
    for (const check of await safe(
      'checkup',
      () => reads.failedChecks(bot.id),
      [],
    ))
      add('NY-7', 2, { check }, at('tests'));
    const unanswered = await safe(
      'gaps',
      () => reads.unansweredThisWeek(bot.id, now),
      0,
    );
    if (unanswered > 0) add('NY-8', 2, { n: unanswered }, at('knowledge'));
  }
  return items;
}

/** The Inbox, held to one bot and one view (the Inbox's own query parameters). */
const inboxOf = (botId: string, view: 'all' | 'needs_person') =>
  `/assistants/${botId}?section=conversations&view=${view}`;

/** How many failed checks one bot shows, at most: the list stays short. */
const FAILED_CHECKS_SHOWN = 2;

/**
 * The live reads: the Inbox's counts (as the person: its "not looked at yet" is theirs), the
 * call-back and event lists' own queries, Readiness, the last Checkup and the Gaps screen.
 * Must run with the person's auth context set (the gateway does; the scheduler sets it).
 */
@Injectable()
export class NeedsYouService implements NeedsYouReads {
  private readonly logger = new Logger(NeedsYouService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly inbox: InboxService,
    private readonly lists: ListRecordsService,
    private readonly readiness: ReadinessService,
    @Optional() private readonly checkup?: CheckupService,
    @Optional() private readonly gaps?: GapsService,
  ) {}

  /** Every item across the bots, ordered. */
  async items(bots: ScopedBot[], userId: number, now = new Date()) {
    return orderNeedsYou(
      await needsYouOf(this, bots, userId, now, (what, error) =>
        this.logger.warn(
          `[NEEDS_YOU] ${what} read failed: ${String((error as Error)?.message ?? error).slice(0, 160)}`,
        ),
      ),
    );
  }

  async safetyUnseen(botId: string): Promise<number> {
    return (await this.inbox.counts([botId], botId)).safety;
  }

  /** The Inbox's "Waiting for you" count, and how long the first of them has waited. */
  async waiting(botId: string): Promise<{ n: number; minutes: number }> {
    const counts = await this.inbox.counts([botId], botId);
    const n = counts.people.needsPerson;
    if (!n) return { n: 0, minutes: 0 };
    // The Inbox lists these rows without their time; the same filter, its oldest one.
    const [row] = await this.db.query(
      `SELECT EXTRACT(EPOCH FROM now() - min(c.needs_person_since)) / 60 AS minutes
         FROM chatbot_conversations c
        WHERE c.chatbot_id = $1 AND c.needs_person_since IS NOT NULL
          AND c.handled_by_user_id IS NULL`,
      [botId],
    );
    return { n, minutes: Math.round(Number(row?.minutes ?? 0)) };
  }

  async callbacks(botId: string, userId: number): Promise<number> {
    const got = await this.listOrNone(botId, 'callback_requests', userId, {
      filters: [{ field: 'status', op: 'eq', value: 'requested' }],
      limit: 1,
    });
    return got?.total ?? 0;
  }

  async fullEvents(botId: string, userId: number) {
    const events = await this.listOrNone(botId, 'events', userId, {
      limit: 100,
    });
    if (!events?.records.length) return [];
    const booked = await this.lists.bookedOf(
      botId,
      'events',
      events.records.map((r) => r.id),
    );
    return events.records
      .map((r) => ({ r, b: booked.get(r.id) }))
      .filter(({ b }) => b?.capacity && b.max > 0 && b.booked >= b.max)
      .map(({ r, b }) => ({ event: r.title, taken: b!.booked, seats: b!.max }));
  }

  async leftToDo(botId: string): Promise<number> {
    return (await this.readiness.get(botId)).leftToDo;
  }

  async failedChecks(botId: string): Promise<string[]> {
    const last = await this.checkup?.latestFor(botId);
    if (!last || last.run.status !== 'done') return [];
    return [
      ...new Set(
        last.results.filter((r) => r.verdict === 'fail').map((r) => r.question),
      ),
    ].slice(0, FAILED_CHECKS_SHOWN);
  }

  async unansweredThisWeek(botId: string, now: Date): Promise<number> {
    const view = await this.gaps?.list(botId);
    return (view?.gaps ?? []).filter(
      (g) =>
        g.kind === 'real' &&
        g.lastAt &&
        now.getTime() - new Date(g.lastAt).getTime() < WEEK_MS,
    ).length;
  }

  /** A list's own query, or nothing when the bot has no such list. */
  private async listOrNone(
    botId: string,
    key: string,
    userId: number,
    q: Parameters<ListRecordsService['query']>[3],
  ) {
    try {
      return await this.lists.query(botId, key, { kind: 'user', userId }, q);
    } catch (error) {
      if ((error as { status?: number })?.status === 404) return null;
      const code = (error as { response?: { errorCode?: string } })?.response
        ?.errorCode;
      if (code === 'not_found' || code === 'list_not_found') return null;
      throw error;
    }
  }
}
