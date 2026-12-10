/**
 * OX1 §3: exact answers. An owner's question and answer, given word for word when a visitor asks
 * it. Pure: shape, normalising, the facts check and the certain match. No I/O.
 *
 * The matching rule (Stop 3, change 1):
 * - **Certain** (no model call) only when the message, normalised, is the same text as the question
 *   or one of its approved "other ways people ask it" wordings. High similarity alone is never
 *   certain.
 * - **Facts check** before any match is used: the days, dates, times, numbers, prices and names in
 *   the message are compared with the question's. Any that differ ("Saturday" vs "Sunday") is no
 *   match.
 * - **Borderline**: close in words, facts agree → the model check (`exact_answers_match`).
 * - Everything else is no match, with no model call.
 *
 * Language (Stop 3, change 4): the answer in the visitor's language if the owner saved one, else
 * the English answer unchanged. Never translated on the fly; a drafted translation exists only in
 * the form until an Author or Editor saves it, so nothing here is ever a draft.
 */

/** Matches `replyLanguageOf`'s values: English, Hindi (Devanagari), Hinglish (Roman). */
export const EXACT_ANSWER_LANGUAGES = ['en', 'hi', 'hi-latn'] as const;
export type ExactAnswerLanguage = (typeof EXACT_ANSWER_LANGUAGES)[number];

export interface ExactAnswer {
  id: string;
  question: string;
  /** Other ways people ask it, approved by the owner. */
  wordings: string[];
  /** The answer per language; `en` is required. */
  answers: Partial<Record<ExactAnswerLanguage, string>> & { en: string };
  on: boolean;
  /** Where it came from, for the History and the migration. */
  origin?: 'owner' | 'copilot' | 'gap' | 'inbox' | 'improve' | 'migrated';
}

export const EXACT_ANSWER_LIMITS = {
  items: 200,
  questionChars: 300,
  wordings: 12,
  answerChars: 2_000,
  /** A longer message describes a situation; it is never an exact question. */
  messageWords: 30,
  /** Words in common, as a share of the larger set, for a borderline candidate. */
  candidateOverlap: 0.5,
} as const;

// COPY: E16 (TEXTS-OX1, approved at Stop 3)
export const EXACT_ANSWER_CRISIS =
  "This looks like a crisis or safety message. Those always get Ally's fixed crisis reply, so it can't be an exact answer.";

export class ExactAnswersInvalid extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExactAnswersInvalid';
  }
}

const clean = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/** Parse and bound a stored or sent list. Refuses (rather than drops) what an owner wrote wrong. */
export function parseExactAnswers(value: unknown): ExactAnswer[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new ExactAnswersInvalid('Exact answers must be a list.');
  }
  if (value.length > EXACT_ANSWER_LIMITS.items) {
    throw new ExactAnswersInvalid(
      `A good bot can have up to ${EXACT_ANSWER_LIMITS.items} exact answers.`,
    );
  }
  const seen = new Set<string>();
  return value.map((raw, index) => {
    const item = (raw ?? {}) as Record<string, any>;
    const question = clean(item.question, EXACT_ANSWER_LIMITS.questionChars);
    const en = clean(item.answers?.en, EXACT_ANSWER_LIMITS.answerChars);
    if (!question || !en) {
      throw new ExactAnswersInvalid(
        `Exact answer ${index + 1} needs a question and an English answer.`,
      );
    }
    const key = normalise(question);
    if (seen.has(key)) {
      throw new ExactAnswersInvalid(
        `That question is already an exact answer: "${question}".`,
      );
    }
    seen.add(key);
    const answers: ExactAnswer['answers'] = { en };
    for (const language of EXACT_ANSWER_LANGUAGES) {
      if (language === 'en') continue;
      const text = clean(
        item.answers?.[language],
        EXACT_ANSWER_LIMITS.answerChars,
      );
      if (text) answers[language] = text;
    }
    const wordings = (Array.isArray(item.wordings) ? item.wordings : [])
      .map((w: unknown) => clean(w, EXACT_ANSWER_LIMITS.questionChars))
      .filter((w: string) => w && normalise(w) !== key)
      .slice(0, EXACT_ANSWER_LIMITS.wordings);
    return {
      id: clean(item.id, 64) || `ea_${index + 1}`,
      question,
      wordings: [...new Set<string>(wordings)],
      answers,
      on: item.on !== false,
      ...(item.origin ? { origin: item.origin } : {}),
    };
  });
}

/** The answer to send: the visitor's language if saved, else English, unchanged. */
export function answerFor(
  item: ExactAnswer,
  language: string | null | undefined,
): { text: string; language: ExactAnswerLanguage } {
  const wanted = (EXACT_ANSWER_LANGUAGES as readonly string[]).includes(
    String(language),
  )
    ? (language as ExactAnswerLanguage)
    : 'en';
  const text = item.answers[wanted];
  return text
    ? { text, language: wanted }
    : { text: item.answers.en, language: 'en' };
}

/**
 * Checkpoint answer 4 (8 Dec): common Hindi words written in Roman letters. Used only to choose an
 * exact answer's language, where the shared detector (`replyLanguageOf`, left for Q5) reads short
 * Hinglish like "Saturday ko kitne baje tak khule ho?" as English.
 */
const HINGLISH_HINTS = new Set([
  'ko',
  'kya',
  'hai',
  'hain',
  'ho',
  'kitne',
  'kitna',
  'kitni',
  'kab',
  'kahan',
  'kaha',
  'kaise',
  'kyun',
  'aap',
  'mujhe',
  'mera',
  'meri',
  'nahi',
  'nahin',
  'baje',
  'khule',
  'khula',
  'milega',
  'milegi',
  'chahiye',
  'karna',
  'karte',
  'sakte',
  'sakta',
  'wala',
  'wali',
  'kal',
  'aaj',
  'tak',
  'se',
  'ka',
  'ki',
  'ke',
  'mein',
  'bhi',
]);

/**
 * The language to answer an exact question in: the detector's, except that a Roman-letter
 * message with at least two common Hindi words is Hinglish. `answerFor` still falls back to the
 * English answer when the owner saved no Hinglish one.
 */
export function exactAnswerLanguage(
  message: string,
  detected: string | null | undefined,
): string | null | undefined {
  if (detected !== 'en' || /[\u0900-\u097F]/u.test(message)) return detected;
  const words = message.toLowerCase().match(/[a-z]+/g) ?? [];
  const hints = words.filter((word) => HINGLISH_HINTS.has(word)).length;
  return hints >= 2 ? 'hi-latn' : detected;
}

// ── normalising ─────────────────────────────────────────────────────────

const DEVANAGARI_DIGITS = '०१२३४५६७८९';

const GREETING =
  /^(?:(?:hi|hii+|hello|hey|namaste|namaskar|नमस्ते|नमस्कार|good (?:morning|afternoon|evening)|sir|madam|ma'?am|ji|जी)\b[\s,!.]*)+/u;
const TRAILING =
  /(?:[\s,]+(?:please|pls|plz|ji|जी|kindly|thanks|thank you))+$/u;

/** Lower case, digits as ASCII, no punctuation, single spaces, no greeting or "please". */
export function normalise(text: string): string {
  let out = String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)))
    .replace(/[“”‘’"'`]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}₹]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  out = out.replace(GREETING, '').replace(TRAILING, '').trim();
  return out;
}

const words = (text: string): string[] =>
  normalise(text).split(' ').filter(Boolean);

// ── the facts check ─────────────────────────────────────────────────────

const DAYS: Record<string, string[]> = {
  mon: ['monday', 'mon', 'somvar', 'somvaar', 'सोमवार'],
  tue: [
    'tuesday',
    'tue',
    'tues',
    'mangalvar',
    'mangalwar',
    'mangalvaar',
    'मंगलवार',
  ],
  wed: ['wednesday', 'wed', 'budhvar', 'budhwar', 'budhvaar', 'बुधवार'],
  thu: [
    'thursday',
    'thu',
    'thurs',
    'guruvar',
    'guruwar',
    'brihaspativar',
    'गुरुवार',
    'बृहस्पतिवार',
  ],
  fri: ['friday', 'fri', 'shukravar', 'shukrawar', 'shukravaar', 'शुक्रवार'],
  sat: ['saturday', 'sat', 'shanivar', 'shaniwar', 'shanivaar', 'शनिवार'],
  sun: [
    'sunday',
    'sun',
    'ravivar',
    'raviwar',
    'itvaar',
    'itwar',
    'itwaar',
    'रविवार',
    'इतवार',
  ],
  weekday: ['weekday', 'weekdays'],
  weekend: ['weekend', 'weekends'],
  today: ['today', 'aaj', 'आज', 'tonight'],
  tomorrow: ['tomorrow', 'kal', 'कल'],
};
const MONTHS: Record<string, string[]> = {
  jan: ['january', 'jan', 'जनवरी'],
  feb: ['february', 'feb', 'फरवरी', 'फ़रवरी'],
  mar: ['march', 'मार्च'],
  apr: ['april', 'apr', 'अप्रैल'],
  may: ['मई'],
  jun: ['june', 'jun', 'जून'],
  jul: ['july', 'jul', 'जुलाई'],
  aug: ['august', 'aug', 'अगस्त'],
  sep: ['september', 'sept', 'sep', 'सितंबर', 'सितम्बर'],
  oct: ['october', 'oct', 'अक्टूबर'],
  nov: ['november', 'nov', 'नवंबर', 'नवम्बर'],
  dec: ['december', 'dec', 'दिसंबर', 'दिसम्बर'],
};
const lookup = (table: Record<string, string[]>) => {
  const map = new Map<string, string>();
  for (const [key, names] of Object.entries(table))
    for (const name of names) map.set(name, key);
  return map;
};
const DAY = lookup(DAYS);
const MONTH = lookup(MONTHS);

export interface Facts {
  days: Set<string>;
  months: Set<string>;
  numbers: Set<string>;
  names: Set<string>;
}

/** Capitalised words that are not the first word: "Dr Kulkarni", "Kothrud". */
/** A day, also in the plural ("Saturdays"). */
const dayOf = (word: string): string | undefined =>
  DAY.get(word) ??
  (/days$/.test(word) ? DAY.get(word.slice(0, -1)) : undefined);

/** Capitalised words that are not the first of a sentence. */
function namesIn(text: string): string[] {
  return String(text ?? '')
    .split(/[.!?।]+\s+/)
    .flatMap((sentence) =>
      (sentence.match(/[A-Za-z][A-Za-z.'-]*/g) ?? []).slice(1),
    )
    .filter((t) => /^[A-Z][a-z]/.test(t) && t.length > 1)
    .map((t) => t.replace(/[.'-]+$/, '').toLowerCase())
    .filter((t) => !dayOf(t) && !MONTH.has(t) && !NOT_NAMES.has(t));
}
const NOT_NAMES = new Set([
  'i',
  'is',
  'are',
  'can',
  'do',
  'does',
  'what',
  'when',
  'where',
  'how',
  'who',
  'which',
  'upi',
  'ok',
  'english',
  'hindi',
  'hinglish',
  'whatsapp',
  'google',
  'pay',
  'paytm',
  'gpay',
]);

export function factsOf(text: string): Facts {
  const ws = words(text);
  const facts: Facts = {
    days: new Set(),
    months: new Set(),
    numbers: new Set(),
    names: new Set(namesIn(text)),
  };
  for (const w of ws) {
    const day = dayOf(w);
    if (day) facts.days.add(day);
    const month = MONTH.get(w);
    if (month) facts.months.add(month);
  }
  // "may" as a month only beside a number ("may 5", "5 may").
  if (/\b(?:\d+\s+may|may\s+\d+)\b/.test(normalise(text)))
    facts.months.add('may');
  for (const n of normalise(text).match(/\d+(?:[.:]\d+)?/g) ?? []) {
    facts.numbers.add(String(Number(n.replace(':', '.'))));
  }
  return facts;
}

const disjoint = (a: Set<string>, b: Set<string>) =>
  a.size > 0 && b.size > 0 && [...a].every((x) => !b.has(x));
const extra = (message: Set<string>, question: Set<string>) =>
  [...message].some((x) => !question.has(x));

/**
 * Whether the message's facts differ from the question's (any of its wordings). A day, date, time,
 * number, price or name in the message that the question does not have, or a different one of the
 * same kind, is a difference.
 */
export function factsDiffer(message: string, item: ExactAnswer): boolean {
  const m = factsOf(message);
  const q = [item.question, ...item.wordings].map(factsOf).reduce(
    (all, f) => ({
      days: new Set([...all.days, ...f.days]),
      months: new Set([...all.months, ...f.months]),
      numbers: new Set([...all.numbers, ...f.numbers]),
      names: new Set([...all.names, ...f.names]),
    }),
    {
      days: new Set<string>(),
      months: new Set<string>(),
      numbers: new Set<string>(),
      names: new Set<string>(),
    },
  );
  return (
    extra(m.days, q.days) ||
    extra(m.months, q.months) ||
    extra(m.numbers, q.numbers) ||
    extra(m.names, q.names) ||
    disjoint(m.days, q.days)
  );
}

// ── matching ────────────────────────────────────────────────────────────

export type MatchStep =
  | { kind: 'certain'; item: ExactAnswer }
  | { kind: 'borderline'; item: ExactAnswer; overlap: number }
  | { kind: 'none' };

function overlap(a: string[], b: string[]): number {
  const sa = new Set(a);
  const sb = new Set(b);
  if (!sa.size || !sb.size) return 0;
  const common = [...sa].filter((w) => sb.has(w)).length;
  return common / Math.max(sa.size, sb.size);
}

/**
 * The deterministic part of matching. `certain` needs the same text as the question or an
 * approved wording, and facts that agree; `borderline` is the closest item by shared words, facts
 * agreeing, for the model check; anything else is `none`.
 */
/** Everyday words that never change what is asked (English and Hinglish). */
const FILLER = new Set(
  (
    'about also aren been could does doing from have hello here into just kindly know like ' +
    'need please still tell than thank thanks that their them there these they this those ' +
    'want what when where which will with would your yours guys bhai ' +
    'aapka aapke aapki batao bataiye bataye chahiye hain hamein hota hoga hoon karo karna ' +
    'kitna kitne kitni milega milta mujhe sakta sakte'
  ).split(' '),
);

/**
 * Content words in the message that no form of the question has ("group", "evening",
 * "students", "yoga"). A message with one asks something narrower or different, so the fixed
 * answer was not written for it: never a match, before any model check.
 */
export function newWords(message: string, item: ExactAnswer): string[] {
  const known = new Set(
    [item.question, ...item.wordings].flatMap((form) => words(form)),
  );
  const has = (w: string) =>
    known.has(w) || known.has(w.replace(/e?s$/, '')) || known.has(`${w}s`);
  return words(message).filter(
    (w) =>
      w.length >= 4 && !/^\d/.test(w) && !FILLER.has(w) && !dayOf(w) && !has(w),
  );
}

export function matchStep(message: string, items: ExactAnswer[]): MatchStep {
  const on = items.filter((item) => item.on);
  if (!on.length) return { kind: 'none' };
  const ws = words(message);
  if (!ws.length || ws.length > EXACT_ANSWER_LIMITS.messageWords) {
    return { kind: 'none' };
  }
  const said = ws.join(' ');
  for (const item of on) {
    const forms = [item.question, ...item.wordings].map(normalise);
    if (forms.includes(said) && !factsDiffer(message, item)) {
      return { kind: 'certain', item };
    }
  }
  let best: { item: ExactAnswer; overlap: number } | null = null;
  for (const item of on) {
    if (factsDiffer(message, item) || newWords(message, item).length) continue;
    const score = Math.max(
      ...[item.question, ...item.wordings].map((form) =>
        overlap(ws, words(form)),
      ),
    );
    if (
      score >= EXACT_ANSWER_LIMITS.candidateOverlap &&
      (!best || score > best.overlap)
    ) {
      best = { item, overlap: score };
    }
  }
  return best ? { kind: 'borderline', ...best } : { kind: 'none' };
}
