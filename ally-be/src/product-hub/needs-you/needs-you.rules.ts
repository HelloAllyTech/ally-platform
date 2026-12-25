import { answererAllowed } from '../pieces/pieces.rules';
import type { ProductHubAnswerer } from '../constants/product-hub.constants';
import { PASS_LIMITS, type MoveKind } from './needs-you.constants';

/**
 * Pure rules of passing questions and Needs you (chunk 07). No I/O: the service and the reminder
 * job call these, and tests pin them. Who may pass, along which chain, who a card goes back to,
 * whose answer counts and when a reminder is due are all decided here, in code (rule 3).
 */

export interface MoveFacts {
  kind: MoveKind;
  fromUserId: number | null;
  toUserId: number | null;
  note: string | null;
  createdAt: Date;
}

export interface CardFacts {
  status: string;
  holderUserId: number | null;
}

export type PassDecision =
  | { ok: true; kind: 'pass' | 'pass_on' }
  | { ok: false; message: string };

/** Passes a card has taken: the owner's pass and every pass on. */
export const chainLength = (moves: MoveFacts[]): number =>
  moves.filter((m) => m.kind === 'pass' || m.kind === 'pass_on').length;

/**
 * Whether `actorId` may pass this card to `toUserId`:
 *  - the idea's owner passes the card waiting on them (`asked`), or a card sent back to them;
 *  - whoever holds a passed card may pass it on;
 *  - never to yourself, never to the person already holding it, only to someone the Hub's
 *    pickers offer (`eligible`), and never past
 *    CHAIN_MAX passes.
 */
export function passDecision(input: {
  card: CardFacts;
  actorId: number;
  ownerId: number;
  toUserId: number;
  eligible: ReadonlySet<number>;
  moves: MoveFacts[];
}): PassDecision {
  const { card, actorId, ownerId, toUserId } = input;
  const fromOwnerCard = card.status === 'asked' && actorId === ownerId;
  const fromHolder = card.status === 'passed' && card.holderUserId === actorId;
  if (!fromOwnerCard && !fromHolder) {
    return {
      ok: false,
      message:
        'This question is no longer with you. Refresh to see where it is.',
    };
  }
  if (toUserId === actorId) {
    return { ok: false, message: 'Pick someone other than yourself.' };
  }
  if (!input.eligible.has(toUserId)) {
    return {
      ok: false,
      message:
        "That person can't be given questions. Pick someone from the list.",
    };
  }
  if (chainLength(input.moves) >= PASS_LIMITS.CHAIN_MAX) {
    return {
      ok: false,
      message: `This question has been passed ${PASS_LIMITS.CHAIN_MAX} times. Answer it, say Not sure, or send it back.`,
    };
  }
  // Passed by the owner first, then along the chain (a card sent back to the owner is passed again).
  return {
    ok: true,
    kind: actorId === ownerId ? 'pass' : 'pass_on',
  };
}

/**
 * Who a card goes back to: the person who last passed it to its holder. Null when nobody did
 * (the owner holds a card sent back all the way): there is no one further back.
 */
export function sendBackTarget(
  moves: MoveFacts[],
  holderId: number,
): number | null {
  for (let i = moves.length - 1; i >= 0; i -= 1) {
    const m = moves[i];
    if ((m.kind === 'pass' || m.kind === 'pass_on') && m.toUserId === holderId)
      return m.fromUserId ?? null;
  }
  return null;
}

/** The people a card went through, in order, starting with the idea's owner (no repeats in a row). */
export function chainPeople(moves: MoveFacts[], ownerId: number): number[] {
  const out = [ownerId];
  for (const m of moves) {
    if (m.kind !== 'pass' && m.kind !== 'pass_on' && m.kind !== 'send_back')
      continue;
    if (m.toUserId != null && out[out.length - 1] !== m.toUserId)
      out.push(m.toUserId);
  }
  return out;
}

export interface CheckRule {
  key: string;
  label: string;
  answeredBy: ProductHubAnswerer;
}

/**
 * Whose answer counts for which of a card's checks: the people Settings lists for the piece
 * (`answererIds`), and the idea's owner where the check asks them.
 */
export function countsFor(
  checks: CheckRule[],
  userId: number,
  ownerId: number,
  answererIds: readonly number[],
): { counts: string[]; notCounted: string[] } {
  const counts: string[] = [];
  const notCounted: string[] = [];
  for (const c of checks) {
    const ok = answererAllowed(c, {
      userId,
      ideaOwnerId: ownerId,
      answererIds,
    });
    (ok ? counts : notCounted).push(c.key);
  }
  return { counts, notCounted };
}

/**
 * The "Why you" line: why this person has the question, from facts code can check. Settings
 * listing them for the piece first; then the passer's note; then just who picked them.
 */
export function whyYou(input: {
  /** The piece this person answers for in Settings, or null when they aren't listed. */
  answersFor: string | null;
  /** Settings names this person (or their role) for the check itself. */
  named: boolean;
  /** The Hub moved it here: whoever had it didn't answer in time. */
  movedOn: boolean;
  passerName: string | null;
  note: string | null;
  sentBack: boolean;
  reason: string | null;
}): string {
  const by = input.passerName ?? 'Someone';
  if (input.sentBack) {
    return input.reason
      ? `${by} sent it back: "${input.reason}"`
      : `${by} sent it back to you.`;
  }
  if (input.named) return 'Settings asks you this one, not the idea owner.';
  const answers = input.answersFor
    ? `You answer questions about the ${input.answersFor}`
    : null;
  if (input.movedOn)
    return answers
      ? `${answers}, and nobody before you answered.`
      : "It's your turn: nobody before you answered.";
  if (answers) return `${answers}, and ${by} picked you.`;
  if (input.note) return `${by} picked you: "${input.note}"`;
  return `${by} picked you for this.`;
}

/**
 * What the idea's owner will see once this person answers. Honest about the Settings rule: an
 * answer that doesn't count for a check is shown with the person's name, for the owner to confirm.
 */
export function creditLine(input: {
  name: string;
  ownerName: string;
  checkLabels: string[];
  counts: 'all' | 'some' | 'none';
}): string {
  const what = input.checkLabels.length
    ? `"${input.checkLabels.join('", "')}"`
    : 'this';
  if (input.counts === 'all') return `${input.name} settled ${what}.`;
  const confirms =
    input.ownerName === 'you' ? 'you confirm' : `${input.ownerName} confirms`;
  if (input.counts === 'some')
    return `${input.name} answered ${what}; part of it counts once ${confirms} it.`;
  return `${input.name} answered ${what}; it counts once ${confirms} it.`;
}

export const countsKind = (r: {
  counts: string[];
  notCounted: string[];
}): 'all' | 'some' | 'none' =>
  !r.notCounted.length ? 'all' : r.counts.length ? 'some' : 'none';

// ── Time (IST) ───────────────────────────────────────────────────────────────

const IST_MS = 330 * 60 * 1000;

/** The IST calendar day, YYYY-MM-DD. */
export const istDay = (at: Date): string =>
  new Date(at.getTime() + IST_MS).toISOString().slice(0, 10);

export const istHour = (at: Date): number =>
  new Date(at.getTime() + IST_MS).getUTCHours();

/** `from` plus `days` working days (Mon–Fri, counted in IST). */
export function addWorkingDays(from: Date, days: number): Date {
  let t = new Date(from.getTime());
  let left = Math.max(0, Math.floor(days));
  while (left > 0) {
    t = new Date(t.getTime() + 86_400_000);
    const dow = new Date(t.getTime() + IST_MS).getUTCDay();
    if (dow !== 0 && dow !== 6) left -= 1;
  }
  return t;
}

/**
 * Whether a held card's one reminder is due: it has waited `workingDays` working days (or, when
 * set for testing, `overrideMinutes` minutes) and no reminder went yet.
 */
export function reminderDue(input: {
  heldSince: Date;
  remindedAt: Date | null;
  now: Date;
  workingDays: number;
  overrideMinutes?: number | null;
}): boolean {
  return (
    !input.remindedAt && waitedLongEnough({ ...input, since: input.heldSince })
  );
}

/** Whether something has waited Settings' working days (or, for testing, `overrideMinutes`). */
export function waitedLongEnough(input: {
  since: Date;
  now: Date;
  workingDays: number;
  overrideMinutes?: number | null;
}): boolean {
  const due =
    input.overrideMinutes && input.overrideMinutes > 0
      ? new Date(input.since.getTime() + input.overrideMinutes * 60_000)
      : addWorkingDays(input.since, Math.max(1, input.workingDays));
  return input.now.getTime() >= due.getTime();
}

/** Whole days a card has waited, for the email ("waiting 3 days"). */
export const daysWaiting = (since: Date, now: Date): number =>
  Math.max(0, Math.floor((now.getTime() - since.getTime()) / 86_400_000));
