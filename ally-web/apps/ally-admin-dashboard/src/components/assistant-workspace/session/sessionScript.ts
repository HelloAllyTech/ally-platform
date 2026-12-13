/**
 * SS1 S11: a guided session's script as the step editor holds it. The server checks it
 * (`POST :id/session/check`, the same checks as saving), so nothing here decides what is allowed;
 * these only build, change and read a draft.
 */

export const STEP_KINDS = ["say", "ask", "rating", "plan", "practice", "safety"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export const PLAN_FIELDS = ["what", "when", "where"] as const;
export type PlanField = (typeof PLAN_FIELDS)[number];

/** Good Bots phase 5: how hard a practice step's character makes it (`session-script.ts`). */
export const PRACTICE_DIFFICULTIES = ["gentle", "realistic", "hard"] as const;
export type PracticeDifficulty = (typeof PRACTICE_DIFFICULTIES)[number];

/**
 * The server's limits for a practice step (`SESSION_LIMITS` in ally-be `session-script.ts`). Shown
 * as hints and used to build the choices; the server's checks still decide what can be saved.
 */
export const PRACTICE_LIMITS = {
  minTurns: 3,
  maxTurns: 8,
  nameChars: 40,
  briefChars: 600,
  snags: 5,
  snagChars: 200,
} as const;

/** A new practice step's turns: short enough to finish, long enough to try something twice. */
export const PRACTICE_TURNS = 4;

/** Good Bots phase 5: the other person a practice step's model plays. */
export interface PracticeCharacter {
  name: string;
  brief: string;
  /** A new twist for each retry, in turn. Unset: the model brings one of its own. */
  snags?: string[];
}

export interface SessionStep {
  id: string;
  kind: StepKind;
  text: string;
  choices?: string[];
  fields?: PlanField[];
  measure?: "before" | "after";
  important?: boolean;
  /** `practice` only (Good Bots phase 5): who the model plays, how hard, for how many turns. */
  character?: PracticeCharacter;
  difficulty?: PracticeDifficulty;
  turns?: number;
}

export interface SessionScript {
  version: 1;
  key: string;
  title: string;
  language: string;
  steps: SessionStep[];
  takeaway?: string;
  checkIn?: unknown;
  signedOff?: { by: string; at: string } | null;
  /** RX1 D1: the script in Hindi and Hinglish, kept as the server stored it. */
  translations?: Partial<Record<"hi" | "hi-Latn", { review?: string }>>;
}

/**
 * RX1 D1: whether the stored Hindi and Hinglish versions wait for a reader's check, or none is
 * stored.
 */
export const translationReview = (
  script: SessionScript | null,
): "needs_reader" | "reviewed" | null => {
  const versions = Object.values(script?.translations ?? {}).filter(Boolean);
  if (!versions.length) return null;
  return versions.every(v => v?.review === "reviewed") ? "reviewed" : "needs_reader";
};

export interface SessionProblem {
  path: string;
  message: string;
}

/** A first draft: a welcome, one question and where to get help. */
export const blankScript = (): SessionScript => ({
  version: 1,
  key: "session",
  title: "",
  language: "en",
  steps: [
    { id: "welcome", kind: "say", text: "" },
    { id: "question", kind: "ask", text: "" },
    { id: "help", kind: "safety", text: "" },
  ],
});

export const asScript = (value: unknown): SessionScript | null =>
  value && typeof value === "object" && Array.isArray((value as SessionScript).steps)
    ? (value as SessionScript)
    : null;

/** An id no other step has: the kind, then a number if needed. */
export const freshId = (kind: StepKind, steps: SessionStep[]): string => {
  const taken = new Set(steps.map(s => s.id));
  if (!taken.has(kind)) return kind;
  let n = 2;
  while (taken.has(`${kind}_${n}`)) n += 1;
  return `${kind}_${n}`;
};

/**
 * The kinds a step can be given here. A practice step only while the server says practice steps are
 * available (`practiceSteps` on the config snapshot); a step that already is one keeps its kind in
 * the list, so it still reads correctly while they are off.
 */
export const kindsFor = (practice: boolean, current?: StepKind): StepKind[] =>
  STEP_KINDS.filter(kind => kind !== "practice" || practice || current === "practice");

/** What a new practice step starts with: an empty character, realistic, four turns. */
const practiceStart = (): Pick<SessionStep, "character" | "difficulty" | "turns"> => ({
  character: { name: "", brief: "" },
  difficulty: "realistic",
  turns: PRACTICE_TURNS,
});

/** A new step, added before the safety step (which always ends the session). */
export const addStep = (script: SessionScript, kind: StepKind): SessionScript => {
  const step: SessionStep = {
    id: freshId(kind, script.steps),
    kind,
    text: "",
    ...(kind === "plan" ? { fields: ["what", "when"] as PlanField[] } : {}),
    ...(kind === "practice" ? practiceStart() : {}),
  };
  const safety = script.steps.findIndex(s => s.kind === "safety");
  const at = safety >= 0 ? safety : script.steps.length;
  return { ...script, steps: [...script.steps.slice(0, at), step, ...script.steps.slice(at)] };
};

export const changeStep = (
  script: SessionScript,
  index: number,
  change: Partial<SessionStep>,
): SessionScript => ({
  ...script,
  steps: script.steps.map((step, i) => {
    if (i !== index) return step;
    const next: SessionStep = { ...step, ...change };
    // Only the keys a kind uses, so a changed kind leaves nothing behind.
    if (next.kind !== "ask") delete next.choices;
    if (next.kind !== "plan") delete next.fields;
    else if (!next.fields?.length) next.fields = ["what", "when"];
    if (next.kind !== "rating") delete next.measure;
    if (next.kind !== "practice") {
      delete next.character;
      delete next.difficulty;
      delete next.turns;
    } else {
      const start = practiceStart();
      next.character = next.character ?? start.character;
      next.difficulty = next.difficulty ?? start.difficulty;
      next.turns = next.turns ?? start.turns;
    }
    return next;
  }),
});

export const moveStep = (script: SessionScript, index: number, by: -1 | 1): SessionScript => {
  const to = index + by;
  if (to < 0 || to >= script.steps.length) return script;
  const steps = [...script.steps];
  [steps[index], steps[to]] = [steps[to], steps[index]];
  return { ...script, steps };
};

export const removeStep = (script: SessionScript, index: number): SessionScript => ({
  ...script,
  steps: script.steps.filter((_, i) => i !== index),
});

/** A problem's place in words: "Step 3" for `steps[2].text`, else the whole session. */
export const problemPlace = (path: string): number | null => {
  const match = /^steps\[(\d+)\]/.exec(path);
  return match ? Number(match[1]) : null;
};

/** A practice character as saved: blank twists dropped, and no twists at all when none are left. */
const characterForSaving = (character: PracticeCharacter): PracticeCharacter => {
  const { snags, ...rest } = character;
  const kept = (snags ?? []).map(s => s.trim()).filter(Boolean);
  return kept.length ? { ...rest, snags: kept } : rest;
};

/** The script as saved: no sign-off (the server keeps or clears it), empty extras left out. */
export const forSaving = (script: SessionScript): SessionScript => {
  const { signedOff: _signedOff, ...rest } = script;
  void _signedOff;
  return {
    ...rest,
    steps: script.steps.map(step => {
      if (step.kind === "ask" && step.choices) {
        return { ...step, choices: step.choices.map(c => c.trim()).filter(Boolean) };
      }
      if (step.kind === "practice" && step.character) {
        return { ...step, character: characterForSaving(step.character) };
      }
      return step;
    }),
  };
};

/** Whether the script has a practice step: they wait for the server's switch to run. */
export const hasPractice = (script: SessionScript | null): boolean =>
  Boolean(script?.steps.some(step => step.kind === "practice"));

/** Whether the draft differs from what is saved (the sign-off aside). */
export const changedFrom = (draft: SessionScript, saved: SessionScript | null): boolean =>
  !saved || JSON.stringify(forSaving(draft)) !== JSON.stringify(forSaving(saved));
