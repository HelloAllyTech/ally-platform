import { oneSpaced, speakingMs } from './script';
import {
  CHARACTER_KINDS,
  EXPRESSIONS,
  type CharacterSpec,
  type Language,
  type Scene,
  type SceneType,
  type Storyboard,
  type StoryboardColors,
  type StyleId,
} from './types';

/**
 * A scene plan is what the agent (or the sample planner) proposes for the look of each scene:
 * which sentences it covers, what kind of scene it is, and the short words shown on screen.
 * It is data. `buildStoryboard` turns plans into a storyboard and decides every field itself:
 * a plan can only choose among things this file allows.
 */
export interface CharacterPlan {
  kind?: string;
  expression?: string;
  holds?: string;
}
export interface ScenePlan {
  /** Positions of the sentences this scene speaks, in the order of the script. */
  sentences: number[];
  type: string;
  caption?: string;
  value?: string;
  unit?: string;
  icon?: string;
  character?: CharacterPlan;
  left?: CharacterPlan;
  right?: CharacterPlan;
  title?: string;
  items?: string[];
  text?: string;
  attribution?: string;
  /** An image ingredient's id. Only the organisation's own ready images are accepted. */
  imageId?: string;
  alt?: string;
  headline?: string;
  day?: string;
  action?: string;
  detail?: string;
}

export interface BuildInput {
  title: string;
  style: StyleId;
  language: Language;
  colors?: StoryboardColors;
  sentences: string[];
  plans: ScenePlan[];
  /** The organisation's ready image ingredients: id to a short description. */
  images: Map<string, string>;
  /**
   * True for the organisation's own script: words shown on screen must come from their script,
   * so the agent cannot add a claim of its own.
   */
  ownWords: boolean;
}

const NUMBER_WORDS: Record<string, string> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
};
const DAYS: [RegExp, string][] = [
  [/\bmonday\b|सोमवार/i, 'MON'],
  [/\btuesday\b|मंगलवार/i, 'TUE'],
  [/\bwednesday\b|बुधवार/i, 'WED'],
  [/\bthursday\b|गुरुवार/i, 'THU'],
  [/\bfriday\b|शुक्रवार/i, 'FRI'],
  [/\bsaturday\b|शनिवार/i, 'SAT'],
  [/\bsunday\b|रविवार/i, 'SUN'],
];

const words = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:[\u2019'][\p{L}]+)?/gu) ?? [];

const clean = (value: unknown, max: number): string =>
  typeof value === 'string'
    ? oneSpaced(value.replace(/[\u0000-\u001F]/g, ' '))
        .slice(0, max)
        .trim()
    : '';

const DANGLING = new Set([
  'a',
  'an',
  'the',
  'to',
  'of',
  'and',
  '&',
  'with',
  'for',
  'in',
  'on',
  'at',
  'by',
  'be',
  'is',
  'are',
  'our',
  'your',
  'their',
  'that',
  'who',
  'or',
  // Hindi words that follow the word they belong to, or join two parts.
  '\u0915\u0947',
  '\u0915\u0940',
  '\u0915\u093e',
  '\u0915\u094b',
  '\u0938\u0947',
  '\u092e\u0947\u0902',
  '\u092a\u0930',
  '\u0928\u0947',
  '\u0914\u0930',
  '\u0932\u093f\u090f',
  'but',
  'so',
  'as',
  'from',
]);

/** Words a new phrase often starts with: a good place to cut a caption just before. */
const PHRASE_START = new Set([
  'for',
  'at',
  'on',
  'in',
  'to',
  'with',
  'every',
  'each',
  'and',
  'or',
  'who',
  'that',
  'which',
  'when',
  'where',
  'from',
  'by',
  'so',
  'because',
  'as',
  'until',
  'after',
  'before',
  'during',
  'about',
]);

/**
 * The first few words of a sentence, cut at a natural break and never left hanging on a word
 * like "a" or "with", for a caption nobody proposed. Always the script's own words. A clause
 * that is only a word or two over is kept whole ("The town library on Mill Road", not
 * "...on Mill"); a long one is cut where a new phrase begins when there is such a place.
 */
export function shortLine(text: string, maxWords = 5, maxChars = 60): string {
  const firstClause = oneSpaced(text).split(/[,;:.!?\u0964\u2014]/)[0] ?? '';
  const words = firstClause.split(' ').filter(Boolean);
  const reach = maxWords + 2;
  let cut = maxWords;
  if (words.length <= reach || firstClause.length <= 38) cut = words.length;
  else
    for (let k = reach; k >= 2; k--)
      if (
        PHRASE_START.has(words[k].toLowerCase()) &&
        !DANGLING.has(words[k - 1].toLowerCase())
      ) {
        cut = k;
        break;
      }
  const picked = words.slice(0, cut);
  while (
    picked.length > 1 &&
    DANGLING.has(picked[picked.length - 1].toLowerCase())
  )
    picked.pop();
  let line = picked.join(' ');
  while (line.length > maxChars && line.includes(' '))
    line = line.slice(0, line.lastIndexOf(' '));
  return (
    line.slice(0, maxChars).trim() ||
    oneSpaced(text).slice(0, maxChars).trim() ||
    '…'
  );
}

/** A title from the first sentence: its words without the full stop, cut between words. */
export function titleFrom(text: string, maxChars = 60): string {
  let line = oneSpaced(text).replace(/[.!?\u0964]+$/, '');
  while (line.length > maxChars && line.includes(' '))
    line = line.slice(0, line.lastIndexOf(' '));
  return line.slice(0, maxChars).trim() || 'Untitled video';
}

const HINDI_DAY: Record<string, string> = {
  SUN: '\u0930\u0935\u093f',
  MON: '\u0938\u094b\u092e',
  TUE: '\u092e\u0902\u0917\u0932',
  WED: '\u092c\u0941\u0927',
  THU: '\u0917\u0941\u0930\u0941',
  FRI: '\u0936\u0941\u0915\u094d\u0930',
  SAT: '\u0936\u0928\u093f',
};

export function dayIn(text: string): string | null {
  for (const [pattern, day] of DAYS) if (pattern.test(text)) return day;
  return null;
}

function character(
  plan: CharacterPlan | undefined,
  fallback: CharacterSpec,
): CharacterSpec {
  const pick = <T extends string>(
    value: unknown,
    allowed: readonly T[],
    or: T,
  ): T =>
    typeof value === 'string' && (allowed as readonly string[]).includes(value)
      ? (value as T)
      : or;
  return {
    kind: pick(plan?.kind, CHARACTER_KINDS, fallback.kind),
    expression: pick(plan?.expression, EXPRESSIONS, fallback.expression),
    holds: pick(plan?.holds, ['book', 'none'] as const, fallback.holds),
  };
}

/**
 * Turns scene plans into a storyboard. Returns null when the plans do not cover the script's
 * sentences exactly once and in order: then the plans are refused as a whole.
 */
export function buildStoryboard(input: BuildInput): Storyboard | null {
  const { sentences, plans } = input;
  const order = plans.flatMap((plan) =>
    Array.isArray(plan.sentences) ? plan.sentences : [],
  );
  if (order.length !== sentences.length || order.some((n, i) => n !== i))
    return null;
  if (plans.some((plan) => !plan.sentences?.length)) return null;

  const scriptWords = new Set(words(sentences.join(' ')));
  // Words shown on screen for an organisation's own script must be their words (digits for a
  // number they wrote out are fine). Otherwise the text is dropped and code picks one.
  const allowed = (text: string): boolean =>
    !input.ownWords ||
    words(text).every(
      (w) =>
        scriptWords.has(w) ||
        Object.entries(NUMBER_WORDS).some(
          ([name, digit]) => digit === w && scriptWords.has(name),
        ),
    );
  const shown = (value: unknown, max: number): string => {
    const text = clean(value, max);
    return text && allowed(text) ? text : '';
  };

  const scenes: Scene[] = plans.map((plan, i) => {
    const narration = plan.sentences.map((n) => sentences[n]).join(' ');
    const base = {
      id: `scene-${i + 1}`,
      durationMs: speakingMs(narration, input.language),
      narration,
      caption: shown(plan.caption, 70) || shortLine(narration),
    };
    const person = (): Scene => ({
      ...base,
      type: 'oneCharacter',
      character: character(plan.character, {
        kind: 'adult',
        expression: 'smile',
        holds: 'none',
      }),
    });

    switch (plan.type as SceneType) {
      case 'bigNumber': {
        const value = shown(plan.value, 10);
        if (!value) return person();
        const unit = shown(plan.unit, 20);
        return {
          ...base,
          type: 'bigNumber',
          value,
          ...(unit ? { unit } : {}),
          icon: plan.icon === 'clock' ? 'clock' : 'none',
        };
      }
      case 'twoCharacters':
        return {
          ...base,
          type: 'twoCharacters',
          left: character(plan.left, {
            kind: 'adult',
            expression: 'smile',
            holds: 'none',
          }),
          right: character(plan.right, {
            kind: 'child',
            expression: 'smile',
            holds: 'none',
          }),
        };
      case 'list': {
        const items = (Array.isArray(plan.items) ? plan.items : [])
          .map((item) => shown(item, 60))
          .filter(Boolean)
          .slice(0, 4);
        if (items.length < 2) return person();
        return {
          ...base,
          type: 'list',
          title: shown(plan.title, 60) || base.caption,
          items,
        };
      }
      case 'quote': {
        const text = shown(plan.text, 180);
        if (!text) return person();
        const attribution = shown(plan.attribution, 50);
        return {
          ...base,
          type: 'quote',
          text,
          ...(attribution ? { attribution } : {}),
        };
      }
      case 'image': {
        const id = typeof plan.imageId === 'string' ? plan.imageId : '';
        if (!input.images.has(id)) return person();
        const headline = shown(plan.headline, 60);
        return {
          ...base,
          type: 'image',
          src: `ingredient:${id}`,
          alt: clean(plan.alt, 200) || input.images.get(id) || 'Picture',
          ...(headline ? { headline } : {}),
        };
      }
      case 'calendar': {
        const found = dayIn(narration) ?? clean(plan.day, 6).toUpperCase();
        // A Hindi video shows the day in Hindi.
        const day =
          input.language === 'hi' ? (HINDI_DAY[found] ?? found) : found;
        if (!day) return person();
        return {
          ...base,
          type: 'calendar',
          day,
          headline: shown(plan.headline, 40) || base.caption.slice(0, 40),
        };
      }
      case 'callToAction': {
        const detail = shown(plan.detail, 70);
        return {
          ...base,
          type: 'callToAction',
          headline: shown(plan.headline, 50) || base.caption.slice(0, 50),
          action: shown(plan.action, 28) || shortLine(narration, 3, 28),
          ...(detail ? { detail } : {}),
        };
      }
      default:
        return person();
    }
  });

  return {
    version: 1,
    title: clean(input.title, 120) || 'Untitled video',
    style: input.style,
    language: input.language,
    ...(input.colors && Object.keys(input.colors).length
      ? { colors: input.colors }
      : {}),
    scenes,
  };
}

export { NUMBER_WORDS };
