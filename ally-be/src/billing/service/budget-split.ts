import type { EntityManager } from 'typeorm';
import { normaliseEmail, normalisePhone } from '../util/credit-periods';

/**
 * CR4 (decided 4 Dec): an assistant's budget is split equally among the people invited to chat with
 * it by name; everyone else draws from the pool.
 *
 * Nothing about a share is stored: it is worked out from the list and the spend rows each time it is
 * needed, so adding or removing someone re-splits at once (the next message sees the new list).
 *
 *   splittable = set aside - spent by anyone no longer taking part (removed people, spend before CR4)
 *   pool       = max(what the pool used, splittable x pool %)      (the whole of it with nobody invited)
 *   invited    = splittable - pool, shared equally; anyone who already used more than an equal part
 *                keeps exactly what they used, and the others share the rest (never below what a
 *                person used, so a "negative share" is simply none left: $0 more).
 *
 * The budget itself is a pot with no period (Stop 1, answer 1): shares last as long as it does, and a
 * top-up re-splits. "Used" counts what is spent plus what is held for replies in progress.
 */

export const POOL_BUCKET = 'pool';

export type SplitDefaultReason = 'nobody_invited' | 'list_only' | 'mixed';
export type VisitorCapPeriod = 'day' | 'month';

/** `chatbots.settings.creditSplit`. Absent fields mean the default. */
export interface CreditSplitSettings {
  /** The owner's pool %, 0..100; null or absent: the default. */
  poolPercent?: number | null;
  /** The most one visitor may use from the pool in a period; null or absent: no cap. */
  visitorCapMicros?: number | null;
  visitorCapPeriod?: VisitorCapPeriod | null;
}

/** Stop 1, answer 2: the pool % when the owner hasn't chosen one. */
export const DEFAULT_POOL_PERCENT: Record<SplitDefaultReason, number> = {
  nobody_invited: 100,
  list_only: 0,
  mixed: 20,
};

export interface InvitedPerson {
  /** The end person's id, or `key:<kind>:<value>` for an invited identity nobody has used yet. */
  bucket: string;
  personId: string | null;
  label: string | null;
}

export interface SplitParticipants {
  invited: InvitedPerson[];
  reason: SplitDefaultReason;
}

export interface SplitView {
  reason: SplitDefaultReason;
  locked: boolean;
  poolPercent: number;
  poolPercentSet: number | null;
  invitedCount: number;
  splittableMicros: number;
  poolLimitMicros: number;
  poolUsedMicros: number;
  invitedPartMicros: number;
  /** The equal part per person before anyone's own use is taken into account. */
  equalShareMicros: number;
  /** What each invited person may use in all (their limit), by bucket. */
  limits: Map<string, number>;
  /** What each invited person has used (spent + held), by bucket. */
  used: Map<string, number>;
  /** Spend counted against the budget by people no longer taking part. */
  unbucketedSpentMicros: number;
  people: InvitedPerson[];
}

const n = (value: unknown): number => Number(value ?? 0) || 0;

export function splitSettingsOf(settings: unknown): CreditSplitSettings {
  const raw = (settings as { creditSplit?: CreditSplitSettings } | null)
    ?.creditSplit;
  return raw && typeof raw === 'object' ? raw : {};
}

/**
 * Equal shares of `pot` among people who have each used `used[i]`, never below their own use.
 * Returns each person's limit, in the same order. The limits add up to max(pot, sum of used).
 */
export function waterFill(pot: number, used: number[]): number[] {
  const count = used.length;
  if (!count) return [];
  const order = used.map((u, i) => [u, i] as const).sort((a, b) => b[0] - a[0]);
  let frozen = 0;
  let k = 0;
  let level = Math.max(0, pot) / count;
  while (k < count) {
    level = Math.max(0, pot - frozen) / (count - k);
    if (order[k][0] > level) {
      frozen += order[k][0];
      k += 1;
    } else break;
  }
  const out = new Array<number>(count);
  for (const [u, i] of order) out[i] = Math.max(u, k < count ? level : 0);
  return out;
}

/**
 * The people invited by name to chat with this assistant: "Who can use it" (`chatbot_audience`:
 * email, phone and user entries) and its page's own email list, without its team. Organisation
 * entries are not people: whoever comes in through one draws from the pool (Stop 1, answer 3).
 * One person reached by an email and a phone that point at the same end person counts once.
 */
export async function participantsOf(
  manager: EntityManager,
  chatbotId: string,
): Promise<SplitParticipants> {
  const entries: Array<{ kind: string; value: string; label: string | null }> =
    await manager
      .query(
        `SELECT a.kind, a.value, coalesce(a.label, u.name) AS label, lower(u.email) AS user_email
         FROM chatbot_audience a
         LEFT JOIN users u ON a.kind = 'user' AND u.id::text = a.value
        WHERE a.chatbot_id = $1`,
        [chatbotId],
      )
      .then((rows: Array<Record<string, any>>) =>
        rows.map((r) =>
          r.kind === 'user'
            ? {
                kind: 'email',
                value: r.user_email ?? '',
                label: r.label ?? null,
              }
            : { kind: r.kind, value: r.value, label: r.label ?? null },
        ),
      );
  const page: Array<{ kind: string; value: string; access: string }> =
    await manager.query(
      `SELECT pa.kind, pa.value, p.access FROM chatbot_pages p
         LEFT JOIN chatbot_page_access pa ON pa.page_id = p.id
        WHERE p.chatbot_id = $1`,
      [chatbotId],
    );
  const [bot] = await manager.query(
    `SELECT access_mode FROM chatbots WHERE id = $1`,
    [chatbotId],
  );
  const team = new Set<string>(
    (
      (await manager.query(
        `SELECT lower(u.email) AS email FROM chatbot_members m JOIN users u ON u.id = m.user_id
          WHERE m.chatbot_id = $1 AND u.email IS NOT NULL`,
        [chatbotId],
      )) as Array<{ email: string }>
    ).map((r) => r.email),
  );

  const hasOrganisation =
    entries.some((e) => e.kind === 'organisation') ||
    page.some((p) => p.kind === 'organisation');
  const pagePublic = page.some((p) => p.access === 'public');
  const listOnly =
    !pagePublic && bot?.access_mode === 'listed' && !hasOrganisation;

  // Normalised identities, deduplicated, without the team.
  const keys = new Map<
    string,
    { kind: 'email' | 'phone'; value: string; label: string | null }
  >();
  const add = (kind: string, value: string, label: string | null) => {
    if (kind === 'email') {
      const email = normaliseEmail(value);
      if (email && !team.has(email))
        keys.set(`email:${email}`, { kind, value: email, label });
    } else if (kind === 'phone') {
      const phone = normalisePhone(value);
      if (phone) keys.set(`phone:${phone}`, { kind, value: phone, label });
    }
  };
  for (const e of entries) add(e.kind, e.value, e.label);
  for (const p of page) if (p.kind === 'email') add('email', p.value, null);

  const list = [...keys.values()];
  const owners = new Map<string, string>();
  if (list.length) {
    const rows: Array<{ kind: string; value: string; end_person_id: string }> =
      await manager.query(
        `SELECT kind, value, end_person_id FROM end_person_identities
          WHERE chatbot_id = $1 AND (kind, value) IN (SELECT * FROM unnest($2::text[], $3::text[]))`,
        [chatbotId, list.map((k) => k.kind), list.map((k) => k.value)],
      );
    for (const r of rows) owners.set(`${r.kind}:${r.value}`, r.end_person_id);
  }
  const people = new Map<string, InvitedPerson>();
  for (const [key, k] of keys) {
    const personId = owners.get(key) ?? null;
    const bucket = personId ?? `key:${key}`;
    if (!people.has(bucket)) {
      people.set(bucket, { bucket, personId, label: k.label ?? maskKey(k) });
    }
  }
  const invited = [...people.values()];
  return {
    invited,
    reason: !invited.length
      ? 'nobody_invited'
      : listOnly
        ? 'list_only'
        : 'mixed',
  };
}

function maskKey(k: { kind: 'email' | 'phone'; value: string }): string {
  if (k.kind === 'phone') return `•••• ${k.value.slice(-4)}`;
  const [name, domain] = k.value.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
}

/** The split of one open budget now. */
export async function splitOf(
  manager: EntityManager,
  budget: { id: string; chatbotId: string; setAside: number; spent: number },
  settings: CreditSplitSettings,
  participants?: SplitParticipants,
): Promise<SplitView> {
  const who = participants ?? (await participantsOf(manager, budget.chatbotId));
  const rows: Array<{
    bucket: string;
    spent_micros: string;
    reserved_micros: string;
  }> = await manager.query(
    `SELECT bucket, spent_micros, reserved_micros FROM budget_split_spend WHERE budget_id = $1`,
    [budget.id],
  );
  const spentOf = new Map(rows.map((r) => [r.bucket, n(r.spent_micros)]));
  const usedOf = new Map(
    rows.map((r) => [r.bucket, n(r.spent_micros) + n(r.reserved_micros)]),
  );
  const count = who.invited.length;
  const locked = count === 0;
  const poolPercentSet =
    settings.poolPercent === null || settings.poolPercent === undefined
      ? null
      : Math.min(100, Math.max(0, Number(settings.poolPercent)));
  const poolPercent = locked
    ? 100
    : (poolPercentSet ?? DEFAULT_POOL_PERCENT[who.reason]);

  const takingPart = [POOL_BUCKET, ...who.invited.map((p) => p.bucket)];
  const participantSpent = takingPart.reduce(
    (s, b) => s + (spentOf.get(b) ?? 0),
    0,
  );
  const unbucketed = Math.max(0, budget.spent - participantSpent);
  const splittable = Math.max(0, budget.setAside - unbucketed);
  const poolUsed = usedOf.get(POOL_BUCKET) ?? 0;
  const poolLimit = locked
    ? splittable
    : Math.max(poolUsed, (splittable * poolPercent) / 100);
  const invitedPart = Math.max(0, splittable - poolLimit);
  const used = who.invited.map((p) => usedOf.get(p.bucket) ?? 0);
  const filled = waterFill(invitedPart, used);
  return {
    reason: who.reason,
    locked,
    poolPercent,
    poolPercentSet,
    invitedCount: count,
    splittableMicros: splittable,
    poolLimitMicros: poolLimit,
    poolUsedMicros: poolUsed,
    invitedPartMicros: invitedPart,
    equalShareMicros: count ? invitedPart / count : 0,
    limits: new Map(who.invited.map((p, i) => [p.bucket, filled[i]])),
    used: new Map(who.invited.map((p, i) => [p.bucket, used[i]])),
    unbucketedSpentMicros: unbucketed,
    people: who.invited,
  };
}

/** Whether this end person is one of the invited people (and so has a share, not the pool). */
export function isInvited(
  view: Pick<SplitView, 'limits'>,
  personId: string | null,
): boolean {
  return Boolean(personId && view.limits.has(personId));
}
