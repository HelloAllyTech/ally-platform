import { createHash } from 'node:crypto';
import { oneSpaced, splitSentences, wordCount } from './script';

/** A claim is known by its words: reworded, it is a new claim and must be answered again. */
export const claimHash = (text: string): string =>
  createHash('sha256').update(oneSpaced(text).toLowerCase()).digest('hex');
import type { Scene, Storyboard } from './types';

/**
 * The plain rules behind a video's checks. Pure functions: no database, no AI. Sample mode
 * uses all of them; live mode uses the first half and asks Claude for claims and safety.
 */

/** One thing a video says or shows, and the scene it is in. */
export interface VideoLine {
  sceneId: string;
  where: 'spoken' | 'shown';
  text: string;
}

/** Every word a viewer hears or reads, scene by scene. */
export function videoLines(storyboard: Storyboard): VideoLine[] {
  const out: VideoLine[] = [];
  for (const scene of storyboard.scenes) {
    const spoken = oneSpaced(scene.narration ?? '');
    if (spoken) out.push({ sceneId: scene.id, where: 'spoken', text: spoken });
    for (const text of shownText(scene)) {
      out.push({ sceneId: scene.id, where: 'shown', text });
    }
  }
  return out;
}

function shownText(scene: Scene): string[] {
  const parts: (string | undefined)[] = [scene.caption];
  switch (scene.type) {
    case 'bigNumber':
      parts.push(`${scene.value} ${scene.unit ?? ''}`);
      break;
    case 'list':
      parts.push(scene.title, ...scene.items);
      break;
    case 'quote':
      parts.push(scene.text, scene.attribution);
      break;
    case 'image':
      parts.push(scene.headline);
      break;
    case 'calendar':
      parts.push(scene.headline);
      break;
    case 'callToAction':
      parts.push(scene.headline, scene.action, scene.detail);
      break;
    default:
      break;
  }
  return parts.map((p) => oneSpaced(p ?? '')).filter(Boolean);
}

/** A caption needs this long on screen: a settle, time for each word, and the scene change. */
export const captionMs = (caption: string): number =>
  Math.ceil((1.2 + wordCount(caption) * 0.3 + 0.9) * 1000);

/** Scenes whose caption is on screen for less time than it takes to read. */
export function hurriedScenes(storyboard: Storyboard): number[] {
  return storyboard.scenes.flatMap((scene, i) =>
    scene.caption.trim() && scene.durationMs < captionMs(scene.caption)
      ? [i + 1]
      : [],
  );
}

// ------------------------------------------------------------ sample rules

const NUMBER_WORD =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|thousand|lakh|crore|million|half|double|twice)\b/i;
const STRONG_WORD =
  /\b(only|best|most|first|biggest|largest|fastest|proven|guarantee[ds]?|always|never|every (child|one|family|patient|student)|all (children|families|patients|students))\b/i;
const QUOTED = /["“][^"”]{8,}["”]/;

/**
 * Sample mode's guess at what counts as a claim: a sentence with a number, a strong
 * comparison or a quote. Deliberately cautious: it would rather ask about a harmless
 * sentence than miss a claim. Live mode asks Claude instead.
 */
export function sampleClaims(lines: VideoLine[]): string[] {
  const found = new Map<string, string>();
  for (const line of lines) {
    if (line.where !== 'spoken') continue;
    for (const sentence of splitSentences(line.text)) {
      if (
        /\d/.test(sentence) ||
        NUMBER_WORD.test(sentence) ||
        STRONG_WORD.test(sentence) ||
        QUOTED.test(sentence)
      ) {
        found.set(sentence.toLowerCase(), sentence);
      }
    }
  }
  // Words on screen that the voice never says (a number typed into a scene, say).
  const spoken = lines
    .filter((l) => l.where === 'spoken')
    .map((l) => l.text.toLowerCase())
    .join(' ');
  for (const line of lines) {
    if (line.where !== 'shown' || !/\d/.test(line.text)) continue;
    const digits = line.text.match(/\d[\d,.]*/g) ?? [];
    if (
      digits.some((d) => !spoken.includes(d)) &&
      !looksSpelledOut(line.text, spoken)
    ) {
      found.set(line.text.toLowerCase(), line.text);
    }
  }
  return [...found.values()];
}

const SPELLED: Record<string, string> = {
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '10': 'ten',
  '11': 'eleven',
  '12': 'twelve',
};
const looksSpelledOut = (shown: string, spoken: string): boolean =>
  (shown.match(/\d+/g) ?? []).every(
    (d) => SPELLED[d] && new RegExp(`\\b${SPELLED[d]}\\b`).test(spoken),
  );

/**
 * True when every number in the claim appears in the fact next to the same word ("120
 * children" backs "120 children joined"; "aged 6 to 10" does not back "at 10 in the
 * morning"). A rough stand-in for "supports", and cautious: when unsure it says no, and a
 * person is asked to confirm instead.
 */
export function numbersBackedBy(claim: string, fact: string): boolean {
  const tokens = (text: string) =>
    text
      .toLowerCase()
      .replace(/(?<=\d),(?=\d)/g, '')
      .split(/[^\p{L}\p{N}.%]+/u)
      .map((t) => t.replace(/^\.+|\.+$/g, ''))
      .filter(Boolean);
  const isNumber = (t: string) => /^\d[\d.]*%?$/.test(t);
  const claimTokens = tokens(claim);
  const factTokens = tokens(fact);
  const numbers = claimTokens
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => isNumber(t));
  if (!numbers.length) return false;
  return numbers.every(({ t, i }) => {
    const next = claimTokens[i + 1];
    const previous = claimTokens[i - 1];
    return factTokens.some(
      (f, k) =>
        f === t &&
        (next !== undefined
          ? factTokens[k + 1] === next
          : previous === undefined || factTokens[k - 1] === previous),
    );
  });
}

export type StrictTopic = 'health' | 'mental_health' | 'children';

const TOPIC_WORDS: Record<StrictTopic, RegExp> = {
  health:
    /\b(health|doctor|nurse|clinic|hospital|medicine|medical|vaccine|disease|illness|treatment|patient|nutrition|cancer|diabetes|tb|hiv)\b/i,
  mental_health:
    /\b(mental health|counsel(l)?ing|counsel(l)?or|therapy|therapist|depress(ion|ed)|anxiety|suicid\w*|self[- ]harm|trauma|helpline|stress)\b/i,
  children:
    /\b(child|children|kids?|students?|school|girls?|boys?|teen(ager)?s?|toddlers?|bab(y|ies)|orphans?)\b/i,
};

export function topicsOf(lines: VideoLine[]): StrictTopic[] {
  const text = lines.map((l) => l.text).join(' ');
  return (Object.keys(TOPIC_WORDS) as StrictTopic[]).filter((t) =>
    TOPIC_WORDS[t].test(text),
  );
}

/**
 * Words that must not go out in a video about a strict topic without a person changing
 * them. The list is a starting point written by engineers: a clinical lead must review it
 * before release (see docs/storypot/CONTEXT.md).
 */
const STRICT_PROBLEMS: {
  topics: StrictTopic[];
  test: RegExp;
  problem: string;
}[] = [
  {
    topics: ['health', 'mental_health'],
    test: /\b(cures?|cured|heals? (you|all)|miracle|guarantee[ds]?|100 ?%|no side effects?|risk[- ]free)\b/i,
    problem:
      'It promises a health result. A video must not promise a cure or a sure result.',
  },
  {
    topics: ['health', 'mental_health'],
    test: /\b(stop taking|don'?t take|instead of (your )?(medicine|medication|doctor|treatment)|no need (for|to see) (a )?(doctor|medicine|medication))\b/i,
    problem: 'It reads as advice to stop or avoid treatment.',
  },
  {
    topics: ['health', 'mental_health'],
    test: /\b(diagnos(e|es|ed|is)|you (have|are suffering from)|symptoms? of)\b/i,
    problem:
      'It reads as a diagnosis. A video must not tell viewers what they have.',
  },
  {
    topics: ['mental_health'],
    test: /\b(suicid\w*|kill (yourself|themselves|myself)|self[- ]harm|end (your|their|my) life)\b/i,
    problem:
      'It mentions suicide or self-harm. This needs careful wording and a helpline, checked by a person trained for it.',
  },
  {
    topics: ['mental_health'],
    test: /\b(crazy|insane|mad|psycho|mental(ly)? (ill|case)|weak[- ]minded)\b/i,
    problem: 'It uses a word that shames people with mental health conditions.',
  },
  {
    topics: ['children'],
    test: /\b(poor (child|children|kids)|slum (child|children|kids)|beggar|abused|orphaned|hiv[- ]positive (child|children))\b/i,
    problem:
      'It describes children in a way that could shame or identify them.',
  },
  {
    topics: ['children'],
    test: /\b(aged? \d{1,2}|\d{1,2}[- ]year[- ]old)\b.*\b(named?|called)\b|\b(named?|called)\b.*\b(aged? \d{1,2}|\d{1,2}[- ]year[- ]old)\b/i,
    problem: 'It seems to name a child and give their age.',
  },
];

/** Sample mode's safety check for strict topics. Each finding blocks approval. */
export function strictProblems(
  lines: VideoLine[],
  strict: StrictTopic[],
): { sceneId: string; problem: string }[] {
  const about = topicsOf(lines).filter((t) => strict.includes(t));
  if (!about.length) return [];
  const out: { sceneId: string; problem: string }[] = [];
  for (const line of lines) {
    for (const rule of STRICT_PROBLEMS) {
      if (
        rule.topics.some((t) => about.includes(t)) &&
        rule.test.test(line.text)
      ) {
        if (
          !out.some(
            (o) => o.sceneId === line.sceneId && o.problem === rule.problem,
          )
        ) {
          out.push({ sceneId: line.sceneId, problem: rule.problem });
        }
      }
    }
  }
  return out;
}

/** Scenes that contain one of the phrases no script may contain. Whole words, any case. */
export function blockedPhraseHits(
  lines: VideoLine[],
  phrases: string[],
): { sceneId: string; phrase: string }[] {
  const out: { sceneId: string; phrase: string }[] = [];
  for (const raw of phrases) {
    const phrase = oneSpaced(raw).toLowerCase();
    if (phrase.length < 2) continue;
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const test = new RegExp(
      `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
      'iu',
    );
    for (const line of lines) {
      if (
        test.test(line.text) &&
        !out.some((o) => o.sceneId === line.sceneId && o.phrase === phrase)
      ) {
        out.push({ sceneId: line.sceneId, phrase });
      }
    }
  }
  return out;
}

/**
 * The phrase inside a "never say" rule, when the rule is written as one: `Never say "poor
 * children"` gives `poor children`. A rule in other words has no phrase code can look for;
 * live mode's check reads those.
 */
export function phraseOfRule(rule: string): string | null {
  const quoted = /["“']([^"”']{2,60})["”']/.exec(rule);
  if (quoted) return quoted[1];
  const said =
    /^\s*(?:never|don'?t|do not)\s+(?:say|use|write)\s+(?:the (?:word|phrase)\s+)?(.{2,40})$/i.exec(
      oneSpaced(rule).replace(/[.!]+$/, ''),
    );
  return said ? said[1] : null;
}
