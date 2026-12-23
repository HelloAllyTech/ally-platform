import { versionOf } from 'src/bot-draft/home/home-fields';
import type { ScopedBot } from '../across/cross-bot-scope';
import type { CopilotRunClaims } from '../gateway/copilot-run-token.service';
import type { CopilotCoreDeps } from '../gateway/copilot-deps';
import {
  type ScreenRead,
  type ScreenTool,
  str,
} from '../gateway/screen-tools/screen-tool';
import type { NeedsYouItem } from './needs-you';
import {
  REPORT_WHATS,
  type ReportWhat,
  type ScheduleWhen,
  WATCH_FREQUENCIES,
  type WatchCondition,
  type WatchFrequency,
  conditionText,
  everyText,
  nextDue,
  nextText,
  reportWhenOf,
  whatText,
  whenText,
} from './report-schedule';

/** AF3-R: what the gateway needs for reports, watches and "Needs you"; absent in a sandbox. */
export interface CopilotReportsDeps {
  needsYou(userId: number, bots: ScopedBot[]): Promise<NeedsYouItem[]>;
  list(chatbotId: string, userId: number): Promise<StoredSchedule[]>;
  create(input: {
    chatbotId: string;
    userId: number;
    kind: 'report' | 'watch';
    what: string;
    watch: WatchCondition | null;
    when: ScheduleWhen;
    once: boolean;
  }): Promise<StoredSchedule>;
  stop(id: string, userId: number): Promise<boolean>;
  /** An event of a bot's events list by its name, for event_full. */
  findEvent(
    botId: string,
    name: string,
    userId: number,
  ): Promise<{ id: string; title: string } | null>;
  /** A bot's list by its key or label, for list_entry. */
  findList(
    botId: string,
    name: string,
  ): Promise<{ key: string; label: string } | null>;
}

export interface StoredSchedule extends ScheduleWhen {
  id: string;
  kind: 'report' | 'watch';
  what: string;
  watch: WatchCondition | null;
  once: boolean;
  nextRunAt: Date | string | null;
}

export const REPORT_LOOK_TOOLS = ['needs_you', 'my_reports'] as const;
export const REPORT_TOOLS = [
  'schedule_report',
  'watch_for',
  'stop_report',
] as const;

/** How many reports and watches one person keeps on one bot. */
export const SCHEDULES_KEPT = 10;

const off = { ok: false, refused: 'reports_off', code: 'off' } as const;

/** `needs_you` (look): every item across the scope's bots, ordered, each with Open. */
export async function needsYouTool(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<Record<string, unknown>> {
  await deps.access.assertMember(claims.chatbotId, claims.userId);
  if (!deps.reports || !deps.across) return off;
  const scope = await deps.across.scope(claims.userId, claims.chatbotId);
  const items = await deps.reports.needsYou(claims.userId, scope.bots);
  return {
    ok: true,
    total: items.length,
    items: items.map((i) => ({
      text_id: i.text_id,
      values: i.values,
      bot: i.bot,
      open: i.open,
    })),
    crisis_alerts:
      'unchanged: they still reach the team at once; this list only reminds',
    where: 'Inbox',
  };
}

/** `my_reports` (look): this person's reports and watches on this bot. */
export async function myReportsTool(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<Record<string, unknown>> {
  await deps.access.assertMember(claims.chatbotId, claims.userId);
  if (!deps.reports) return off;
  const rows = await deps.reports.list(claims.chatbotId, claims.userId);
  return {
    ok: true,
    reports: rows
      .filter((r) => r.kind === 'report')
      .map((r) => ({
        id: r.id,
        what: r.what,
        when: whenOf(r),
        next: r.nextRunAt,
      })),
    watches: rows
      .filter((r) => r.kind === 'watch')
      .map((r) => ({
        id: r.id,
        watch: r.watch,
        every: r.frequency,
        once: r.once,
      })),
  };
}

const whenOf = (r: ScheduleWhen): ScheduleWhen => ({
  frequency: r.frequency,
  time: r.time,
  weekday: r.weekday,
  monthDay: r.monthDay,
});

// ── cards ─────────────────────────────────────────────────────────────

const PART = { kind: 'copilot_reports', key: 'reports', label: 'Reports' };

/** What a stored report or watch looks like on a card and in its read-back. */
function shownOf(r: StoredSchedule): Record<string, unknown> {
  return r.kind === 'report'
    ? { what: whatText(r.what as ReportWhat, 'en'), every: whenText(r, 'en') }
    : {
        watch: conditionText(r.watch!, 'en'),
        every: everyText(r.frequency as WatchFrequency, 'en'),
        once: r.once,
      };
}

async function readPlan(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  plan: Record<string, any>,
): Promise<ScreenRead> {
  const rows = await deps.reports!.list(claims.chatbotId, claims.userId);
  const match = rows.find((r) =>
    plan.id
      ? r.id === plan.id
      : r.kind === plan.kind &&
        (plan.kind === 'report'
          ? r.what === plan.what
          : versionOf(r.watch) === versionOf(plan.watch)),
  );
  const shown = match ? shownOf(match) : null;
  return { shown, version: versionOf({ ids: rows.map((r) => r.id) }) };
}

const scheduleReport: ScreenTool = {
  name: 'schedule_report',
  async propose(deps, claims, args) {
    if (!deps.reports)
      return { refused: 'Reports are not on here.', code: 'refused' };
    const what = str(args.what, 40) || 'weekly_report';
    if (!(REPORT_WHATS as readonly string[]).includes(what))
      return {
        refused:
          'I can post the weekly report, a morning brief or the needs-you list.',
        code: 'wrong_shape',
      };
    const when = reportWhenOf(args, what as ReportWhat);
    if ('refused' in when)
      return { refused: when.refused, code: 'wrong_shape' };
    const rows = await deps.reports.list(claims.chatbotId, claims.userId);
    if (rows.some((r) => r.kind === 'report' && r.what === what))
      return {
        refused: 'You get that one already: change or stop it.',
        code: 'unchanged',
      };
    if (rows.length >= SCHEDULES_KEPT)
      return {
        refused: `You have ${SCHEDULES_KEPT} already: stop one first.`,
        code: 'refused',
      };
    const now = await readPlan(deps, claims, { kind: 'report', what });
    const stored = {
      kind: 'report',
      what,
      watch: null,
      once: false,
      ...when,
    } as StoredSchedule;
    return {
      part: PART,
      label: 'A scheduled report in this chat',
      before: null,
      after: shownOf(stored),
      plan: { kind: 'report', what, when },
      version: now.version,
      inverse: null,
      noUndo: 'Ask me to stop it any time.',
      reason: `Posted here only, never to a visitor. The first one: ${nextText(nextDue(when, new Date()), when, 'en')}.`,
    };
  },
  async write(deps, claims, plan) {
    const row = await deps.reports!.create({
      chatbotId: claims.chatbotId,
      userId: claims.userId,
      kind: 'report',
      what: plan.what,
      watch: null,
      when: plan.when,
      once: false,
    });
    return { inverse: { tool: 'stop_report', args: { id: row.id } } };
  },
  read: readPlan,
};

const watchFor: ScreenTool = {
  name: 'watch_for',
  async propose(deps, claims, args) {
    if (!deps.reports || !deps.across)
      return { refused: 'Watches are not on here.', code: 'refused' };
    const kind = str(args.kind, 30);
    const cant = {
      refused:
        "I can't watch for that. I can watch counts on the screens: people waiting, safety moments, a list's entries, an event's seats.",
      code: 'wrong_shape' as const,
    };
    const scope = await deps.across.scope(claims.userId, claims.chatbotId);
    const name = str(args.bot, 120);
    const bot = name
      ? scope.bots.find((b) => b.name.toLowerCase() === name.toLowerCase())
      : scope.bots.find((b) => b.home);
    if (!bot)
      return {
        refused:
          "I can only watch bots you work on, and that isn't one of them.",
        code: 'refused',
      };
    let watch: WatchCondition;
    if (kind === 'event_full') {
      const event = await deps.reports.findEvent(
        bot.id,
        str(args.event, 200),
        claims.userId,
      );
      if (!event)
        return {
          refused: `I couldn't find that event in ${bot.name}'s events.`,
          code: 'gone',
        };
      watch = { kind, bot: bot.id, event: event.id, eventName: event.title };
    } else if (kind === 'list_entry') {
      const list = await deps.reports.findList(bot.id, str(args.list, 120));
      if (!list)
        return {
          refused: `I couldn't find that list in ${bot.name}.`,
          code: 'gone',
        };
      watch = { kind, bot: bot.id, list: list.key, listLabel: list.label };
    } else if (kind === 'waiting') {
      watch = {
        kind,
        bot: bot.id,
        n: clampInt(args.n, 0, 1000, 0),
        minutes: clampInt(args.minutes, 5, 1440, 60),
      };
    } else if (kind === 'safety_unseen') {
      watch = {
        kind,
        bot: bot.id,
        minutes: clampInt(args.minutes, 5, 1440, 30),
      };
    } else return cant;
    const every = (WATCH_FREQUENCIES as readonly string[]).includes(
      String(args.every),
    )
      ? (String(args.every) as WatchFrequency)
      : kind === 'list_entry' || kind === 'event_full'
        ? '60min'
        : '15min';
    const once =
      args.once === undefined ? kind === 'event_full' : Boolean(args.once);
    const rows = await deps.reports.list(claims.chatbotId, claims.userId);
    if (
      rows.some(
        (r) => r.kind === 'watch' && versionOf(r.watch) === versionOf(watch),
      )
    )
      return { refused: 'You watch that already.', code: 'unchanged' };
    if (rows.length >= SCHEDULES_KEPT)
      return {
        refused: `You have ${SCHEDULES_KEPT} already: stop one first.`,
        code: 'refused',
      };
    const when: ScheduleWhen = {
      frequency: every,
      time: null,
      weekday: null,
      monthDay: null,
    };
    const now = await readPlan(deps, claims, { kind: 'watch', watch });
    return {
      part: PART,
      label: 'A watch, told here in this chat',
      before: null,
      after: shownOf({
        kind: 'watch',
        what: kind,
        watch,
        once,
        ...when,
      } as StoredSchedule),
      plan: { kind: 'watch', watch, when, once },
      version: now.version,
      inverse: null,
      noUndo: 'Ask me to stop watching any time.',
      reason: `${bot.name}. Checked by code, not by AI. Crisis alerts still reach your team as before.`,
    };
  },
  async write(deps, claims, plan) {
    const row = await deps.reports!.create({
      chatbotId: claims.chatbotId,
      userId: claims.userId,
      kind: 'watch',
      what: plan.watch.kind,
      watch: plan.watch,
      when: plan.when,
      once: plan.once,
    });
    return { inverse: { tool: 'stop_report', args: { id: row.id } } };
  },
  read: readPlan,
};

const stopReport: ScreenTool = {
  name: 'stop_report',
  async propose(deps, claims, args) {
    if (!deps.reports)
      return { refused: 'Reports are not on here.', code: 'refused' };
    const rows = await deps.reports.list(claims.chatbotId, claims.userId);
    const id = str(args.id, 60);
    const what = str(args.what, 40);
    const watchKind = str(args.kind, 30);
    const found = id
      ? rows.filter((r) => r.id === id)
      : what
        ? rows.filter((r) => r.kind === 'report' && r.what === what)
        : watchKind
          ? rows.filter(
              (r) => r.kind === 'watch' && r.watch?.kind === watchKind,
            )
          : rows.length === 1
            ? rows
            : [];
    if (found.length !== 1)
      return {
        refused: rows.length
          ? 'Which one? Say it as my_reports lists it.'
          : 'You have no reports or watches here.',
        code: rows.length ? 'wrong_shape' : 'gone',
      };
    const now = await readPlan(deps, claims, { id: found[0].id });
    return {
      part: PART,
      label: found[0].kind === 'report' ? 'Stop a report' : 'Stop a watch',
      before: shownOf(found[0]),
      after: null,
      plan: { id: found[0].id },
      version: now.version,
      inverse: null,
      noUndo: 'Ask me to set it up again.',
    };
  },
  async write(deps, claims, plan) {
    await deps.reports!.stop(plan.id, claims.userId);
    return {};
  },
  read: readPlan,
};

const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n)
    ? Math.min(max, Math.max(min, Math.round(n)))
    : fallback;
};

export const REPORT_SCREEN_TOOLS: ScreenTool[] = [
  scheduleReport,
  watchFor,
  stopReport,
];
