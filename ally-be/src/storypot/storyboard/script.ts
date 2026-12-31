import {
  MAX_VIDEO_MS,
  MIN_SCENE_MS,
  MIN_VIDEO_MS,
  type Language,
} from './types';

/**
 * Working with an organisation's own script. Their words are never changed here: a script is
 * only cut into sentences, and `sameWords` proves that the scenes still say exactly what they
 * wrote (rule 2).
 */

const MAX_NARRATION_CHARS = 600;
export const MAX_SCENES = 12;

/** One run of spaces, tabs and line breaks becomes one space. Nothing else changes. */
export const oneSpaced = (text: string): string =>
  text.replace(/\s+/g, ' ').trim();

/** True when two texts are the same words in the same order, ignoring only spacing. */
export const sameWords = (a: string, b: string): boolean =>
  oneSpaced(a) === oneSpaced(b);

/**
 * The script cut into sentences, each exactly as written. A sentence ends at . ! ? or the Hindi
 * danda, plus any closing quote or bracket, when a space or the end follows. A sentence too
 * long for one scene is cut again at a comma or, failing that, between words.
 */
export function splitSentences(script: string): string[] {
  const text = oneSpaced(script);
  if (!text) return [];
  const parts = text.match(
    /[^.!?\u0964]+(?:[.!?\u0964]+["'\u201D\u2019)\]]*|$)(?=\s|$)|[^\s]+/g,
  ) ?? [text];
  const sentences: string[] = [];
  let carry = '';
  for (const part of parts) {
    // A piece with no letter or digit (a stray mark) stays with the sentence before it.
    const piece = (carry ? `${carry} ` : '') + part.trim();
    carry = '';
    if (!/[\p{L}\p{N}]/u.test(piece) && sentences.length) {
      sentences[sentences.length - 1] += ` ${piece}`;
      continue;
    }
    // "Dr." or "e.g." is not the end of a sentence: join it to what follows.
    if (/(?:^|\s)(?:Dr|Mr|Mrs|Ms|St|No|vs|e\.g|i\.e)\.$/.test(piece)) {
      carry = piece;
      continue;
    }
    sentences.push(piece);
  }
  if (carry) sentences.push(carry);
  return sentences.flatMap(cutLong);
}

function cutLong(sentence: string): string[] {
  if (sentence.length <= MAX_NARRATION_CHARS) return [sentence];
  const out: string[] = [];
  let rest = sentence;
  while (rest.length > MAX_NARRATION_CHARS) {
    const window = rest.slice(0, MAX_NARRATION_CHARS);
    let at = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '));
    at = at > MAX_NARRATION_CHARS / 3 ? at + 1 : window.lastIndexOf(' ');
    if (at <= 0) at = MAX_NARRATION_CHARS;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export const wordCount = (text: string): number =>
  oneSpaced(text).split(' ').filter(Boolean).length;

/**
 * About how long a voice takes to say this, before the real voice track exists. Once the voice
 * is made (stage 4) the scene's length follows the voice instead.
 */
export function speakingMs(text: string, language: Language): number {
  const wordsPerSecond = language === 'hi' ? 2.3 : 2.6;
  const ms = (wordCount(text) / wordsPerSecond) * 1000 + 500;
  return Math.max(MIN_SCENE_MS, Math.round(ms / 100) * 100);
}

/**
 * Which sentences share a scene when nobody has said: one sentence a scene, a very short one
 * joined to its neighbour, and never more scenes than a storyboard may have.
 */
export function groupSentences(sentences: string[]): number[][] {
  const groups: number[][] = [];
  sentences.forEach((sentence, i) => {
    const last = groups[groups.length - 1];
    const lastText = last ? last.map((k) => sentences[k]).join(' ') : '';
    const short = last && wordCount(lastText) < 4;
    if (
      last &&
      short &&
      lastText.length + sentence.length < MAX_NARRATION_CHARS
    )
      last.push(i);
    else groups.push([i]);
  });
  const length = (group: number[]) =>
    group.reduce((n, k) => n + sentences[k].length + 1, 0);
  while (groups.length > MAX_SCENES) {
    // Join the two neighbours that make the shortest scene together.
    let best = -1;
    let bestLength = Infinity;
    for (let i = 0; i < groups.length - 1; i++) {
      const joined = length(groups[i]) + length(groups[i + 1]);
      if (joined < bestLength && joined <= MAX_NARRATION_CHARS) {
        best = i;
        bestLength = joined;
      }
    }
    if (best < 0) break;
    groups.splice(best, 2, [...groups[best], ...groups[best + 1]]);
  }
  return groups;
}

export interface LengthProblem {
  problem: 'too_long' | 'too_short';
  seconds: number;
  detail: string;
}

/** Whether the whole video is 15 to 40 seconds. A draft may be outside; a final video may not. */
export function lengthProblem(totalMs: number): LengthProblem | null {
  const seconds = Math.round(totalMs / 100) / 10;
  if (totalMs > MAX_VIDEO_MS)
    return {
      problem: 'too_long',
      seconds,
      detail: `This video is about ${Math.round(seconds)} seconds. A Storypot video is 15 to 40 seconds, so some words need to go.`,
    };
  if (totalMs < MIN_VIDEO_MS)
    return {
      problem: 'too_short',
      seconds,
      detail: `This video is about ${Math.round(seconds)} seconds. A Storypot video is 15 to 40 seconds, so it needs a little more.`,
    };
  return null;
}
