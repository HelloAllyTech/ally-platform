/**
 * The Hub's event inbox (chunk 10c): one `product_hub_events` row per thing that happened, written
 * by the store that makes the write, on the same connection and inside the same transaction. It is
 * a record, not a source of truth: no rule reads it (a spec guards that only the activity log and
 * search's readers select from it). Payloads hold ids and labels only, never free text a model or a
 * person wrote.
 */

export const HUB_EVENT_KINDS = [
  'idea_created',
  'idea_state_changed',
  'interview_started',
  'interview_finished',
  'interview_failed',
  'question_asked',
  'question_answered',
  'question_passed',
  'question_sent_back',
  'check_met',
  'piece_locked',
  'piece_reopened',
  'bet_decision_raised',
  'bet_decision_decided',
  'opportunity_generated',
  'leader_chosen',
  'old_roadmap_refresh',
] as const;
export type HubEventKind = (typeof HUB_EVENT_KINDS)[number];

export const HUB_EVENT_ACTORS = ['person', 'agent', 'code'] as const;
export type HubEventActor = (typeof HUB_EVENT_ACTORS)[number];

/** A payload value: ids, keys, codes, states, counts. Strings are cut to 80 characters. */
type PayloadValue = string | number | boolean | null | string[];

export interface HubEventInput {
  kind: HubEventKind;
  ideaId?: string | null;
  opportunityId?: string | null;
  actorKind: HubEventActor;
  actorUserId?: number | null;
  payload?: Record<string, PayloadValue | undefined>;
}

/** Anything that runs SQL: a DataSource, an EntityManager inside a transaction, a QueryRunner. */
export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<unknown>;
}

const LABEL_MAX = 80;

/** Keeps ids and short labels only. */
export function cleanPayload(
  payload: HubEventInput['payload'],
): Record<string, PayloadValue> {
  const out: Record<string, PayloadValue> = {};
  for (const [k, v] of Object.entries(payload ?? {})) {
    if (v === undefined) continue;
    if (typeof v === 'string') out[k] = v.slice(0, LABEL_MAX);
    else if (Array.isArray(v))
      out[k] = v.slice(0, 20).map((s) => String(s).slice(0, LABEL_MAX));
    else out[k] = v;
  }
  return out;
}

/** Writes one inbox row on `q` (pass the transaction's manager to share its transaction). */
export async function recordHubEvent(
  q: Queryable,
  ev: HubEventInput,
): Promise<void> {
  await q.query(
    `INSERT INTO "product_hub_events"
       ("ideaId", "opportunityId", "kind", "actorKind", "actorUserId", "payload")
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      ev.ideaId ?? null,
      ev.opportunityId ?? null,
      ev.kind,
      ev.actorKind,
      ev.actorUserId ?? null,
      JSON.stringify(cleanPayload(ev.payload)),
    ],
  );
}

/** A store's single write and its inbox row, in one transaction. */
export interface Transactional {
  transaction<T>(fn: (m: Queryable) => Promise<T>): Promise<T>;
}

/** The rows an UPDATE … RETURNING gave back (TypeORM answers `[rows, count]` for an UPDATE). */
export function returnedRows<T = Record<string, unknown>>(out: unknown): T[] {
  if (Array.isArray(out) && Array.isArray(out[0])) return out[0] as T[];
  return Array.isArray(out) ? (out as T[]) : [];
}
