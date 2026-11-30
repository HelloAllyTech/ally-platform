/**
 * Personal-data detection on a chatbot's uploads and crawled pages (assistants build, stage 5).
 * Regex first, in code, at no cost: phone numbers, email addresses, Aadhaar-like and other
 * identity numbers. Names are left to the model scan (`KnowledgeReviewService`).
 *
 * Organisation contact details the owner marks public (a front-desk number, an info@ address)
 * are not findings. Findings keep only a masked sample, never the full value, so the review
 * screen and the database never hold a second copy of the personal data.
 */

export type PiiKind = 'phone' | 'email' | 'id_number' | 'name';

export interface PiiFinding {
  kind: PiiKind;
  /** Masked sample: first and last characters only. */
  sample: string;
  count: number;
}

/**
 * UX2 (P15): one finding shown as the owner will recognise it: the text found and the words
 * around it. Worked out when the review list is read, from the document's own stored text, and
 * never saved, so there is still no second copy of the personal data.
 */
export interface PiiExample {
  kind: PiiKind;
  value: string;
  /** The sentence (or line) it is in, trimmed to about 120 characters around it. */
  context: string;
}

export interface PiiScanResult {
  findings: PiiFinding[];
  total: number;
  /** TF1 F4: how many different phone numbers and email addresses were found. */
  distinctContacts: number;
}

/**
 * TF1 F4: an organisation's own document (a brochure, a handbook) lists its front desk, a
 * helpline and an info@ address. Up to this many different phone numbers and emails, with no
 * identity numbers, read as its published contacts, not as a list of people.
 */
export const ORG_CONTACTS_MAX = 4;

/** Whether a scan found only a few contact details: the organisation's own, not held. */
export function onlyOrganisationContacts(result: PiiScanResult): boolean {
  return (
    result.findings.every((f) => f.kind === 'phone' || f.kind === 'email') &&
    result.distinctContacts <= ORG_CONTACTS_MAX
  );
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** 10+ digits, optionally with +, spaces, dashes, dots or brackets between them. */
const PHONE = /(?:\+?\d[\d\s().-]{8,}\d)/g;
/** Aadhaar-like: 12 digits in groups of four (the first digit is never 0 or 1). */
const AADHAAR = /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g;
/** PAN (India): five letters, four digits, a letter. */
const PAN = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
/** Passport-like: a letter and seven digits. */
const PASSPORT = /\b[A-Z][0-9]{7}\b/g;

const digitsOf = (v: string) => v.replace(/\D/g, '');

/**
 * UX2 (P15): a phone match stops before a bracket that opens after a space: "98000 11223 (10 am
 * to 5 pm)" is 98000 11223, not "98000 11223 (10", which read as a different number (…10).
 */
export function phoneText(match: string): string {
  const cut = match.search(/\s\(/);
  const head = (cut >= 0 ? match.slice(0, cut) : match).trim();
  return digitsOf(head).length >= 10 ? head : match.trim();
}

export function maskValue(value: string): string {
  const v = value.trim();
  if (v.length <= 4) return '*'.repeat(v.length);
  return `${v.slice(0, 2)}${'*'.repeat(Math.min(8, v.length - 4))}${v.slice(-2)}`;
}

/** Normalise an owner-marked public value for comparison. */
function publicKeys(publicValues: string[]): Set<string> {
  const keys = new Set<string>();
  for (const value of publicValues) {
    const v = value.trim().toLowerCase();
    if (!v) continue;
    keys.add(v);
    const d = digitsOf(v);
    if (d.length >= 8) keys.add(d.slice(-10));
  }
  return keys;
}

/**
 * The phone numbers and email addresses inside a free-text setting ("0800 123 4567, open 9am to
 * 9pm"), so an organisation's own contact details can be passed as `publicValues`.
 */
export function contactValuesIn(text: string | null | undefined): string[] {
  const body = text ?? '';
  return [...(body.match(EMAIL) ?? []), ...(body.match(PHONE) ?? [])];
}

/**
 * TF1 round 2, N-3 (Sahyog's own PDF was held for its centre numbers, complaints email and
 * centre manager): contact details the document gives as the organisation's own are not personal
 * data. An address of a shared mailbox (info@, feedback@) or on the organisation's own domain,
 * and a number or address the sentence presents as a centre's, an office's or "ours", when the
 * sentence gives only that one. A list of numbers in one sentence is never waved through.
 */
const ORG_CUE =
  /\b(?:centre|center|office|branch|helpline|hotline|reception|front desk|call us|contact us|write to us|reach us|email us|whatsapp us|our (?:number|phone|email|helpline|office|centre|center|team))\b/i;
const ROLE_MAILBOX =
  /^(?:info|contact|contactus|hello|help|helpdesk|support|feedback|complaints?|enquir(?:y|ies)|inquir(?:y|ies)|office|admin|team|care|connect|listen|reception|desk|services?|grievances?)$/i;

/** Where the sentence (or line) around a match starts and ends. */
function sentenceBounds(
  body: string,
  index: number,
  length: number,
): { from: number; to: number } {
  const before = body.slice(0, index);
  const start = Math.max(
    before.lastIndexOf('\n'),
    ...['. ', '! ', '? ', '; '].map((s) => before.lastIndexOf(s)),
  );
  const after = body.slice(index + length);
  const ends = ['\n', '. ', '! ', '? ', '; ']
    .map((s) => after.indexOf(s))
    .filter((i) => i >= 0);
  const to = index + length + (ends.length ? Math.min(...ends) : after.length);
  return { from: start + 1, to };
}

/** The sentence (or line) around a match. */
function sentenceAt(body: string, index: number, length: number): string {
  const { from, to } = sentenceBounds(body, index, length);
  return body.slice(from, to);
}

const domainOf = (email: string) => email.toLowerCase().split('@')[1] ?? '';

/**
 * TF1 round 2, N-3: a person named in a public staff role ("the centre manager, Ms. Kavita
 * Meena", "Dr Rao, our dentist") is the organisation's contact, not a private individual.
 */
const ROLE =
  '(?:manager|director|head|co-?ordinator|officer|secretary|founder|chair(?:person|man|woman)?|trustee|principal|in-?charge|president|treasurer|counsell?or|doctor|caseworker|social worker|nurse|dentist|teacher|lawyer|advocate|therapist|psychologist|physiotherapist|administrator|superintendent|registrar|contact person|spokesperson|ceo|coo|cfo)';
const HONORIFIC = '(?:(?:mr|mrs|ms|miss|dr|shri|smt|prof)\\.?\\s+)';
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function inPublicRole(text: string, name: string): boolean {
  const bare = name
    .trim()
    .replace(new RegExp(`^${HONORIFIC}`, 'i'), '')
    .trim();
  if (bare.length < 3) return false;
  const n = escape(bare).replace(/\s+/g, '\\s+');
  const before = new RegExp(
    `\\b${ROLE}\\b[\\s,:–—-]{1,4}${HONORIFIC}?${n}\\b`,
    'i',
  );
  const after = new RegExp(
    `\\b${HONORIFIC}?${n}\\b\\s*[,(–—-]\\s*(?:(?:is|who is)\\s+)?(?:our|the)?\\s*(?:[\\w-]+\\s+){0,2}${ROLE}\\b`,
    'i',
  );
  const all = new RegExp(`\\b${n}\\b`, 'gi');
  const occurrences = [...text.matchAll(all)].length;
  if (!occurrences) return false;
  // Every mention must be in its role: one mention elsewhere could be private.
  const inRole =
    [...text.matchAll(new RegExp(before.source, 'gi'))].length +
    [...text.matchAll(new RegExp(after.source, 'gi'))].length;
  return inRole >= occurrences;
}

/** The regex scan. `publicValues`: contact details the owner marked public, never findings. */
export function scanForPii(
  text: string,
  publicValues: string[] = [],
): PiiScanResult {
  return scan(text, publicValues).result;
}

/** About this many characters either side of a finding in its context. */
const CONTEXT_CHARS = 60;

function contextOf(body: string, index: number, length: number): string {
  const { from, to } = sentenceBounds(body, index, length);
  const start = Math.max(from, index - CONTEXT_CHARS);
  const end = Math.min(to, index + length + CONTEXT_CHARS);
  const snippet = body.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > from ? '…' : ''}${snippet}${end < to ? '…' : ''}`;
}

/**
 * UX2 (P15): the first contact detail or identity number of each kind the scan finds, with the
 * words around it, by exactly the scan's rules (an organisation's own contacts are never
 * examples). Read-time only; see `PiiExample`.
 */
export function examplesOf(
  text: string,
  publicValues: string[] = [],
): PiiExample[] {
  return scan(text, publicValues).examples;
}

function scan(
  text: string,
  publicValues: string[],
): { result: PiiScanResult; examples: PiiExample[] } {
  const allowed = publicKeys(publicValues);
  const examples: PiiExample[] = [];
  const firstOf = (kind: PiiKind, value: string, index: number) => {
    if (examples.some((e) => e.kind === kind)) return;
    examples.push({
      kind,
      value,
      context: contextOf(body, index, value.length),
    });
  };
  const orgDomains = new Set(
    publicValues.filter((v) => v.includes('@')).map(domainOf),
  );
  const found = new Map<string, PiiFinding>();
  const add = (kind: PiiKind, value: string) => {
    const key = `${kind}:${value}`;
    const prior = found.get(key);
    if (prior) prior.count += 1;
    else found.set(key, { kind, sample: maskValue(value), count: 1 });
  };
  const body = text ?? '';
  const ids = new Set<string>();
  for (const m of body.matchAll(AADHAAR)) {
    ids.add(digitsOf(m[0]));
    add('id_number', m[0]);
    firstOf('id_number', m[0], m.index ?? 0);
  }
  for (const m of [...body.matchAll(PAN), ...body.matchAll(PASSPORT)]) {
    add('id_number', m[0]);
    firstOf('id_number', m[0], m.index ?? 0);
  }
  // N-3: one contact of a kind in a sentence that presents it as the organisation's.
  const theOrganisations = (m: RegExpMatchArray, kind: RegExp) => {
    const sentence = sentenceAt(body, m.index ?? 0, m[0].length);
    const same = (sentence.match(kind) ?? []).filter(
      (v) => kind !== PHONE || digitsOf(v).length >= 10,
    );
    return same.length === 1 && ORG_CUE.test(sentence);
  };
  for (const m of body.matchAll(EMAIL)) {
    const email = m[0].toLowerCase();
    if (allowed.has(email)) continue;
    if (ROLE_MAILBOX.test(email.split('@')[0])) continue;
    if (orgDomains.has(domainOf(email))) continue;
    if (theOrganisations(m, EMAIL)) continue;
    add('email', email);
    firstOf('email', m[0], m.index ?? 0);
  }
  for (const m of body.matchAll(PHONE)) {
    const shown = phoneText(m[0]);
    const d = digitsOf(shown);
    if (d.length < 10 || d.length > 13) continue;
    if (ids.has(d)) continue;
    if (allowed.has(d.slice(-10))) continue;
    if (theOrganisations(m, PHONE)) continue;
    add('phone', d);
    firstOf('phone', shown, (m.index ?? 0) + m[0].indexOf(shown));
  }
  const findings = [...found.values()];
  const distinctContacts = [...found.keys()].filter(
    (k) => k.startsWith('phone:') || k.startsWith('email:'),
  ).length;
  // One finding per kind for the screen, with the total count and the first masked sample.
  const byKind = new Map<PiiKind, PiiFinding>();
  for (const f of findings) {
    const prior = byKind.get(f.kind);
    if (prior) prior.count += f.count;
    else byKind.set(f.kind, { ...f });
  }
  const merged = [...byKind.values()];
  return {
    result: {
      findings: merged,
      total: merged.reduce((n, f) => n + f.count, 0),
      distinctContacts,
    },
    examples,
  };
}

/**
 * Assistant book (D5, K11): the text with every personal-data value the regex patterns find
 * replaced by a placeholder, plus any `extraValues` (names found by the names scan), before a
 * model reads it. EVERY match is masked, with no organisation exemption: a chapter title is
 * seen by everyone who opens the book.
 */
export function maskPersonalData(
  text: string,
  extraValues: string[] = [],
): string {
  let out = text ?? '';
  out = out.replace(EMAIL, '[email]');
  out = out.replace(AADHAAR, '[id number]');
  out = out.replace(PAN, '[id number]');
  out = out.replace(PASSPORT, '[id number]');
  out = out.replace(PHONE, (m) => {
    const d = digitsOf(m);
    return d.length >= 10 && d.length <= 13 ? '[phone]' : m;
  });
  for (const value of extraValues) {
    const v = value.trim();
    if (v.length < 3) continue;
    out = out.replace(
      new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
      '[name]',
    );
  }
  return out;
}

/**
 * Assistant book (K11): whether a generated line (a chapter title or description) carries
 * personal data: a regex match, or one of the values the scans found in the source.
 */
export function carriesPersonalData(
  line: string,
  foundValues: string[] = [],
): boolean {
  const text = line ?? '';
  if (maskPersonalData(text) !== text) return true;
  const lower = text.toLowerCase();
  return foundValues.some((v) => {
    const value = v.trim().toLowerCase();
    if (value.length < 3) return false;
    if (lower.includes(value)) return true;
    // A part of a full name ("Sunita" of "Sunita Verma") is a finding too.
    return value
      .split(/\s+/)
      .some(
        (part) =>
          part.length >= 3 &&
          new RegExp(
            `(^|[^\\p{L}])${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`,
            'iu',
          ).test(text),
      );
  });
}

/**
 * Text with the contact details and identity numbers `scanForPii` finds replaced by a masked
 * sample (first and last characters), for anything that hands knowledge text to a model or a
 * person who should not see it whole: the assistant copilot's reads (D5, story C4). Names are
 * left to the model scan, as in `scanForPii`; a document held for review is hidden by the caller.
 */
export function maskPersonalText(text: string | null | undefined): string {
  let out = String(text ?? '');
  for (const pattern of [EMAIL, AADHAAR, PAN, PASSPORT, PHONE]) {
    out = out.replace(new RegExp(pattern.source, pattern.flags), (match) =>
      pattern === PHONE && digitsOf(match).length < 10
        ? match
        : maskValue(match),
    );
  }
  return out;
}
