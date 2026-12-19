/**
 * MESH5 §2c hard rules, in code: the translator and the tone polisher may not change a number, a
 * link, a name or a list value, and the fact-checker and translator may not add a fact. Checked
 * after the call; a mismatch falls back to the reply before that helper and is logged.
 *
 * Pure. Digits in any Indian script compare as their ASCII value ("५००" is "500"), and a number's
 * grouping commas or spaces don't count ("1,200" is "1200"), since a translator may write either.
 */

const DIGIT_BLOCKS = [
  0x0966, // Devanagari
  0x09e6, // Bengali
  0x0a66, // Gurmukhi
  0x0ae6, // Gujarati
  0x0b66, // Oriya
  0x0be6, // Tamil
  0x0c66, // Telugu
  0x0ce6, // Kannada
  0x0d66, // Malayalam
  0x0660, // Arabic-Indic
  0x06f0, // Extended Arabic-Indic (Urdu)
];

/** Every script's digits as ASCII digits. */
export function asciiDigits(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const block = DIGIT_BLOCKS.find((b) => code >= b && code <= b + 9);
    out += block === undefined ? ch : String(code - block);
  }
  return out;
}

const URL = /\b(?:https?:\/\/|www\.)[^\s<>()"']+/gi;
const EMAIL = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g;
// A number: digits with grouping, an optional decimal part. Phones are numbers too.
const NUMBER = /\d(?:[\d,.]*\d)?(?:[ -]\d{2,}(?:[\d,.]*\d)?)*/g;

const trimUrl = (u: string) => u.replace(/[.,;:!?)]+$/, '').toLowerCase();
const numberKey = (n: string) => n.replace(/[^\d.]/g, '').replace(/\.$/, '');

export interface ProtectedTokens {
  links: Set<string>;
  emails: Set<string>;
  numbers: Set<string>;
}

/** The links, emails and numbers in a text, normalised for comparison. */
export function tokensOf(text: string): ProtectedTokens {
  const plain = asciiDigits(text);
  const links = new Set((plain.match(URL) ?? []).map(trimUrl));
  const emails = new Set(
    (plain.match(EMAIL) ?? []).map((e) => e.toLowerCase()),
  );
  // Numbers outside links and emails (a link's digits are checked with the link).
  const rest = plain.replace(URL, ' ').replace(EMAIL, ' ');
  const numbers = new Set(
    (rest.match(NUMBER) ?? []).map(numberKey).filter((n) => /\d/.test(n)),
  );
  return { links, emails, numbers };
}

export interface GuardResult {
  ok: boolean;
  /** Tokens of the draft the rewrite lost or changed. */
  missing: string[];
  /** Tokens the rewrite has that the draft didn't (a new fact). */
  added: string[];
}

/**
 * Whether `after` keeps every number, link, email and name of `before`, and adds none. `names`
 * are the bot's own names and list values that must come through exactly (only those present in
 * `before` count), compared as written, case aside.
 */
export function keepsFacts(
  before: string,
  after: string,
  names: readonly string[] = [],
): GuardResult {
  const a = tokensOf(before);
  const b = tokensOf(after);
  const missing: string[] = [];
  const added: string[] = [];
  for (const kind of ['links', 'emails', 'numbers'] as const) {
    for (const t of a[kind]) if (!b[kind].has(t)) missing.push(t);
    for (const t of b[kind]) if (!a[kind].has(t)) added.push(t);
  }
  const lowerAfter = after.toLowerCase();
  const lowerBefore = before.toLowerCase();
  for (const name of names) {
    const n = name.trim().toLowerCase();
    if (n.length < 2) continue;
    if (lowerBefore.includes(n) && !lowerAfter.includes(n)) missing.push(name);
  }
  return { ok: !missing.length && !added.length, missing, added };
}

/**
 * The fact-checker's rule: a corrected reply may change a number, link or email only to one the
 * sources hold, and may add nothing that isn't in the draft or the sources.
 */
export function correctionFromSources(
  draft: string,
  corrected: string,
  sources: string,
): GuardResult {
  const d = tokensOf(draft);
  const c = tokensOf(corrected);
  const s = tokensOf(sources);
  const added: string[] = [];
  for (const kind of ['links', 'emails', 'numbers'] as const) {
    for (const t of c[kind]) {
      if (!d[kind].has(t) && !s[kind].has(t)) added.push(t);
      // A draft token kept but not in the sources is what the checker should have removed: fine
      // to keep only when it is in the sources.
    }
  }
  return { ok: !added.length, missing: [], added };
}
