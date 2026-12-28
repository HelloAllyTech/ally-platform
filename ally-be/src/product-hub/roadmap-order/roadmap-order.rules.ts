import { createHash } from 'crypto';
import type { HubStage } from '../opportunities/opportunity-stage.rules';

/**
 * The Roadmap's order (12-23, owner): one sequence of every open Opportunity, best next first. An
 * agent proposes it with a reason each; code decides what is kept, and a person's own placement
 * always wins. A leader's list is the same sequence with only theirs in it.
 */
export const OPEN_STAGES: readonly HubStage[] = [
  'to_build',
  'accepted',
  'building',
];

export const ROADMAP_ORDER = {
  /** One agent pass reads at most this many; the rest keep their place after them. */
  ITEMS_MAX: 60,
  REASON_MAX: 200,
  /** Agent passes in 24 hours, and how long after a failed one the next may start. */
  PASSES_PER_DAY: 12,
  RETRY_AFTER_MS: 60 * 60_000,
  /** With nothing changed it still looks again this often: the strategy may have moved. */
  EVERY_MS: 24 * 60 * 60_000,
  /** Includes what the model spends thinking: 60 reasons are about 4,000. */
  MAX_OUTPUT_TOKENS: 16_000,
  TIMEOUT_MS: 90_000,
  SUMMARY_MAX: 600,
  DEPENDS_MAX: 400,
  GOALS_MAX: 20,
} as const;

export interface OrderRow {
  code: string;
  position: number;
  reason: string | null;
  pinnedBy: number | null;
  pinnedAt: Date | null;
  updatedAt: Date;
}

/** An open Opportunity as the order sees it. */
export interface OrderItem {
  code: string;
  title: string;
  type: string | null;
  stage: HubStage;
  leaderUserId: number | null;
  goalId: string | null;
  plannedMonth: string | null;
  size: string | null;
  becameAt: Date | string;
}

/** The open codes as they stand: placed ones by position, then new ones, oldest first. */
export function currentOrder(
  items: Pick<OrderItem, 'code' | 'becameAt'>[],
  rows: Pick<OrderRow, 'code' | 'position'>[],
): string[] {
  const at = new Map(rows.map((r) => [r.code, r.position]));
  return [...items]
    .sort(
      (a, b) =>
        (at.get(a.code) ?? Infinity) - (at.get(b.code) ?? Infinity) ||
        new Date(a.becameAt).getTime() - new Date(b.becameAt).getTime() ||
        a.code.localeCompare(b.code),
    )
    .map((x) => x.code);
}

/**
 * The agent's sequence around what people placed: a placed one stays at its position in `current`,
 * and the others fill the rest in the agent's order. One it left out follows in today's order.
 */
export function placeOrder(
  current: string[],
  pinned: ReadonlySet<string>,
  proposed: string[],
): string[] {
  const open = new Set(current);
  const rest = [
    ...new Set([...proposed.filter((c) => open.has(c)), ...current]),
  ].filter((c) => !pinned.has(c));
  return current.map((c) => (pinned.has(c) ? c : rest.shift()!));
}

/** The order after a person puts `code` at `position` (1 is first). */
export function moveTo(
  current: string[],
  code: string,
  position: number,
): string[] {
  const rest = current.filter((c) => c !== code);
  const at = Math.min(Math.max(1, position), current.length) - 1;
  return [...rest.slice(0, at), code, ...rest.slice(at)];
}

/** What a pass depends on: it runs again when one lands, leaves, or one of these changes. */
export function orderFingerprint(items: OrderItem[]): string {
  const lines = items
    .map((x) =>
      [
        x.code,
        x.stage,
        x.leaderUserId ?? '',
        x.goalId ?? '',
        x.plannedMonth ?? '',
        x.size ?? '',
      ].join('|'),
    )
    .sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex');
}

export type ReadOrder =
  | { ok: true; order: string[]; reasons: Map<string, string> }
  | { ok: false; why: string };

/** The agent's answer, kept only when it places every Opportunity exactly once with a reason. */
export function readOrder(text: string, codes: string[]): ReadOrder {
  let raw: unknown;
  try {
    raw = JSON.parse(
      text
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```$/, ''),
    );
  } catch {
    return { ok: false, why: 'The answer was not valid JSON.' };
  }
  // Some models send the list on its own.
  const list = Array.isArray(raw)
    ? raw
    : (raw as { order?: unknown } | null)?.order;
  if (!Array.isArray(list))
    return { ok: false, why: 'The answer has no "order" list.' };
  const known = new Set(codes);
  const reasons = new Map<string, string>();
  for (const x of list as { code?: unknown; reason?: unknown }[]) {
    const code = typeof x?.code === 'string' ? x.code.trim() : '';
    const reason =
      typeof x?.reason === 'string' ? x.reason.replace(/\s+/g, ' ').trim() : '';
    if (!known.has(code))
      return { ok: false, why: `"${code}" is not one of the codes given.` };
    if (reasons.has(code)) return { ok: false, why: `${code} is there twice.` };
    if (!reason) return { ok: false, why: `${code} has no reason.` };
    if (reason.length > ROADMAP_ORDER.REASON_MAX)
      return {
        ok: false,
        why: `The reason for ${code} is longer than ${ROADMAP_ORDER.REASON_MAX} characters.`,
      };
    const other = (reason.match(/OPP-\d+/gi) ?? []).find(
      (c) => !known.has(c.toUpperCase()),
    );
    if (other)
      return {
        ok: false,
        why: `The reason for ${code} names ${other}, which is not on the list.`,
      };
    reasons.set(code, reason);
  }
  const missing = codes.filter((c) => !reasons.has(c));
  if (missing.length)
    return { ok: false, why: `Missing: ${missing.join(', ')}.` };
  return { ok: true, order: [...reasons.keys()], reasons };
}

/** Whether the agent should look again now. */
export function orderDue(input: {
  items: OrderItem[];
  rows: OrderRow[];
  last: { status: string; fingerprint: string; createdAt: Date } | null;
  passesToday: number;
  now: Date;
}): boolean {
  const { items, rows, last, passesToday, now } = input;
  if (items.length < 2 || passesToday >= ROADMAP_ORDER.PASSES_PER_DAY)
    return false;
  if (!last) return true;
  const age = now.getTime() - new Date(last.createdAt).getTime();
  if (last.status === 'failed') return age >= ROADMAP_ORDER.RETRY_AFTER_MS;
  if (age >= ROADMAP_ORDER.EVERY_MS) return true;
  if (last.fingerprint !== orderFingerprint(items)) return true;
  // A person handed one back to the agent: it has no reason and nobody placing it.
  const by = new Map(rows.map((r) => [r.code, r]));
  return items.slice(0, ROADMAP_ORDER.ITEMS_MAX).some((x) => {
    const r = by.get(x.code);
    return !!r && !r.reason && r.pinnedBy == null;
  });
}
