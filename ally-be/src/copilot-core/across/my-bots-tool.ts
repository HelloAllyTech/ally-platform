import type { CopilotCoreDeps } from '../gateway/copilot-deps';
import type { CopilotRunClaims } from '../gateway/copilot-run-token.service';
import type { CrossBotScope, ScopedBot } from './cross-bot-scope';
import type { CopilotActionLogDeps } from './action-log';
import { openLink } from './open-links';

/** One bot's numbers, as the bots list and its home show them (the screens' own reads). */
export interface BotOverview {
  id: string;
  name: string;
  status: string;
  /** Last 30 days, the bots list's window: messages people sent, people, replies. */
  messages: number;
  people: number;
  answered: number;
  declined: number;
  open_unanswered: number;
  /** Conversations waiting for a person (only where this person may respond, as the list). */
  waiting_for_person: number;
  last_message_at: string | null;
  /** The go-live gate's count, as the checklist says it. */
  left_to_do: number | null;
  can_go_live: boolean | null;
  /** This month's spend; null unless they made the bot. */
  usage_usd: number | null;
}

/** AF3-M: what the cross-bot tools read through. */
export interface CopilotAcrossDeps {
  scope(userId: number, homeBotId: string): Promise<CrossBotScope>;
  /** The action log (AF3-M 4); absent in a sandbox run. */
  actionLog?: CopilotActionLogDeps['actionLog'];
  overview(
    userId: number,
    ids: string[],
    usageIds: string[],
  ): Promise<BotOverview[]>;
}

/** The days the bots list counts over. */
export const OVERVIEW_DAYS = 30;

/**
 * Picks the scope's bots a question names: `all` (or nothing) for every one; else names, matched
 * whole and without case. A name outside the scope is counted, never echoed: a bot of another
 * organisation answers exactly like one that does not exist.
 */
export function pickBots(
  scope: CrossBotScope,
  asked: unknown,
  homeOnlyByDefault = false,
): { bots: ScopedBot[]; notFound: number } {
  const isAll = (v: unknown) =>
    v === 'all' ||
    (Array.isArray(v) &&
      v.length === 1 &&
      String(v[0]).toLowerCase() === 'all');
  if (isAll(asked) || (asked == null && !homeOnlyByDefault))
    return { bots: scope.bots, notFound: 0 };
  if (asked == null || asked === 'this')
    return { bots: scope.bots.filter((b) => b.home), notFound: 0 };
  const names = (Array.isArray(asked) ? asked : [asked])
    .map((n) => String(n).trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 20);
  const bots: ScopedBot[] = [];
  let notFound = 0;
  for (const n of names) {
    const hit = scope.bots.find(
      (b) => b.name.trim().toLowerCase() === n || b.id === n,
    );
    if (hit && !bots.includes(hit)) bots.push(hit);
    else if (!hit) notFound++;
  }
  return { bots, notFound };
}

/**
 * AF3-M `my_bots`: every bot of this organisation this person may read, with the numbers the bots
 * list and each bot's home show (counts only: no conversation text ever), what is left before go
 * live, spend for the bots they made, and an Open link per bot.
 */
export async function myBotsTool(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, any>,
): Promise<Record<string, unknown>> {
  await deps.access.assertMember(claims.chatbotId, claims.userId);
  const across = deps.across;
  if (!across) return { ok: false, refused: 'across_off', code: 'off' };
  const scope = await across.scope(claims.userId, claims.chatbotId);
  const { bots, notFound } = pickBots(scope, args.bots);
  const usageIds = bots.filter((b) => b.usage).map((b) => b.id);
  const rows = bots.length
    ? await across.overview(
        claims.userId,
        bots.map((b) => b.id),
        usageIds,
      )
    : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const shown = bots.filter((b) => byId.has(b.id)).map((b) => byId.get(b.id)!);
  const sum = (k: keyof BotOverview) =>
    shown.reduce((n, r) => n + (Number(r[k]) || 0), 0);
  const spend = shown.filter((r) => usageIds.includes(r.id));
  return {
    ok: true,
    days: OVERVIEW_DAYS,
    total_bots: shown.length,
    // Added up by code, so "all your bots together" is a figure the answer can cite.
    totals: {
      messages: sum('messages'),
      people: sum('people'),
      answered: sum('answered'),
      declined: sum('declined'),
      open_unanswered: sum('open_unanswered'),
      waiting_for_person: sum('waiting_for_person'),
      live: shown.filter((r) => r.status === 'live').length,
      ...(spend.length
        ? {
            usage_usd: cents(spend.reduce((n, r) => n + (r.usage_usd ?? 0), 0)),
          }
        : {}),
    },
    ...(notFound ? { not_found: notFound } : {}),
    bots: bots.flatMap((b) => {
      const r = byId.get(b.id);
      if (!r) return [];
      return [
        {
          bot: b.name,
          this_bot: b.home,
          status: r.status,
          messages: r.messages,
          people: r.people,
          answered: r.answered,
          declined: r.declined,
          open_unanswered: r.open_unanswered,
          waiting_for_person: r.waiting_for_person,
          last_message_at: r.last_message_at,
          left_to_do: r.left_to_do,
          can_go_live: r.can_go_live,
          usage_usd:
            usageIds.includes(b.id) && r.usage_usd != null
              ? cents(r.usage_usd)
              : null,
          open: openLink(b.id, 'overview'),
          open_inbox: openLink(b.id, 'conversations'),
        },
      ];
    }),
    where: 'Assistants',
  };
}

const cents = (n: number) => Math.round(n * 100) / 100;
