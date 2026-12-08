/**
 * The last line of the data fence (spec §5.2): every string a tool hands the model, and every
 * excerpt stored as evidence, passes through here. The first line is the tool allowlist itself
 * (tools/strategy-tools.service.ts), which never reads a denied table or column; this scrub
 * catches personal data that slipped into otherwise-allowed text (an email in a manual page, a
 * phone number in an interview summary).
 */
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /(?:\+?\d[\d\s().-]{8,}\d)/g;
const SECRET =
  /\b(?:sk|pk|rk|ghp|gho|github_pat|xox[abp]|AKIA|AIza)[-_A-Za-z0-9]{12,}\b/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi;
const URL_QUERY = /(https?:\/\/[^\s?#]+)\?[^\s#)]*/g;
const PRIVATE_KEY = /-----BEGIN [\s\S]*?-----END [A-Z ]*-----/g;

/** Ids (uuids) are not phone numbers: a uuid's digit groups must never be scrubbed as one. */
const UUID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

export function fenceScrub(text: string): string {
  if (!text) return text;
  // Odd parts are uuids, kept as they are; the text around them is scrubbed.
  return text
    .split(UUID)
    .map((part, index) => (index % 2 ? part : scrubPart(part)))
    .join('');
}

function scrubPart(text: string): string {
  return text
    .replace(PRIVATE_KEY, '[secret]')
    .replace(SECRET, '[secret]')
    .replace(BEARER, '[secret]')
    .replace(EMAIL, '[email]')
    .replace(URL_QUERY, '$1')
    .replace(PHONE, (match) =>
      match.replace(/\D/g, '').length >= 10 ? '[phone]' : match,
    );
}

/** Scrub every string in a JSON-like value, returning a copy (dates as ISO strings). */
export function fenceScrubDeep<T>(value: T): T {
  if (typeof value === 'string') return fenceScrub(value) as T;
  // A date stays a date (as JSON would write it), not an empty object.
  if (value instanceof Date)
    return (Number.isNaN(value.getTime()) ? null : value.toISOString()) as T;
  if (Array.isArray(value))
    return value.map((item) => fenceScrubDeep(item)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        fenceScrubDeep(item),
      ]),
    ) as T;
  }
  return value;
}

/**
 * Tables and columns no strategy-agent tool may read (spec §5.2). The tools never query these;
 * the fence test asserts no tool source names them, so a later edit cannot quietly add one.
 */
export const STRATEGY_DENIED_SOURCES: readonly string[] = [
  'scenario_session_messages',
  'roadmap_interview_notes.transcript',
  'roadmap_interview_notes.interviewee',
  'crm_contacts',
  'crm_contact_logs',
  'end_persons',
  'end_person_identities',
  'analytics_agent_kb_retrievals',
  'chat_messages',
  'helpline_messages',
  'case_notes',
  'scribe_sessions',
];
