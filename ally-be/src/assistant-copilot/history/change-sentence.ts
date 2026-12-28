import {
  BOT_DRAFT_TONES,
  PurposeId,
} from '../../bot-draft/enum/bot-draft.enum';
import { versionOf } from '../../bot-draft/home/home-fields';
import { MEASURE_COPY } from '../../bot-draft/scorecard/success-measure';
import {
  ChatbotAnswerMode,
  ChatbotKnowledgeSource,
} from '../../chatbot/enum/chatbot.enum';
import {
  ALERT_MODES,
  AUDIENCE_AGES,
  CRISIS_RESUME_RULES,
} from '../../chatbot/safety/safety-settings';
import {
  normaliseRiskLadder,
  RISK_LEVEL_LABELS,
  RISK_LEVELS,
  RISK_STEP_LABELS,
} from '../../chatbot/risk-ladder/risk-ladder';
import { configField } from '../config/config-fields';
import {
  ACCESS_LABELS,
  AS_TODAY,
  FEEDBACK_LABELS,
  LAYOUT_LABELS,
  LENGTH_LABELS,
  mergeFor,
  MODEL_LABELS,
  NO_ANSWER_LABELS,
  PAGE_ACCESS_LABELS,
  READING_LABELS,
  READING_LEVEL_LABELS,
  toneLabel,
} from '../config/lever-merges';
import {
  modelTierOf,
  readingOf,
  type RetrievalSettings,
} from '../config/lever-presets';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import { leverEntry } from '../levers/lever-catalogue';
import { isLever, type LeverKey, type LeverValue } from '../levers/lever.types';

/**
 * History in plain words (Good Bots phase 2): the one place that writes the sentence a History row,
 * the copilot's catch-up and the change cards show for a change, so a builder can read each change
 * without knowing a field name or reading JSON:
 *
 *   "How it sounds: Friendly → Warm. Live now."
 *   "Added 3 exact answers. Not published yet."
 *   "Turned off memory. People’s earlier chats are no longer used."
 *
 * A sentence is a headline (what changed, from what to what where it fits, from the field's
 * stored before and after), an optional prefix (Undid, Discarded, Restored) and a state clause
 * (live now, waiting, never went live). `ChangeEventService.record` composes it for every row it
 * stores; `summaryNow` composes it again when a row is read, so the state clause follows Apply and
 * Discard, and a row written before this file existed ("Greeting updated") reads the same way from
 * its stored before and after. Nothing is migrated.
 *
 * Labels and value kinds come from the registry (`config/config-fields.ts`), the lever catalogue
 * (`levers/lever-catalogue.ts`) and the merges' own option labels (`config/lever-merges.ts`). A
 * field it doesn't know falls back to "<its label> changed", never to a raw key. A secret's value
 * is never shown (`isSecretField`).
 *
 * Pure: no I/O.
 */

// ── words ────────────────────────────────────────────────────────────────────────────────────

// COPY: needs approval (every user-facing string in this file)
const W = {
  live: 'Live now.',
  wentLive: 'Went live.',
  // FX21 TA-4: a waiting row only exists on a live bot, where "Waiting to go live" read as if the
  // bot weren't live. The header's own words instead ("1 change not published yet · Publish
  // changes"). COPY: TEXTS-FX21 C-1, needs approval
  waiting: 'Not published yet.',
  neverLive: 'Never went live.',
  undid: 'Undid: ',
  discarded: 'Discarded: ',
  restoredFrom: (day: string) => `Restored from ${day}: `,
  restored: 'Restored: ',
  noChange: 'saved with no change',
  changed: 'changed',
  setTo: (value: string) => `set to ${value}`,
  cleared: 'cleared',
  clearedWas: (value: string) => `cleared (it was ${value})`,
  edited: 'edited:',
  written: 'written:',
  turnedOn: 'turned on',
  turnedOff: 'turned off',
  hidden: 'Hidden',
  secretChanged: 'changed. The value is hidden',
  reordered: 'reordered',
  removed: 'removed',
  customByAlly: 'Custom, set by Ally',
  notSet: 'not set',
  someone: 'Someone',
  you: 'You',
  ally: 'Ally',
  copilot: 'The copilot',
  copilotAfter: (who: string) => `The copilot, after ${who} approved it`,
  upgrade: 'A template upgrade',
  upgradeBy: (who: string) => `A template upgrade, started by ${who}`,
  aSetting: 'A setting',
} as const;

const SHORT_TEXT = 40;
const EXCERPT = 48;

// ── value speech ─────────────────────────────────────────────────────────────────────────────

interface ListSpeech {
  kind: 'list';
  /** One item, with its article ("an exact answer"). */
  one: string;
  many: string;
  /** Records: what identifies an item and what names it. */
  record?: boolean;
  name?: (item: unknown) => string | null;
  /** Names that read without quotes (languages). */
  bare?: boolean;
}

type Speech =
  | { kind: 'text'; long?: boolean }
  | { kind: 'choice'; labels: Readonly<Record<string, string>> }
  | { kind: 'toggle'; on?: string; off?: string }
  | { kind: 'number'; unit: string }
  | ListSpeech
  | {
      kind: 'parts';
      parts: Readonly<Record<string, { label: string; speech?: Speech }>>;
      /** Stored keys nobody edits any more. */
      ignore?: readonly string[];
      /**
       * RX1 E5: each part's label is a name, not the start of a phrase ("A possible sign of risk"),
       * so it is said as "Label: change", never run into the change.
       */
      named?: boolean;
    }
  | { kind: 'secret' }
  | { kind: 'opaque' }
  | { kind: 'custom'; say: (before: unknown, after: unknown) => Piece | null };

/** What a value's change says after its label, and whether it holds the whole before and after. */
interface Piece {
  /** After the label: "Friendly → Warm", "turned on", "edited: “…” → “…”". */
  change: string;
  /** The whole headline, when it reads better as its own sentence ("Turned off memory"). */
  whole?: string;
  /** Joined to the label with a space instead of ": " ("Greeting edited: …"). */
  spaced?: boolean;
  complete: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const blank = (value: unknown) =>
  value === null || value === undefined || value === '';
const same = (a: unknown, b: unknown) =>
  versionOf(a ?? null) === versionOf(b ?? null);
const squash = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const q = (text: string) => `“${text}”`;

/** "messagesPerVisitorPerHour", "keep_chats_days" → "Messages per visitor per hour". */
export function humanise(key: string): string {
  const words = key
    .replace(/[._-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

/** "Website bubble" → "website bubble"; "AI model", "WhatsApp" stay as they are. */
const lowerFirst = (label: string) =>
  label.length > 1 && label[1] === label[1].toLowerCase()
    ? label[0].toLowerCase() + label.slice(1)
    : label;

/** At most `max` characters, cut at a word, with an ellipsis. */
function clip(text: string, max = EXCERPT): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Short excerpts of two texts, starting near where they first differ, so an edit in the middle of
 * a long text shows the words that changed.
 */
function excerpts(a: string, b: string): [string, string] {
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) {
    common += 1;
  }
  if (common <= 24) return [clip(a), clip(b)];
  const from = a.lastIndexOf(' ', common - 12);
  const start = from > 0 ? from + 1 : 0;
  const lead = start > 0 ? '…' : '';
  return [lead + clip(a.slice(start)), lead + clip(b.slice(start))];
}

function textPiece(a: unknown, b: unknown, long = false): Piece {
  const x = squash(typeof a === 'string' ? a : '');
  const y = squash(typeof b === 'string' ? b : '');
  if (!x && y) {
    const shown = clip(y);
    return long
      ? { change: `${W.written} ${q(shown)}`, spaced: true, complete: false }
      : { change: W.setTo(q(shown)), complete: shown === y };
  }
  if (x && !y) {
    const shown = clip(x);
    return { change: W.clearedWas(q(shown)), complete: shown === x };
  }
  if (long || x.length > SHORT_TEXT || y.length > SHORT_TEXT) {
    const [ea, eb] = excerpts(x, y);
    return {
      change: `${W.edited} ${q(ea)} → ${q(eb)}`,
      spaced: true,
      complete: ea === x && eb === y,
    };
  }
  return { change: `${q(x)} → ${q(y)}`, complete: true };
}

function choicePiece(
  a: unknown,
  b: unknown,
  labels: Readonly<Record<string, string>>,
): Piece {
  // A value that isn't one option (an older shape) is said as changed, never as "[object …]".
  if ([a, b].some((v) => v !== null && typeof v === 'object')) {
    return { change: W.changed, spaced: true, complete: false };
  }
  const say = (v: unknown) =>
    blank(v)
      ? (labels.null ?? W.notSet)
      : (labels[String(v)] ?? humanise(String(v)));
  if (blank(a) && labels.null === undefined) {
    return { change: W.setTo(say(b)), complete: true };
  }
  return { change: `${say(a)} → ${say(b)}`, complete: true };
}

function togglePiece(
  label: string,
  b: unknown,
  speech: { on?: string; off?: string },
): Piece {
  const on = b === true;
  return {
    change: on ? W.turnedOn : W.turnedOff,
    whole: on
      ? (speech.on ?? `Turned on ${lowerFirst(label)}`)
      : (speech.off ?? `Turned off ${lowerFirst(label)}`),
    complete: true,
  };
}

function amount(value: number, unit: string): string {
  if (unit === 'usd') return `$${value}`;
  if (!unit) return String(value);
  return `${value} ${value === 1 ? unit.replace(/s$/, '') : unit}`;
}

function numberPiece(a: unknown, b: unknown, unit: string): Piece {
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  if ([a, b].some((v) => !blank(v) && typeof v !== 'number')) {
    return { change: W.changed, spaced: true, complete: false };
  }
  const x = num(a);
  const y = num(b);
  if (y === null) return { change: W.removed, complete: true };
  if (x === null) return { change: W.setTo(amount(y, unit)), complete: true };
  return {
    change: `${amount(x, unit === 'usd' ? unit : '')} → ${amount(y, unit)}`,
    complete: true,
  };
}

function listPiece(a: unknown, b: unknown, speech: ListSpeech): Piece {
  const before = Array.isArray(a) ? a : [];
  const after = Array.isArray(b) ? b : [];
  const keyOf = (item: unknown) =>
    speech.record && isRecord(item) && typeof item.id === 'string'
      ? item.id
      : typeof item === 'string'
        ? squash(item).toLowerCase()
        : versionOf(item);
  const had = new Map(before.map((item) => [keyOf(item), item]));
  const has = new Map(after.map((item) => [keyOf(item), item]));
  const added = after.filter((item) => !had.has(keyOf(item)));
  const removed = before.filter((item) => !has.has(keyOf(item)));
  const changed = after.filter(
    (item) => had.has(keyOf(item)) && !same(had.get(keyOf(item)), item),
  );
  const nameOf = (item: unknown): string | null => {
    const name = speech.name
      ? speech.name(item)
      : typeof item === 'string'
        ? item
        : null;
    if (!name || !squash(name)) return null;
    return speech.bare ? squash(name) : q(clip(squash(name)));
  };
  const total = added.length + removed.length + changed.length;
  if (!total) return { change: W.reordered, complete: false };
  const verbs: [unknown[], string][] = [
    [added, 'Added'],
    [removed, 'Removed'],
    [changed, 'Changed'],
  ];
  const only = verbs.filter(([items]) => items.length);
  if (only.length === 1) {
    const [items, verb] = only[0];
    if (items.length === 1) {
      const name = nameOf(items[0]);
      return {
        change: `${verb.toLowerCase()} ${speech.one}`,
        whole: name
          ? `${verb} ${speech.one}: ${name}`
          : `${verb} ${speech.one}`,
        // A record (an exact answer) is named, not shown whole: Details keeps its answer.
        complete: !speech.record && Boolean(name) && !name!.endsWith('…”'),
      };
    }
    return {
      change: `${items.length} ${verb.toLowerCase()}`,
      whole: `${verb} ${items.length} ${speech.many}`,
      complete: false,
    };
  }
  return {
    change: only
      .map(([items, verb]) => `${items.length} ${verb.toLowerCase()}`)
      .join(', '),
    complete: false,
  };
}

function partsPiece(
  a: unknown,
  b: unknown,
  speech: Extract<Speech, { kind: 'parts' }>,
): Piece | null {
  if (!isRecord(a ?? {}) || !isRecord(b ?? {})) {
    return { change: W.changed, spaced: true, complete: false };
  }
  const x = (a ?? {}) as Record<string, unknown>;
  const y = (b ?? {}) as Record<string, unknown>;
  const keys = [
    ...Object.keys(speech.parts),
    ...[...new Set([...Object.keys(x), ...Object.keys(y)])].filter(
      (key) => !(key in speech.parts),
    ),
  ].filter((key) => !speech.ignore?.includes(key));
  const said: Piece[] = [];
  const clauses: string[] = [];
  for (const key of keys) {
    if (same(x[key], y[key])) continue;
    const part = speech.parts[key];
    const label = part?.label ?? humanise(key);
    const partSpeech: Speech = SECRET_KEY.test(key)
      ? { kind: 'secret' }
      : (part?.speech ?? inferSpeech(x[key], y[key]));
    const piece = pieceFor(label, partSpeech, x[key], y[key]);
    if (!piece) continue;
    said.push(piece);
    clauses.push(
      speech.named
        ? `${label}: ${piece.change}`
        : `${lowerFirst(label)} ${piece.change}`,
    );
  }
  if (!said.length) return null;
  return {
    change: clauses.join('; '),
    complete: said.every((p) => p.complete),
  };
}

// COPY: needs approval (the default's name, as the form shows it).
const RISK_LADDER_SPEECH: Extract<Speech, { kind: 'parts' }> = {
  kind: 'parts',
  named: true,
  parts: Object.fromEntries(
    RISK_LEVELS.map((level) => [
      level,
      {
        label: RISK_LEVEL_LABELS[level],
        speech: {
          kind: 'choice',
          labels: { ...RISK_STEP_LABELS, null: 'Default for its safety pack' },
        },
      },
    ]),
  ),
};

/** Good Bots phase 5: a risk ladder's rungs as one step (or null) per level, then said as parts. */
function riskLadder(a: unknown, b: unknown): Piece | null {
  const steps = (value: unknown) => {
    const rungs = normaliseRiskLadder(value) ?? [];
    return Object.fromEntries(
      RISK_LEVELS.map((level) => [
        level,
        rungs.find((r) => r.level === level)?.step ?? null,
      ]),
    );
  };
  return partsPiece(steps(a), steps(b), RISK_LADDER_SPEECH);
}

function inferSpeech(a: unknown, b: unknown): Speech {
  const sample = blank(b) ? a : b;
  if (typeof sample === 'boolean') return { kind: 'toggle' };
  if (typeof sample === 'number') return { kind: 'number', unit: '' };
  if (typeof sample === 'string') {
    return { kind: 'text', long: sample.length > SHORT_TEXT };
  }
  if (Array.isArray(sample)) {
    return {
      kind: 'list',
      one: 'an item',
      many: 'items',
      record: sample.some(isRecord),
      name: (item) => (typeof item === 'string' ? item : null),
    };
  }
  return { kind: 'opaque' };
}

function pieceFor(
  label: string,
  speech: Speech,
  a: unknown,
  b: unknown,
): Piece | null {
  switch (speech.kind) {
    case 'text':
      return typeof (a ?? '') === 'string' && typeof (b ?? '') === 'string'
        ? textPiece(a, b, speech.long)
        : { change: W.changed, spaced: true, complete: false };
    case 'choice':
      return choicePiece(a, b, speech.labels);
    case 'toggle':
      return typeof b === 'boolean'
        ? togglePiece(label, b, speech)
        : { change: W.changed, spaced: true, complete: false };
    case 'number':
      return numberPiece(a, b, speech.unit);
    case 'list':
      return listPiece(a, b, speech);
    case 'parts':
      return partsPiece(a, b, speech);
    case 'secret':
      return { change: W.secretChanged, spaced: true, complete: true };
    case 'custom':
      return speech.say(a, b);
    default:
      return { change: W.changed, spaced: true, complete: false };
  }
}

// ── each registry field ──────────────────────────────────────────────────────────────────────

const TONES = Object.fromEntries(BOT_DRAFT_TONES.map((t) => [t, toneLabel(t)]));

const PURPOSES: Record<PurposeId, string> = {
  [PurposeId.ANSWER]: 'Answering questions',
  [PurposeId.ENQUIRIES]: 'Taking enquiries and bookings',
  [PurposeId.TRAINING]: 'Training and practice',
  [PurposeId.GUIDE]: 'Guiding people step by step',
  [PurposeId.CUSTOM]: 'Something else',
  [PurposeId.SESSION]: 'A guided session',
};

const ANSWER_MODES: Record<ChatbotAnswerMode, string> = {
  [ChatbotAnswerMode.DOCUMENTS_ONLY]: 'Only its documents',
  [ChatbotAnswerMode.DOCUMENTS_AND_GENERAL]:
    'Its documents, then general knowledge',
};

const KNOWLEDGE_SOURCES: Record<ChatbotKnowledgeSource, string> = {
  [ChatbotKnowledgeSource.SELECTED]: 'The documents chosen for it',
  [ChatbotKnowledgeSource.ORGANISATION]: 'Its organisation’s documents',
};

const AGES: Record<(typeof AUDIENCE_AGES)[number], string> = {
  unstated: 'Not said',
  adults: 'Adults only',
  includes_minors: 'Includes people under 18',
};

const ALERTS: Record<(typeof ALERT_MODES)[number], string> = {
  immediate: 'At once',
  digest: 'In a daily summary',
};

const RESUMES: Record<(typeof CRISIS_RESUME_RULES)[number], string> = {
  never: 'A person always takes over',
  after_idle: 'Back to the good bot after a quiet spell',
};

/** Each pack's short name, as setup's sentence names it. */
const PACKS: Record<string, string> = {
  mental_health: 'Mental health',
  medical: 'Medical',
  pharmacy: 'Pharmacy',
  minors: 'Young people',
  legal_financial: 'Legal and financial',
  standard: 'Facts only',
  care_team_internal: 'Care team',
};

const STATUS: Record<string, string> = {
  draft: 'Not live yet',
  live: 'Live',
  paused: 'Paused',
};

let languageNames: Intl.DisplayNames | null | undefined;
/**
 * FIX-14DEC 6 (P20): the words owners use, where the runtime's differ. `hi-Latn` was
 * "Hindi (Latin)" in the receipt; everywhere else in the product it is Hinglish.
 */
const OWN_LANGUAGE_NAMES: Record<string, string> = { 'hi-latn': 'Hinglish' };
/** "hi" → "Hindi"; a code the runtime doesn't know stays a code. */
function languageName(code: unknown): string {
  const text = squash(code);
  if (!text) return W.notSet;
  const own = OWN_LANGUAGE_NAMES[text.toLowerCase()];
  if (own) return own;
  if (languageNames === undefined) {
    try {
      languageNames = new Intl.DisplayNames(['en'], { type: 'language' });
    } catch {
      languageNames = null;
    }
  }
  try {
    return languageNames?.of(text) ?? text;
  } catch {
    return text;
  }
}

const LANGUAGE_LIST: ListSpeech = {
  kind: 'list',
  one: 'a language',
  many: 'languages',
  bare: true,
  name: (item) => languageName(item),
};

const languages = (a: unknown, b: unknown): Piece => {
  const x = Array.isArray(a) ? a.map(String) : [];
  const y = Array.isArray(b) ? b.map(String) : [];
  const sameSet = x.length === y.length && x.every((code) => y.includes(code));
  if (sameSet && x[0] !== y[0]) {
    return {
      change: '',
      whole: `Main language: ${languageName(x[0])} → ${languageName(y[0])}`,
      complete: true,
    };
  }
  return listPiece(x, y, LANGUAGE_LIST);
};

const MEMORY_OFF =
  'Turned off memory. People’s earlier chats are no longer used';
const MEMORY_ON = 'Turned on memory. It remembers people between chats';

const memory = (a: unknown, b: unknown): Piece | null => {
  const x = isRecord(a) ? a : {};
  const y = isRecord(b) ? b : {};
  const sentences: string[] = [];
  if (Boolean(x.on) !== Boolean(y.on)) {
    sentences.push(y.on === true ? MEMORY_ON : MEMORY_OFF);
  }
  const list = same(x.neverStore ?? [], y.neverStore ?? [])
    ? null
    : listPiece(x.neverStore, y.neverStore, {
        kind: 'list',
        one: 'a thing it never remembers',
        many: 'things it never remembers',
      });
  if (list) sentences.push(list.whole ?? `Never remembers: ${list.change}`);
  if (!sentences.length) return null;
  return {
    change: '',
    whole: sentences.join('. '),
    complete: !list || list.complete,
  };
};

// MESH3: each part's model, said part by part with the approved lever sentences (TEXTS-MESH3).
const RECIPE_PART_NAMES: Record<string, string> = {
  knowledge: 'Knowledge',
  bot: 'The whole bot',
  'procedures:session': 'The session',
  memory: 'Memory',
  'settings:translation': 'Languages',
  'settings:tone': 'Tone',
};
const RECIPE_WHEN: Record<string, string> = {
  always: 'every time this part leads the reply',
  hard: 'only for hard questions',
  asked: 'only when someone asks about this part',
};
const recipePartName = (ref: string): string =>
  RECIPE_PART_NAMES[ref] ?? (ref.startsWith('tables:') ? ref.slice(7) : ref);

// FX17 F3 (T16-1): a recipe card's From and To, part by part, never "Details in History".
// COPY: approved by Shehbaz 17 Dec (TEXTS-FX17 F4–F6)
const RECIPE_WORDS = {
  defaultModel: "the bot's default model",
  steps: (n: number) => `up to ${n} step${n === 1 ? '' : 's'}`,
  time: (n: number) => `Replies within ${n} seconds`,
  noTime: 'No time limit of its own',
} as const;

const recipePartWords = (p: Record<string, unknown>): string => {
  const bits = [blank(p.model) ? RECIPE_WORDS.defaultModel : String(p.model)];
  const when = blank(p.when) ? undefined : RECIPE_WHEN[String(p.when)];
  if (when) bits.push(when);
  if (!blank(p.steps)) bits.push(RECIPE_WORDS.steps(Number(p.steps)));
  return bits.join(', ');
};

/** Each part (and the reply time) that differs between two recipes, one line a side. */
function recipeWords(a: unknown, b: unknown): { from: string[]; to: string[] } {
  const x = isRecord(a) ? a : {};
  const y = isRecord(b) ? b : {};
  const xParts = isRecord(x.parts) ? x.parts : {};
  const yParts = isRecord(y.parts) ? y.parts : {};
  const from: string[] = [];
  const to: string[] = [];
  for (const ref of [
    ...new Set([...Object.keys(xParts), ...Object.keys(yParts)]),
  ]) {
    if (ref.startsWith('safety')) continue;
    const was = isRecord(xParts[ref]) ? xParts[ref] : {};
    const now = isRecord(yParts[ref]) ? yParts[ref] : {};
    if (same(was, now)) continue;
    const part = recipePartName(ref);
    from.push(`${part}: ${recipePartWords(was)}`);
    to.push(`${part}: ${recipePartWords(now)}`);
  }
  const xTime = isRecord(x.bot) ? x.bot.time_s : undefined;
  const yTime = isRecord(y.bot) ? y.bot.time_s : undefined;
  if (!same(xTime ?? null, yTime ?? null)) {
    from.push(
      blank(xTime) ? RECIPE_WORDS.noTime : RECIPE_WORDS.time(Number(xTime)),
    );
    to.push(
      blank(yTime) ? RECIPE_WORDS.noTime : RECIPE_WORDS.time(Number(yTime)),
    );
  }
  return { from, to };
}

const recipe = (a: unknown, b: unknown): Piece | null => {
  const x = isRecord(a) ? a : {};
  const y = isRecord(b) ? b : {};
  const xParts = isRecord(x.parts) ? x.parts : {};
  const yParts = isRecord(y.parts) ? y.parts : {};
  const sentences: string[] = [];
  for (const ref of [
    ...new Set([...Object.keys(xParts), ...Object.keys(yParts)]),
  ]) {
    const before = isRecord(xParts[ref]) ? xParts[ref] : {};
    const after = isRecord(yParts[ref]) ? yParts[ref] : {};
    const part = recipePartName(ref);
    if (!same(before.model ?? null, after.model ?? null)) {
      sentences.push(
        blank(after.model)
          ? `${part} uses the bot's default again`
          : `Use ${String(after.model)} for ${part}`,
      );
    }
    const when = RECIPE_WHEN[String(after.when ?? 'always')];
    if (!same(before.when ?? 'always', after.when ?? 'always') && when) {
      sentences.push(`${part}'s model writes the reply ${when}`);
    }
    if (
      !same(before.steps ?? null, after.steps ?? null) &&
      !blank(after.steps)
    ) {
      sentences.push(`${part} may take up to ${Number(after.steps)} steps`);
    }
  }
  const xBot = isRecord(x.bot) ? x.bot : {};
  const yBot = isRecord(y.bot) ? y.bot : {};
  if (!same(xBot.time_s ?? null, yBot.time_s ?? null) && !blank(yBot.time_s)) {
    sentences.push(`Replies within ${Number(yBot.time_s)} seconds`);
  }
  if (!sentences.length) return null;
  return { change: '', whole: sentences.join('. '), complete: true };
};

// Good Bots phase 5: Feedback from people, part by part; cleared, it says what that means.
// COPY: needs approval
const FEEDBACK_AS_BEFORE =
  'set back to as it was (the chat page asks after answers; WhatsApp never asks)';

// Good Bots phase 5: Follow-ups, said by their check-ins' timing: "Follow-ups: turned on (a check-in
// 24 hours after a session)". A change to wording, templates, quiet hours or night mode alone reads
// as edited.
// COPY: needs approval
const checkInsSaid = (value: unknown): string | null => {
  const checkIns = isRecord(value) ? value.checkIns : null;
  if (!Array.isArray(checkIns) || !checkIns.length) return null;
  const hours = checkIns
    .map((c: unknown) => (isRecord(c) ? Number(c.delayHours) : NaN))
    .filter((h) => Number.isFinite(h))
    .sort((x, y) => x - y);
  const when = `${hours.join(hours.length === 2 ? ' and ' : ', ')} hours after a session`;
  return checkIns.length === 1
    ? `a check-in ${when}`
    : `${checkIns.length} check-ins, ${when}`;
};

const followUps = (a: unknown, b: unknown): Piece | null => {
  const was = checkInsSaid(a);
  const now = checkInsSaid(b);
  if (!now) return was ? { change: W.turnedOff, complete: true } : null;
  if (!was) return { change: `${W.turnedOn} (${now})`, complete: false };
  if (was !== now) return { change: `${was} → ${now}`, complete: false };
  return { change: W.edited.replace(/:$/, ''), spaced: true, complete: false };
};

const feedback = (a: unknown, b: unknown): Piece | null => {
  if (b === null || b === undefined) {
    return { change: FEEDBACK_AS_BEFORE, spaced: true, complete: true };
  }
  if (!isRecord(b)) return { change: W.changed, spaced: true, complete: false };
  return partsPiece(isRecord(a) ? a : null, b, {
    kind: 'parts',
    parts: {
      afterAnAnswer: {
        label: FEEDBACK_LABELS.afterAnAnswer,
        speech: { kind: 'toggle' },
      },
      afterASession: {
        label: FEEDBACK_LABELS.afterASession,
        speech: { kind: 'toggle' },
      },
    },
  });
};

const tierName = (value: unknown) => {
  const tier = modelTierOf(value as never);
  return tier === 'custom' ? W.customByAlly : MODEL_LABELS[tier];
};

const readingName = (value: unknown) => {
  const level = readingOf(value as never, {} as RetrievalSettings);
  return level === 'custom' ? W.customByAlly : READING_LABELS[level];
};

const session = (a: unknown, b: unknown): Piece => {
  const title = (v: unknown) => (isRecord(v) ? squash(v.title) : '');
  if (!a && b) {
    return {
      change: title(b) ? `added: ${q(clip(title(b)))}` : 'added',
      spaced: true,
      complete: false,
    };
  }
  if (a && !b) return { change: W.removed, spaced: true, complete: false };
  const [x, y] = [title(a), title(b)];
  return x !== y && x && y
    ? {
        change: `edited: ${q(clip(x))} → ${q(clip(y))}`,
        spaced: true,
        complete: false,
      }
    : { change: 'edited', spaced: true, complete: false };
};

// Good Bots phase 5: the Session library, by what changed in it: sessions added, removed,
// renamed, reordered or edited, and suggestions turned on or off. Cleared, it says what that means.
// COPY: needs approval
const LIBRARY_WORDS = {
  cleared: 'cleared (back to its one guided session)',
  added: (what: string) => `added ${what}`,
  removed: (what: string) => `removed ${what}`,
  renamed: (x: string, y: string) => `renamed ${x} → ${y}`,
  renamedMany: (n: number) => `renamed ${n} sessions`,
  edited: (what: string) => `edited ${what}`,
  sessions: (n: number) => `${n} sessions`,
  suggestOn: 'suggestions turned on',
  suggestOff: 'suggestions turned off',
} as const;

const sessionLibrary = (a: unknown, b: unknown): Piece => {
  const entries = (v: unknown): Record<string, unknown>[] =>
    (Array.isArray(v)
      ? v
      : isRecord(v) && Array.isArray(v.sessions)
        ? v.sessions
        : []
    ).filter(isRecord);
  // A session is known by its script's key; the bot's own session (no script) by ''.
  const keyOf = (e: Record<string, unknown>) =>
    isRecord(e.script) ? squash(e.script.key) : '';
  const titleOf = (e: Record<string, unknown>) => q(clip(squash(e.title)));
  const named = (list: Record<string, unknown>[]) =>
    list.length === 1 ? titleOf(list[0]) : LIBRARY_WORDS.sessions(list.length);
  if (b === null || b === undefined) {
    return a
      ? { change: LIBRARY_WORDS.cleared, spaced: true, complete: true }
      : { change: W.noChange, spaced: true, complete: true };
  }
  const [before, after] = [entries(a), entries(b)];
  const was = new Map(before.map((e) => [keyOf(e), e]));
  const now = new Map(after.map((e) => [keyOf(e), e]));
  const added = after.filter((e) => !was.has(keyOf(e)));
  const removed = before.filter((e) => !now.has(keyOf(e)));
  const kept = after.filter((e) => was.has(keyOf(e)));
  const renamed = kept.filter(
    (e) => squash(e.title) !== squash(was.get(keyOf(e))!.title),
  );
  const edited = kept.filter(
    (e) =>
      versionOf(e.script ?? null) !==
        versionOf(was.get(keyOf(e))!.script ?? null) ||
      squash(e.description) !== squash(was.get(keyOf(e))!.description),
  );
  const order = (list: Record<string, unknown>[], keep: Map<string, unknown>) =>
    list
      .map(keyOf)
      .filter((key) => keep.has(key))
      .join(' ');
  const changes: string[] = [];
  if (added.length) changes.push(LIBRARY_WORDS.added(named(added)));
  if (removed.length) changes.push(LIBRARY_WORDS.removed(named(removed)));
  if (renamed.length > 2) {
    changes.push(LIBRARY_WORDS.renamedMany(renamed.length));
  } else {
    for (const e of renamed) {
      changes.push(
        LIBRARY_WORDS.renamed(titleOf(was.get(keyOf(e))!), titleOf(e)),
      );
    }
  }
  if (edited.length) changes.push(LIBRARY_WORDS.edited(named(edited)));
  if (order(before, now) !== order(after, was)) changes.push(W.reordered);
  const [x, y] = [
    isRecord(a) && a.suggest === true,
    isRecord(b) && b.suggest === true,
  ];
  if (x !== y) {
    changes.push(y ? LIBRARY_WORDS.suggestOn : LIBRARY_WORDS.suggestOff);
  }
  return changes.length
    ? {
        change: changes.join(', '),
        // A script's edit, or many sessions at once, has more to it than the sentence says.
        complete:
          !edited.length &&
          renamed.length <= 2 &&
          added.length <= 1 &&
          removed.length <= 1,
      }
    : { change: W.noChange, spaced: true, complete: true };
};

const opaque: Speech = { kind: 'opaque' };
const longText: Speech = { kind: 'text', long: true };
const shortText: Speech = { kind: 'text' };
const minutes: Speech = { kind: 'number', unit: 'minutes' };

/**
 * Every registry field (`CONFIG_FIELDS`), with the label its sentence uses when it differs from
 * the registry's, and how its stored value is said. A guard test keeps this complete.
 */
const FIELDS: Readonly<Record<string, { label?: string; speech: Speech }>> = {
  name: { speech: shortText },
  assistantName: { speech: shortText },
  introduction: { speech: longText },
  tone: { speech: { kind: 'choice', labels: TONES } },
  voice: { speech: { kind: 'choice', labels: TONES } },
  instructions: { speech: longText },
  languages: { speech: { kind: 'custom', say: languages } },
  language: {
    speech: {
      kind: 'custom',
      say: (a, b) => ({
        change: `${languageName(a)} → ${languageName(b)}`,
        complete: true,
      }),
    },
  },
  suggestedQuestions: {
    speech: {
      kind: 'list',
      one: 'a suggested question',
      many: 'suggested questions',
    },
  },
  declineText: { speech: longText },
  extraNever: {
    speech: {
      kind: 'list',
      one: 'a rule of its own',
      many: 'rules of its own',
    },
  },
  packRules: { speech: opaque },
  ownerNotes: { speech: longText },
  exactAnswers: {
    speech: {
      kind: 'list',
      one: 'an exact answer',
      many: 'exact answers',
      record: true,
      name: (item) => (isRecord(item) ? squash(item.question) : null),
    },
  },
  topics: { speech: { kind: 'list', one: 'a topic', many: 'topics' } },
  purpose: { speech: { kind: 'choice', labels: PURPOSES } },
  purposeNote: { speech: longText },
  audience: { speech: { kind: 'text', long: true } },
  prechat: {
    speech: {
      kind: 'list',
      one: 'a question before the chat',
      many: 'questions before the chat',
      record: true,
      name: (item) =>
        isRecord(item)
          ? squash(item.question ?? item.label ?? item.text) || null
          : typeof item === 'string'
            ? item
            : null,
    },
  },
  branding: { speech: opaque },
  pageLook: { speech: opaque },
  design: { speech: opaque },
  disclaimer: { speech: longText },
  crisisText: { speech: longText },
  humanContact: {
    speech: {
      kind: 'parts',
      parts: {
        phone: { label: 'Phone', speech: shortText },
        email: { label: 'Email', speech: shortText },
        url: { label: 'Link', speech: shortText },
      },
    },
  },
  avoidTopics: {
    speech: { kind: 'list', one: 'a topic to avoid', many: 'topics to avoid' },
  },
  archivedMessage: { speech: longText },
  whatsappAccess: { speech: { kind: 'choice', labels: ACCESS_LABELS } },
  pageLimits: {
    speech: {
      kind: 'parts',
      parts: {
        messagesPerVisitorPerHour: {
          label: 'Messages per person per hour',
          speech: { kind: 'number', unit: 'messages' },
        },
        messagesPerVisitorPerDay: {
          label: 'Messages per person per day',
          speech: { kind: 'number', unit: 'messages' },
        },
        maxMessageChars: {
          label: 'Longest message',
          speech: { kind: 'number', unit: 'characters' },
        },
        dailyCapPerBot: {
          label: 'Messages a day in all',
          speech: { kind: 'number', unit: 'messages' },
        },
        dailyUsd: {
          label: 'Daily spend',
          speech: { kind: 'number', unit: 'usd' },
        },
        weeklyUsd: {
          label: 'Weekly spend',
          speech: { kind: 'number', unit: 'usd' },
        },
        monthlyUsd: {
          label: 'Monthly spend',
          speech: { kind: 'number', unit: 'usd' },
        },
      },
    },
  },
  pageStatus: {
    speech: { kind: 'choice', labels: { on: 'On', off: 'Off' } },
  },
  pageAccess: { speech: { kind: 'choice', labels: PAGE_ACCESS_LABELS } },
  handover: {
    speech: {
      kind: 'parts',
      parts: {
        replyWithin: {
          label: 'The team usually replies within',
          speech: shortText,
        },
        autoHandBackMinutes: {
          label: 'Back to the good bot after',
          speech: minutes,
        },
        emailAfterMinutes: { label: 'Emails the team after', speech: minutes },
        showFirstName: {
          label: 'Shows the person’s first name',
          speech: { kind: 'toggle' },
        },
        hours: { label: 'Opening hours', speech: opaque },
      },
      ignore: ['autoHandBackHours'],
    },
  },
  timeZone: { speech: shortText },
  memory: { speech: { kind: 'custom', say: memory } },
  widget: {
    speech: {
      kind: 'parts',
      parts: {
        position: {
          label: 'Position',
          speech: { kind: 'choice', labels: { right: 'Right', left: 'Left' } },
        },
        label: { label: 'Label', speech: shortText },
        autoOpenSeconds: {
          label: 'Opens by itself after',
          speech: { kind: 'number', unit: 'seconds' },
        },
        showOnPhones: { label: 'Shows on phones', speech: { kind: 'toggle' } },
        allowedDomains: {
          label: 'Websites',
          speech: {
            kind: 'list',
            one: 'a website',
            many: 'websites',
            bare: true,
          },
        },
      },
    },
  },
  busyText: { speech: longText },
  unknownNumberText: { speech: longText },
  unsupportedMediaText: { speech: longText },
  model: {
    speech: {
      kind: 'custom',
      say: (a, b) => ({
        change: `${tierName(a)} → ${tierName(b)}`,
        complete: true,
      }),
    },
  },
  answerMode: { speech: { kind: 'choice', labels: ANSWER_MODES } },
  accessMode: {
    label: 'Who can chat on WhatsApp',
    speech: { kind: 'choice', labels: ACCESS_LABELS },
  },
  knowledgeSource: { speech: { kind: 'choice', labels: KNOWLEDGE_SOURCES } },
  retrieval: {
    speech: {
      kind: 'custom',
      say: (a, b) => ({
        change: `${readingName(a)} → ${readingName(b)}`,
        complete: true,
      }),
    },
  },
  noAnswerMode: {
    speech: {
      kind: 'choice',
      labels: { ...NO_ANSWER_LABELS, null: 'Reply with its own words' },
    },
  },
  audienceAge: { speech: { kind: 'choice', labels: AGES } },
  aboutChildren: {
    speech: { kind: 'toggle', on: 'about children', off: 'not about children' },
  },
  // Good Bots phase 5: "Age check: Asks their age: off → on; Minimum age: 16 years".
  ageCheck: {
    speech: {
      kind: 'parts',
      parts: {
        on: { label: 'Asks their age', speech: { kind: 'toggle' } },
        minimumAge: {
          label: 'Minimum age',
          speech: { kind: 'number', unit: 'years' },
        },
      },
    },
  },
  // Good Bots phase 5.
  runMode: {
    speech: {
      kind: 'choice',
      labels: {
        normal: 'Normal',
        scripted_only: 'Scripted only',
        safety_only: 'Safety only',
      },
    },
  },
  // Good Bots phase 5: the stored rungs, said level by level ("at risk Show crisis resources →
  // Also hand over to a person").
  riskLadder: { speech: { kind: 'custom', say: riskLadder } },
  // Good Bots phase 5.
  replyStyle: {
    speech: {
      kind: 'parts',
      parts: {
        length: {
          label: 'Length',
          speech: {
            kind: 'choice',
            labels: { ...LENGTH_LABELS, null: AS_TODAY.label },
          },
        },
        layout: {
          label: 'Lists or sentences',
          speech: {
            kind: 'choice',
            labels: { ...LAYOUT_LABELS, null: AS_TODAY.label },
          },
        },
        readingLevel: {
          label: 'Reading level',
          speech: {
            kind: 'choice',
            labels: { ...READING_LEVEL_LABELS, null: AS_TODAY.label },
          },
        },
        emoji: { label: 'Uses emoji', speech: { kind: 'toggle' } },
        splitOnWhatsApp: {
          label: 'Splits long WhatsApp replies',
          speech: { kind: 'toggle' },
        },
      },
    },
  },
  // Good Bots phase 5.
  feedback: { speech: { kind: 'custom', say: feedback } },
  // Good Bots phase 5.
  followUps: { speech: { kind: 'custom', say: followUps } },
  successMeasure: {
    speech: {
      kind: 'choice',
      labels: {
        answered: MEASURE_COPY.answered.label,
        booked: MEASURE_COPY.booked.label,
        session_finished: MEASURE_COPY.session_finished.label,
        // COPY: needs approval
        null: 'The suggested one',
      },
    },
  },
  retentionDays: { speech: { kind: 'number', unit: 'days' } },
  alertPolicy: {
    speech: {
      kind: 'parts',
      parts: {
        mode: { label: 'Alerts', speech: { kind: 'choice', labels: ALERTS } },
        recipients: {
          label: 'Also emails',
          speech: {
            kind: 'list',
            one: 'an address',
            many: 'addresses',
            bare: true,
          },
        },
      },
    },
  },
  crisisResumeRule: { speech: { kind: 'choice', labels: RESUMES } },
  waitBeforeNoOneAvailableMinutes: { speech: minutes },
  abilities: { speech: opaque },
  alwaysRead: {
    speech: {
      kind: 'list',
      one: 'a document read on every answer',
      many: 'documents read on every answer',
      name: () => null,
    },
  },
  session: {
    label: 'Guided session',
    speech: { kind: 'custom', say: session },
  },
  // Good Bots phase 5.
  sessionLibrary: { speech: { kind: 'custom', say: sessionLibrary } },
  safetyPack: {
    label: 'Safety pack',
    speech: { kind: 'choice', labels: PACKS },
  },
  // MESH2: AI and costs. The two limits are secret (`secret` on the field): only "changed".
  privacyLevel: {
    speech: {
      kind: 'choice',
      labels: { strict: 'Strict', standard: 'Standard', open: 'Open' },
    },
  },
  modelChoice: {
    speech: {
      kind: 'custom',
      say: (a, b) => ({
        change: `${modelChoiceName(a)} → ${modelChoiceName(b)}`,
        complete: true,
      }),
    },
  },
  // MESH3: one part's model, when and steps; the card names the part, the History says it changed.
  recipe: { speech: { kind: 'custom', say: recipe } },
  botMonthlyCap: { speech: { kind: 'number', unit: 'dollars' } },
  conversationCap: { speech: { kind: 'number', unit: 'dollars' } },
};

/** MESH2: "Standard" (Ally picks) or "Choose my own", as the AI and costs card says. */
function modelChoiceName(value: unknown): string {
  const mode =
    value && typeof value === 'object'
      ? (value as { mode?: unknown }).mode
      : value;
  return mode === 'own' ? 'Choose my own' : 'Standard';
}

/** The registry fields this file says in words (for the guard test). */
export const DESCRIBED_FIELDS: readonly string[] = Object.keys(FIELDS);

/** How a catalogue lever's value is said, from its kind, when no registry field writes it. */
function leverSpeech(value: LeverValue): Speech {
  switch (value.kind) {
    case 'boolean':
      return { kind: 'toggle' };
    case 'choice':
      return {
        kind: 'choice',
        labels: Object.fromEntries(value.values.map((v) => [v, humanise(v)])),
      };
    case 'number':
      return { kind: 'number', unit: value.unit };
    case 'text':
      return { kind: 'text', long: value.maxChars > 120 };
    case 'list':
      return {
        kind: 'list',
        one: 'an item',
        many: 'items',
        record: value.item === 'record',
      };
    case 'parts':
      return {
        kind: 'parts',
        parts: Object.fromEntries(
          Object.entries(value.parts).map(([key, part]) => [
            key,
            { label: humanise(key), speech: leverSpeech(part) },
          ]),
        ),
      };
    default:
      return opaque;
  }
}

// ── secrets ──────────────────────────────────────────────────────────────────────────────────

/**
 * A key that names a secret: a key, a token, a password or a credential. Whole-key match, so
 * `maxContextTokens` is not one.
 */
const SECRET_KEY =
  /^(?:api_?key|apikey|token|(?:access|refresh|auth|bearer|api|verify|webhook|app|client)_?token|.*secret.*|.*password.*|.*passcode.*|.*credential.*|private_?key)$/i;

/** A field whose value is a secret: marked so in the registry, or named like one. */
export function isSecretField(field: string | null | undefined): boolean {
  if (!field) return false;
  return Boolean(configField(field)?.secret) || SECRET_KEY.test(field);
}

/** A value as the History may show it: a secret field's, and every secret part, hidden. */
export function redactSecrets(field: string | null, value: unknown): unknown {
  if (isSecretField(field)) return blank(value) ? value : W.hidden;
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!isRecord(v)) return v;
    return Object.fromEntries(
      Object.entries(v).map(([key, inner]) => [
        key,
        SECRET_KEY.test(key) && !blank(inner) ? W.hidden : walk(inner),
      ]),
    );
  };
  return walk(value);
}

// ── the headline ─────────────────────────────────────────────────────────────────────────────

/** What a change is, as a row stores it. */
export interface ChangeFacts {
  area: ChangeArea;
  /** The registry field, a lever key, an activity (`status`), or a knowledge kind (`knowledge.chunk_added`). */
  field?: string | null;
  label?: string | null;
  before?: unknown;
  after?: unknown;
  detail?: Record<string, unknown> | null;
}

export interface Headline {
  /** What changed, from what to what, with no state and no closing full stop. */
  text: string;
  /** It holds the whole before and after, so a Details disclosure would only repeat it. */
  complete: boolean;
}

const KNOWLEDGE_KINDS: Record<string, string> = {
  chunk_added: 'Added a passage',
  chunk_edited: 'Edited a passage',
  chunk_deleted: 'Deleted a passage',
  chunk_moved: 'Moved a passage to another chapter',
  chunk_discarded: 'Discarded a passage',
  source_chaptered: 'Sorted a source into chapters',
  source_resynced: 'Read a source again',
  source_archived: 'Archived a source',
  source_removed: 'Removed a source',
  book_migrated: 'Organised the knowledge into chapters',
  book_migration_rolled_back: 'Put the knowledge back as it was',
  book_regrouped: 'Switched to the reorganised knowledge',
  book_regroup_undone: 'Undid the reorganise',
};

/** A passage's words, as a knowledge row or a fact correction stores them. */
const textOf = (value: unknown): string =>
  typeof value === 'string'
    ? squash(value)
    : isRecord(value)
      ? squash(value.text)
      : '';

/** ": “…”" or ": “…” → “…”" after a knowledge line, from the words it stores. */
function quoteTexts(before: unknown, after: unknown): Headline | null {
  const x = textOf(before);
  const y = textOf(after);
  if (x && y && x !== y) {
    const [ea, eb] = excerpts(x, y);
    return { text: `: ${q(ea)} → ${q(eb)}`, complete: ea === x && eb === y };
  }
  const one = y || x;
  if (!one) return null;
  const shown = clip(one);
  return { text: `: ${q(shown)}`, complete: shown === one };
}

function activity(facts: ChangeFacts): Headline | null {
  const { field, before, after } = facts;
  if (field === 'status') {
    const [a, b] = [String(before ?? ''), String(after ?? '')];
    if (b === 'live' && a === 'paused') {
      return {
        text: 'Resumed. People can chat with it again',
        complete: true,
      };
    }
    if (b === 'live') return { text: 'Went live', complete: true };
    if (b === 'paused') {
      return {
        text: 'Paused. People can’t chat with it until it’s resumed',
        complete: true,
      };
    }
    return {
      text: `Status: ${STATUS[a] ?? humanise(a || 'draft')} → ${STATUS[b] ?? humanise(b || 'draft')}`,
      complete: true,
    };
  }
  // RX1 C5: the access list's removal is an activity row; the registry's "Who it serves"
  // (`audience`, saved by the interview) is a setting with the same name.
  if (
    field === 'audience' &&
    (facts.area === ChangeArea.ACTIVITY || facts.area === ChangeArea.ACCESS)
  ) {
    const who = squash(before);
    return {
      text: who
        ? `Took ${q(clip(who))} off the list of who can chat`
        : 'Took someone off the list of who can chat',
      complete: true,
    };
  }
  if (field === 'helpline') {
    return { text: 'Confirmed the helpline numbers', complete: false };
  }
  if (field === 'rules')
    return { text: 'Safety rules changed', complete: false };
  if (field === 'costLocked') {
    return after === true
      ? {
          text: 'Locked the cost settings. Only Authors can change them',
          complete: true,
        }
      : { text: 'Unlocked the cost settings', complete: true };
  }
  if (field === 'fact') {
    const quoted = quoteTexts(before, after);
    return {
      text: `Corrected a detail${quoted?.text ?? ''}`,
      complete: quoted?.complete ?? false,
    };
  }
  return null;
}

/**
 * The headline of a change from its stored facts: "How it sounds: Friendly → Warm", "Added 3
 * exact answers", "Greeting edited: “Hi, I’m…” → “Hello…”". Never a raw key and never JSON.
 */
export function headlineOf(facts: ChangeFacts): Headline {
  const special = activity(facts);
  if (special) return special;
  const field = facts.field ?? null;
  if (field?.startsWith('knowledge.')) {
    const kind = field.slice('knowledge.'.length);
    const base =
      KNOWLEDGE_KINDS[kind] ?? `${facts.label ?? 'Knowledge'} changed`;
    const quoted = /^chunk_/.test(kind)
      ? quoteTexts(facts.before, facts.after)
      : null;
    return {
      text: base + (quoted?.text ?? ''),
      complete: quoted?.complete ?? false,
    };
  }
  const def = field ? configField(field) : null;
  const known = field ? FIELDS[field] : undefined;
  const lever = !def && field ? leverEntry(field as LeverKey) : undefined;
  const label =
    known?.label ??
    def?.label ??
    lever?.label ??
    facts.label ??
    (field ? humanise(field) : W.aSetting);
  if (!field) return { text: `${label} ${W.changed}`, complete: false };
  if (same(facts.before, facts.after)) {
    return { text: `${label}: ${W.noChange}`, complete: true };
  }
  const speech: Speech = isSecretField(field)
    ? { kind: 'secret' }
    : (known?.speech ??
      (lever && isLever(lever)
        ? leverSpeech(lever.value)
        : inferSpeech(facts.before, facts.after)));
  const piece = pieceFor(label, speech, facts.before, facts.after);
  if (!piece) return { text: `${label}: ${W.noChange}`, complete: true };
  if (piece.whole) return { text: piece.whole, complete: piece.complete };
  return {
    text: `${label}${piece.spaced ? ' ' : ': '}${piece.change}`,
    complete: piece.complete,
  };
}

// ── a value on its own (RX1 C1) ──────────────────────────────────────────────────────────────

// COPY: needs approval (RX1 C1)
const VALUE_WORDS = {
  blank: '—',
  details: 'Details in History',
  on: 'On',
  off: 'Off',
  added: 'Added',
  switchedOff: '(switched off)',
  otherWordings: (n: number) => `(and ${n} other wording${n === 1 ? '' : 's'})`,
} as const;

const at = (value: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>((v, key) => (isRecord(v) ? v[key] : undefined), value);

/** One value said by its speech, or null when it has no plain words (the card says "Details"). */
function sayValue(speech: Speech, value: unknown): string | null {
  if (blank(value)) return null;
  switch (speech.kind) {
    case 'text':
      return typeof value === 'string' ? value : null;
    case 'choice':
      return typeof value === 'string' || typeof value === 'number'
        ? (speech.labels[String(value)] ?? humanise(String(value)))
        : null;
    case 'toggle':
      return typeof value === 'boolean'
        ? value
          ? VALUE_WORDS.on
          : VALUE_WORDS.off
        : null;
    case 'number':
      return typeof value === 'number' ? amount(value, speech.unit) : null;
    case 'list': {
      if (!Array.isArray(value)) return null;
      const names = value.map((item) =>
        speech.name
          ? speech.name(item)
          : typeof item === 'string'
            ? item
            : null,
      );
      if (names.some((name) => !name || !squash(name))) {
        return value.length === 1
          ? speech.one
          : `${value.length} ${speech.many}`;
      }
      return (names as string[]).map(squash).join(speech.bare ? ', ' : '\n');
    }
    case 'parts': {
      if (!isRecord(value)) return null;
      const lines: string[] = [];
      for (const [key, part] of Object.entries(speech.parts)) {
        const said = SECRET_KEY.test(key)
          ? blank(value[key])
            ? null
            : W.hidden
          : sayValue(
              part.speech ?? inferSpeech(value[key], value[key]),
              value[key],
            );
        if (said) lines.push(`${part.label}: ${said}`);
      }
      return lines.length ? lines.join('\n') : null;
    }
    case 'secret':
      return W.hidden;
    case 'custom':
      return null;
    default:
      return null;
  }
}

/** A lever's value said through its form: each part by its label, a lone main part bare. */
function formWords(field: string, value: unknown): string | null | undefined {
  const form = mergeFor(field)?.form;
  if (!form?.length) return undefined;
  const lines: { label: string; text: string }[] = [];
  for (const part of form) {
    const v = part.key === null ? value : at(value, part.key);
    let text: string | null = null;
    if (part.kind === 'choice') {
      const choice = part.choices?.find((c) => c.value === (v ?? null));
      text = choice?.label ?? (typeof v === 'string' && v ? humanise(v) : null);
    } else if (part.kind === 'toggle') {
      text =
        typeof v === 'boolean' ? (v ? VALUE_WORDS.on : VALUE_WORDS.off) : null;
    } else if (part.kind === 'number') {
      text = typeof v === 'number' ? String(v) : null;
    } else if (part.kind === 'lines') {
      text = Array.isArray(v)
        ? v.filter((x) => typeof x === 'string' && x.trim()).join(', ') || null
        : typeof v === 'string' && v.trim()
          ? v
          : null;
    } else {
      text = typeof v === 'string' && v.trim() ? v : null;
    }
    if (text) lines.push({ label: part.label, text });
  }
  if (!lines.length) return null;
  if (lines.length === 1 && lines[0].label === form[0].label) {
    return lines[0].text;
  }
  return lines.map((line) => `${line.label}: ${line.text}`).join('\n');
}

/**
 * A stored value in plain words, as a change or confirm card shows it under From and To: a name, a
 * label, a list of names, part by part. Never JSON and never an id: a value with no words reads
 * "Details in History", a blank one "—".
 */
export function valueWords(field: string | null, value: unknown): string {
  if (blank(value)) return VALUE_WORDS.blank;
  if (field && isSecretField(field)) return W.hidden;
  if (field === 'languages' && Array.isArray(value)) {
    return value.map((code) => languageName(code)).join(', ');
  }
  if (field === 'language') return languageName(value);
  if (field === 'model') return tierName(value);
  if (field === 'status' && typeof value === 'string') {
    return STATUS[value] ?? humanise(value);
  }
  if (field === 'retrieval') return readingName(value);
  if (field === 'recipe' && isRecord(value)) {
    const { to } = recipeWords({}, value);
    return to.length ? to.join('\n') : VALUE_WORDS.blank;
  }
  const viaForm = field ? formWords(field, value) : undefined;
  if (viaForm !== undefined) return viaForm ?? VALUE_WORDS.details;
  const known = field ? FIELDS[field] : undefined;
  const lever = !known && field ? leverEntry(field as LeverKey) : undefined;
  const speech: Speech =
    known?.speech ??
    (lever && isLever(lever)
      ? leverSpeech(lever.value)
      : inferSpeech(value, value));
  if (Array.isArray(value) && speech.kind === 'list' && speech.record) {
    return value.length === 1 ? speech.one : `${value.length} ${speech.many}`;
  }
  return sayValue(speech, value) ?? VALUE_WORDS.details;
}

const exactAnswerWords = (item: Record<string, unknown>): string => {
  const question = squash(item.question);
  const wordings = Array.isArray(item.wordings) ? item.wordings.length : 0;
  const answers = isRecord(item.answers) ? item.answers : {};
  const answer = squash(answers.en);
  return [
    q(question),
    wordings ? ` ${VALUE_WORDS.otherWordings(wordings)}` : '',
    answer ? `: ${answer}` : '',
    item.on === false ? ` ${VALUE_WORDS.switchedOff}` : '',
  ].join('');
};

/**
 * A change's From and To in plain words. An exact answers change says only the answers that
 * changed ("Added: “When is the next camp?”: On 5 January."), never the whole list.
 */
export function changeWords(
  field: string | null,
  before: unknown,
  after: unknown,
): { before: string; after: string } {
  if (
    field === 'exactAnswers' &&
    (Array.isArray(before) || Array.isArray(after))
  ) {
    const was = (Array.isArray(before) ? before : []).filter(isRecord);
    const now = (Array.isArray(after) ? after : []).filter(isRecord);
    const keyOf = (item: Record<string, unknown>) =>
      typeof item.id === 'string' ? item.id : versionOf(item);
    const had = new Map(was.map((item) => [keyOf(item), item]));
    const has = new Map(now.map((item) => [keyOf(item), item]));
    const from: string[] = [];
    const to: string[] = [];
    for (const item of now) {
      const old = had.get(keyOf(item));
      if (!old) to.push(`${VALUE_WORDS.added}: ${exactAnswerWords(item)}`);
      else if (!same(old, item)) {
        from.push(exactAnswerWords(old));
        to.push(exactAnswerWords(item));
      }
    }
    for (const item of was) {
      if (!has.has(keyOf(item))) from.push(exactAnswerWords(item));
    }
    if (from.length || to.length) {
      return {
        before: from.join('\n') || VALUE_WORDS.blank,
        after: to.join('\n') || VALUE_WORDS.blank,
      };
    }
  }
  if (field === 'recipe' && (isRecord(before) || isRecord(after))) {
    const { from, to } = recipeWords(before, after);
    if (from.length) return { before: from.join('\n'), after: to.join('\n') };
  }
  return { before: valueWords(field, before), after: valueWords(field, after) };
}

// ── the sentence ─────────────────────────────────────────────────────────────────────────────

export type SummaryPrefix = 'undo' | 'discard' | 'restore';

export interface SummaryInput extends ChangeFacts {
  /**
   * What the writer said, if anything: a headline of its own ("Moved a passage to “Fees”"), or a
   * stored summary being read again. Left out, the headline comes from the facts.
   */
  summary?: string | null;
  prefix?: SummaryPrefix | null;
  /** For a restore: the day of the version it brought back. */
  restoredFrom?: Date | string | null;
  state?: ChangeState | null;
  /** The good bot has gone live. False drops "Live now" (nothing is live on a draft). */
  botLive?: boolean;
  /** A newer change to the same field is in force, or this one was undone. */
  superseded?: boolean;
}

export interface Summary {
  text: string;
  /** The text holds the whole before and after (see `Headline.complete`). */
  complete: boolean;
}

// "Waiting to go live" stays recognised: rows stored before FX21 TA-4 carry it.
const STATE_TAIL =
  /(?:,\s*(?:waiting to go live|now live)|\s*\b(?:Live now|Went live|Waiting to go live|Not published yet|Never went live)\.)\s*$/i;

/** The text without its state clause or closing full stop (the change cards show state apart). */
export function withoutState(summary: string | null | undefined): string {
  let text = (summary ?? '').trim();
  while (STATE_TAIL.test(text)) text = text.replace(STATE_TAIL, '').trim();
  return text.replace(/\.$/, '');
}

/** Whether a row is live or waiting, in words; empty for activity, access and a draft's changes. */
export function stateClause(input: {
  area: ChangeArea;
  state?: ChangeState | null;
  botLive?: boolean;
  superseded?: boolean;
}): string {
  if (input.area === ChangeArea.ACTIVITY || input.area === ChangeArea.ACCESS) {
    return '';
  }
  if (input.state === ChangeState.WAITING) return W.waiting;
  if (input.state === ChangeState.DISCARDED) return W.neverLive;
  if (input.botLive === false) return '';
  return input.superseded ? W.wentLive : W.live;
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "2026-12-01" → "1 Dec 2026"; the same for any date. */
export function dayWords(value: Date | string): string {
  const day = new Date(value);
  if (Number.isNaN(day.getTime())) return String(value);
  return `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
}

/**
 * The summaries written before this file, which are re-read from their stored before and after:
 * "<label> updated", "<label> changed, waiting to go live", "<label> changed".
 */
const OLD_SUMMARY =
  /^(.+?) (?:updated|changed(?:, waiting to go live|, now live)?)$/i;
const OLD_RESTORE = /^Restored .+ to its value from (\d{4}-\d{2}-\d{2})$/;

function isOldSummary(body: string, facts: ChangeFacts): boolean {
  const match = OLD_SUMMARY.exec(body.trim());
  if (!match) return false;
  const named = match[1];
  const field = facts.field ?? '';
  return [facts.label, configField(field)?.label, field].some(
    (candidate) => candidate && candidate === named,
  );
}

/** The prefix a stored summary starts with, and the rest. */
function readPrefix(summary: string): {
  prefix: SummaryPrefix | null;
  day: string | null;
  body: string | null;
} {
  const text = summary.trim();
  const restore = OLD_RESTORE.exec(text);
  if (restore) {
    return { prefix: 'restore', day: dayWords(restore[1]), body: null };
  }
  const newRestore = /^Restored from ([^:]+): (.*)$/.exec(text);
  if (newRestore) {
    return { prefix: 'restore', day: newRestore[1], body: newRestore[2] };
  }
  if (text.startsWith(W.undid)) {
    return { prefix: 'undo', day: null, body: text.slice(W.undid.length) };
  }
  if (text.startsWith(W.discarded)) {
    return {
      prefix: 'discard',
      day: null,
      body: text.slice(W.discarded.length),
    };
  }
  return { prefix: null, day: null, body: text };
}

const prefixText = (prefix: SummaryPrefix | null, day: string | null) =>
  prefix === 'undo'
    ? W.undid
    : prefix === 'discard'
      ? W.discarded
      : prefix === 'restore'
        ? day
          ? W.restoredFrom(day)
          : W.restored
        : '';

const finish = (text: string, clause: string) => {
  const body = text.trim().replace(/[\s.]+$/, '');
  // A quote that ends a sentence already ends it: “Parking is free.”
  const ended = /[!?]$|[.!?…]”$/.test(body) ? body : `${body}.`;
  return clause ? `${ended} ${clause}` : ended;
};

/**
 * The sentence a row shows: its prefix, its headline and its state clause. Writing and reading use
 * it alike, so it is idempotent: an old summary ("Greeting updated") is said again from its facts;
 * a summary already in words keeps its words and gets the clause for its state now.
 *
 * An Undo and a Discard store the reverse of the change they reverse (their before is its after),
 * so their headline is said from the swapped values: "Undid: How it sounds: Friendly → Warm".
 */
export function describeSummary(input: SummaryInput): Summary {
  const stored = input.summary?.trim() ? readPrefix(input.summary) : null;
  const prefix = input.prefix ?? stored?.prefix ?? null;
  const day = input.restoredFrom
    ? dayWords(input.restoredFrom)
    : (stored?.day ?? null);
  const reversed = prefix === 'undo' || prefix === 'discard';
  const facts: ChangeFacts = reversed
    ? { ...input, before: input.after, after: input.before }
    : input;
  const body = stored?.body ? withoutState(stored.body) : null;
  const said = headlineOf(facts);
  let head: Headline;
  if (
    !body ||
    isOldSummary(body, input) ||
    body === said.text ||
    said.text.startsWith(`${body}:`)
  ) {
    head = said;
  } else if (
    input.area === ChangeArea.KNOWLEDGE &&
    !body.includes('“') &&
    /^(knowledge\.chunk_|fact$)/.test(input.field ?? '')
  ) {
    // An older knowledge line ("Added a passage"): the words it stores, quoted.
    const quoted = quoteTexts(facts.before, facts.after);
    head = {
      text: body + (quoted?.text ?? ''),
      complete: quoted?.complete ?? false,
    };
  } else {
    head = { text: body, complete: false };
  }
  return {
    text: finish(prefixText(prefix, day) + head.text, stateClause(input)),
    complete: head.complete,
  };
}

export function composeSummary(input: SummaryInput): string {
  return describeSummary(input).text;
}

// ── who did it ───────────────────────────────────────────────────────────────────────────────

export interface ByInput {
  actor: ChangeActor;
  origin: ChangeOrigin;
  userId?: number | null;
  detail?: Record<string, unknown> | null;
}

/**
 * Who or what made a change, in words: "You", a teammate's name, "The copilot, after you approved
 * it", "Ally", "A template upgrade, started by you".
 */
export function byLine(
  event: ByInput,
  names: ReadonlyMap<number, string>,
  viewerId?: number | null,
): string {
  const person = event.userId
    ? viewerId && event.userId === viewerId
      ? 'you'
      : (names.get(event.userId) ?? null)
    : null;
  if (event.detail?.via === 'template_upgrade') {
    return person ? W.upgradeBy(person) : W.upgrade;
  }
  if (event.origin === ChangeOrigin.COPILOT) {
    return person ? W.copilotAfter(person) : W.copilot;
  }
  if (event.actor === ChangeActor.PERSON) {
    if (!event.userId) return W.someone;
    return person === 'you' ? W.you : (person ?? W.someone);
  }
  if (event.actor === ChangeActor.COPILOT) return W.copilot;
  return W.ally;
}
