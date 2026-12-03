/**
 * WA-G: Gupshup's v3 webhooks, made to look like Meta's before the existing code reads them.
 *
 * Gupshup forwards Meta's events with `gs_app_id` added, plus events of its own. One difference
 * matters: a Gupshup send returns GUPSHUP's message id, while the statuses that follow carry
 * Meta's wamid in `id` and Gupshup's id in `gs_id`. WA-A's statuses, CR1's pricing and WA-B's
 * sends all match on `statuses[].id`, so `normaliseGupshupBody` puts `gs_id` there (keeping the
 * wamid as `wamid`) and every recorder works unchanged. Pure, tested on recorded events.
 */

type Json = Record<string, unknown>;

/** Change fields that are Gupshup's own and mean nothing to the Meta recorders. */
const GUPSHUP_ONLY_FIELDS = new Set([
  'platform-event',
  'billing-event',
  'account-event',
]);

function asArray(value: unknown): Json[] {
  return Array.isArray(value) ? (value as Json[]) : [];
}

/**
 * Gupshup sends a status's time in seconds or milliseconds ("s or ms"); Meta, and WA-A's parser,
 * use seconds. A number past the year 33658 in seconds is milliseconds.
 */
function inSeconds(value: unknown): string | undefined {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return String(n > 1e12 ? Math.floor(n / 1000) : Math.floor(n));
}

/** The Gupshup app a callback is for (`gs_app_id`), when it says. */
export function gupshupAppIdOf(body: unknown): string | null {
  const id = (body as Json | null)?.gs_app_id;
  return typeof id === 'string' && id ? id : null;
}

/**
 * The body as Meta would have sent it, for the recorders and the parser:
 *  - each status's `id` becomes its `gs_id` (Gupshup's message id, which our send stored), with
 *    Meta's wamid kept as `wamid`. A status Gupshup failed before Meta saw it has only `gs_id`.
 *    Its time is put in seconds, as Meta sends it;
 *  - the `set-callback` confirmation (a status with no id) is dropped;
 *  - Gupshup's own change fields (platform checks, billing, account events) are dropped.
 * The input is not changed.
 */
export function normaliseGupshupBody(body: unknown): Json {
  const source = (body ?? {}) as Json;
  const entries = asArray(source.entry).map((entry) => ({
    ...entry,
    changes: asArray(entry.changes)
      .filter((change) => !GUPSHUP_ONLY_FIELDS.has(String(change.field ?? '')))
      .map((change) => {
        const value = change.value as Json | undefined;
        if (!value || !Array.isArray(value.statuses)) return change;
        const statuses = asArray(value.statuses)
          .filter((s) => s.type !== 'set-callback')
          .map((s) => {
            const gsId = typeof s.gs_id === 'string' ? s.gs_id : null;
            const timestamp = inSeconds(s.timestamp);
            const withTime = timestamp === undefined ? s : { ...s, timestamp };
            if (!gsId) return withTime;
            return {
              ...withTime,
              id: gsId,
              ...(s.id !== undefined ? { wamid: s.id } : {}),
            };
          });
        return { ...change, value: { ...value, statuses } };
      }),
  }));
  return { ...source, entry: entries };
}

/** What a Gupshup callback says about a number being set up (the guided setup's checklist). */
export type GupshupSetupEvent =
  /** The app went live: the number is added and verified. */
  | { kind: 'live' }
  /** Meta decided on the display name. */
  | {
      kind: 'display_name';
      decision: 'APPROVED' | 'REJECTED' | 'DEFERRED';
      reason: string | null;
      name: string | null;
    }
  /** Meta finished reviewing the business account. */
  | { kind: 'business_review'; decision: 'APPROVED' | 'REJECTED' }
  /** A template's status changed. */
  | { kind: 'template'; event: string; reason: string | null }
  /** A message or status that names the number: how we learn Meta's phone number id. */
  | {
      kind: 'number';
      phoneNumberId: string;
      displayPhoneNumber: string | null;
      wabaId: string | null;
    };

function upper(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toUpperCase();
}

/** Every setup event in one callback, in order. Unknown fields are ignored. */
export function parseGupshupSetupEvents(body: unknown): GupshupSetupEvent[] {
  const out: GupshupSetupEvent[] = [];
  for (const entry of asArray((body as Json | null)?.entry)) {
    const wabaId = typeof entry.id === 'string' ? entry.id : null;
    for (const change of asArray(entry.changes)) {
      const field = String(change.field ?? '');
      const value = (change.value ?? {}) as Json;
      if (field === 'account-event') {
        const payload = (value.payload ?? {}) as Json;
        if (
          value.type === 'status-event' &&
          upper(payload.status) === 'ACCOUNT_VERIFIED'
        ) {
          out.push({ kind: 'live' });
        }
      } else if (field === 'phone_number_name_update') {
        const decision = upper(value.decision);
        if (
          decision === 'APPROVED' ||
          decision === 'REJECTED' ||
          decision === 'DEFERRED'
        ) {
          const reason = String(value.rejection_reason ?? '').trim();
          out.push({
            kind: 'display_name',
            decision,
            reason: reason && upper(reason) !== 'NONE' ? reason : null,
            name:
              typeof value.requested_verified_name === 'string'
                ? value.requested_verified_name
                : null,
          });
        }
      } else if (field === 'account_review_update') {
        const decision = upper(value.decision);
        if (decision === 'APPROVED' || decision === 'REJECTED') {
          out.push({ kind: 'business_review', decision });
        }
      } else if (field === 'message_template_status_update') {
        const reason = String(value.reason ?? '').trim();
        out.push({
          kind: 'template',
          event: upper(value.event),
          reason: reason && upper(reason) !== 'NONE' ? reason : null,
        });
      } else if (field === 'messages') {
        const metadata = (value.metadata ?? {}) as Json;
        const id = metadata.phone_number_id;
        if (typeof id === 'string' && id) {
          out.push({
            kind: 'number',
            phoneNumberId: id,
            displayPhoneNumber:
              typeof metadata.display_phone_number === 'string'
                ? metadata.display_phone_number
                : null,
            wabaId,
          });
        }
      }
    }
  }
  return out;
}
