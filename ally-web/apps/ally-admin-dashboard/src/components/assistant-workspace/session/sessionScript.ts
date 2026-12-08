/**
 * SS1 S11: a guided session's script as the step editor holds it. The server checks it
 * (`POST :id/session/check`, the same checks as saving), so nothing here decides what is allowed;
 * these only build, change and read a draft.
 */

export const STEP_KINDS = ["say", "ask", "rating", "plan", "safety"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export const PLAN_FIELDS = ["what", "when", "where"] as const;
export type PlanField = (typeof PLAN_FIELDS)[number];

export interface SessionStep {
  id: string;
  kind: StepKind;
  text: string;
  choices?: string[];
  fields?: PlanField[];
  measure?: "before" | "after";
  important?: boolean;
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
}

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

/** A new step, added before the safety step (which always ends the session). */
export const addStep = (script: SessionScript, kind: StepKind): SessionScript => {
  const step: SessionStep = {
    id: freshId(kind, script.steps),
    kind,
    text: "",
    ...(kind === "plan" ? { fields: ["what", "when"] as PlanField[] } : {}),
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

/** The script as saved: no sign-off (the server keeps or clears it), empty extras left out. */
export const forSaving = (script: SessionScript): SessionScript => {
  const { signedOff: _signedOff, ...rest } = script;
  void _signedOff;
  return {
    ...rest,
    steps: script.steps.map(step =>
      step.kind === "ask" && step.choices
        ? { ...step, choices: step.choices.map(c => c.trim()).filter(Boolean) }
        : step,
    ),
  };
};

/** Whether the draft differs from what is saved (the sign-off aside). */
export const changedFrom = (draft: SessionScript, saved: SessionScript | null): boolean =>
  !saved || JSON.stringify(forSaving(draft)) !== JSON.stringify(forSaving(saved));
