import type { ReplyLanguage } from '../engine/reply-language';
import {
  carryTranslations,
  PracticeDifficulty,
  SessionScript,
  SessionStep,
  storedSessionScript,
} from './session-script';

/**
 * Good Bots phase 5, the practice step: a short role-play inside a guided session. The model plays
 * the step's character for its turns, then gives feedback in a fixed shape and offers a retry with
 * a new snag. Pure code here: where the person is in the scene, what they typed, and how the model's
 * answers are read and shown. The model calls are `practice-model.service.ts`; the turn itself is
 * `SessionService.practiceTurn`, which the engine calls only after the crisis check cleared the
 * message. Never answered from documents.
 */

/** A person may try a scene this many times; then only Continue is offered. */
export const MAX_PRACTICE_ATTEMPTS = 3;
/** Each line kept for the scene is cut to this. */
const LINE_CHARS = 500;

export interface PracticeLine {
  who: 'person' | 'character';
  text: string;
}

/**
 * Where the person is in the practice step that is waiting. Kept with the session's progress; its
 * `lines` are the scene's own messages, kept only while the scene runs (the character and the
 * feedback read them) and cleared when it ends, stops or is stopped by a crisis.
 */
export interface PracticeState {
  stepId: string;
  /** `scene`: they are talking to the character. `feedback`: Try again or Continue is offered. */
  phase: 'scene' | 'feedback';
  /** 1 for the first scene, 2 for the first retry, … */
  attempt: number;
  /** The person's lines so far in this scene. */
  turn: number;
  lines: PracticeLine[];
}

export const startPractice = (
  step: SessionStep,
  attempt = 1,
): PracticeState => ({
  stepId: step.id,
  phase: 'scene',
  attempt,
  turn: 0,
  lines: [],
});

/** The practice the waiting step is in, or a fresh one. */
export const practiceFor = (
  stored: PracticeState | undefined,
  step: SessionStep,
): PracticeState => (stored?.stepId === step.id ? stored : startPractice(step));

/** The state without the practice: a practice that is over leaves nothing behind. */
export function withoutPractice<T extends { practice?: PracticeState }>(
  state: T,
): Omit<T, 'practice'> {
  const { practice: _practice, ...rest } = state;
  void _practice;
  return rest;
}

const HINT =
  /^\s*(hint|a hint|hint please|give me a hint|hint do|hint dijiye|hint dena|संकेत|इशारा)\s*[.!?]*\s*$/i;
const END_SCENE =
  /^\s*(end|end scene|end the scene|end it|finish|finish the scene|done|i'?m done|that'?s it|scene over|khatam|khatam karo|ख़त्म|खत्म|ख़त्म करो|खत्म करो|समाप्त)\s*[.!]*\s*$/i;
const TRY_AGAIN =
  /^\s*(try again|again|retry|once more|one more time|phir se|phir se karein|dobara|फिर से|फिर से करें|दोबारा)\s*[.!]*\s*$/i;

/** HINT during a scene: a one-line hint, and the scene goes on. */
export const asksForHint = (text: string | null | undefined): boolean =>
  HINT.test(text ?? '');

/** END during a scene: the end-scene check and the feedback now. Read before STOP's words. */
export const endsScene = (text: string | null | undefined): boolean =>
  END_SCENE.test(text ?? '');

/** Try again, typed or tapped, after the feedback. */
export const asksToTryAgain = (
  text: string | null | undefined,
  label: string,
): boolean => {
  const said = (text ?? '').trim();
  return said.toLowerCase() === label.toLowerCase() || TRY_AGAIN.test(said);
};

export const clipLine = (text: string | null | undefined, max = LINE_CHARS) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** A scene with one more line; never more lines than its turns allow. */
export function withLine(
  practice: PracticeState,
  line: PracticeLine,
): PracticeState {
  return {
    ...practice,
    lines: [...practice.lines, { ...line, text: clipLine(line.text) }].slice(
      -16,
    ),
  };
}

/** The snag a retry brings: the owner's next one, '' for one the model brings, null at first. */
export function snagFor(step: SessionStep, attempt: number): string | null {
  if (attempt < 2) return null;
  const snags = step.character?.snags ?? [];
  return snags.length ? snags[(attempt - 2) % snags.length] : '';
}

// ── what the prompts are given ─────────────────────────────────────────

const DIFFICULTY: Record<PracticeDifficulty, string> = {
  gentle:
    'Gentle: open and patient. Give way easily when they are clear and kind.',
  realistic:
    'Realistic: react as this person really would, with some pushback, and give way to a good approach.',
  hard: 'Hard: resistant and quick to push back. Give way only to a clear, calm and respectful approach. Never cruel.',
};

const LANGUAGE: Record<ReplyLanguage, string> = {
  en: 'English',
  hi: 'Hindi, in Devanagari script',
  'hi-latn': 'Hinglish: Hindi written in Latin letters',
};

export const difficultyWords = (difficulty: PracticeDifficulty | undefined) =>
  DIFFICULTY[difficulty ?? 'realistic'];

export const languageWords = (language: ReplyLanguage) =>
  LANGUAGE[language] ?? LANGUAGE.en;

/** The twist line a retry's character prompt gets; empty for the first scene. */
export function twistWords(step: SessionStep, attempt: number): string {
  const snag = snagFor(step, attempt);
  if (snag === null) return '';
  return snag
    ? `A new twist this time: ${snag}`
    : 'A new twist this time: bring in one new, realistic complication of your own, early on.';
}

/** The scene so far, as the prompts read it. */
export function sceneWords(name: string, lines: PracticeLine[]): string {
  return lines
    .map((l) => `${l.who === 'person' ? 'Person' : name}: ${l.text}`)
    .join('\n');
}

/** The character's line as shown: no name label, quotes or stage directions the model added. */
export function cleanCharacterLine(
  text: string | null | undefined,
  name: string,
): string {
  let line = String(text ?? '').trim();
  const first = name.split(/[,(]/)[0].trim();
  for (const label of [name, first]) {
    if (label && line.toLowerCase().startsWith(`${label.toLowerCase()}:`)) {
      line = line.slice(label.length + 1).trim();
    }
  }
  line = line
    .replace(/^["“'](.*)["”']$/s, '$1')
    .replace(/\*[^*]{1,80}\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clipLine(line, 600);
}

// ── the feedback ───────────────────────────────────────────────────────

/** Two things that worked, one to try, one of their lines rewritten. */
export interface PracticeFeedback {
  worked: [string, string];
  try: string;
  rewrite: { said: string; better: string };
}

/** The feedback prompt's JSON, or null when it doesn't have every part. */
export function parseFeedback(
  text: string | null | undefined,
): PracticeFeedback | null {
  try {
    const raw = String(text ?? '')
      .replace(/^```(?:json)?|```$/g, '')
      .trim();
    const value = JSON.parse(raw) as Record<string, unknown>;
    const worked = Array.isArray(value.worked)
      ? value.worked.map((w) => clipLine(String(w ?? ''), 300)).filter(Boolean)
      : [];
    const tryNext = clipLine(String(value.try ?? ''), 300);
    const rewrite = (value.rewrite ?? {}) as Record<string, unknown>;
    const said = clipLine(String(rewrite.said ?? ''), 300);
    const better = clipLine(String(rewrite.better ?? ''), 300);
    if (worked.length < 2 || !tryNext || !said || !better) return null;
    return {
      worked: [worked[0], worked[1]],
      try: tryNext,
      rewrite: { said, better },
    };
  } catch {
    return null;
  }
}

// ── the owner-text check ───────────────────────────────────────────────

/**
 * The script as it runs while the practice step is off (`practiceStepEnabled`: its own switch,
 * `GOOD_BOTS_PRACTICE_STEP_ENABLED`, or the output screen's is off): without its practice steps,
 * so the character never runs. A person who hasn't reached one goes straight past it (its
 * setup text isn't sent either); a person part-way through one has their step gone, and the
 * session ends kindly with its safety step, as when a script is edited under them.
 */
export function withoutPracticeSteps(script: SessionScript): SessionScript {
  if (!script.steps.some((s) => s.kind === 'practice')) return script;
  // FX15 N7: still in Hindi or Hinglish without its practice steps (the translation keeps its
  // entries for them; only the script's own steps are read).
  return carryTranslations(script, {
    ...script,
    steps: script.steps.filter((s) => s.kind !== 'practice'),
  });
}

/** How a character brief is read by the owner-text check: framed as the labelled role-play it is. */
function briefWords(step: SessionStep): string {
  const c = step.character!;
  return [
    `A practice character the good bot plays in a labelled role-play, so a person can rehearse a conversation. ${c.name}: ${c.brief}`,
    ...(c.snags ?? []).map((s) => `A twist for a retry: ${s}`),
  ].join('\n');
}

/** Every practice step's character in a stored script, as the owner-text check reads it. */
export function practiceBriefs(value: unknown): string[] {
  const script = storedSessionScript(value);
  return (script?.steps ?? [])
    .filter((s) => s.kind === 'practice' && s.character)
    .map(briefWords);
}

/** The character briefs in `after` that `before` didn't have: the ones the check hasn't read. */
export function newPracticeBriefs(before: unknown, after: unknown): string[] {
  const known = new Set(practiceBriefs(before));
  return practiceBriefs(after).filter((brief) => !known.has(brief));
}
