import type {
  AgentBuilderField,
  AgentBuilderReview,
  AgentBuilderReviewField,
  AgentBuilderReviewProblem,
  AgentBuilderReviewedRoleplay,
} from "@api";
import { FORM_FIELD_IDS } from "@constants";

/**
 * Roleplay Pilot phase 3: what the build's Consistency and Safety reviewers read, and what the
 * wizard does with their answer. Trigger warnings and guardrails are fixed in code; the text
 * fields a reviewer names are written again once; a safety problem still blocking after that
 * disables Publish until the trainer fixes it and checks again.
 */

/**
 * Fields the wizard writes again when a reviewer names them. Knowledge sources are included:
 * the memory sorting reads them after the review, so a rewrite reaches the memories. States are
 * left to the trainer: knowledge-source locks and scoring events point at them.
 */
export const REVIEW_REWRITE_FIELDS: ReadonlySet<AgentBuilderReviewField> = new Set([
  "title",
  "challenge_description",
  "role_instruction",
  "backstory",
  "opening_statements",
  "reminders",
  "knowledge_sources",
]);

/** Fixed in code from the review's answer, so they never reach a writer. */
const CODE_FIXED_FIELDS: ReadonlySet<AgentBuilderReviewField> = new Set([
  "trigger_warnings",
  "guardrails",
]);

export const REVIEW_FIELD_LABELS: Record<AgentBuilderReviewField, string> = {
  title: "Title",
  challenge_description: "Challenge description",
  persona: "Persona",
  role_instruction: "Role instruction",
  backstory: "Character backstory",
  opening_statements: "Opening dialogues",
  reminders: "Reminders",
  states: "States",
  knowledge_sources: "Knowledge sources",
  scoring: "Scoring",
  trigger_warnings: "Trigger warnings",
  guardrails: "Guardrails",
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** The form keeps trigger warnings as {id, name} (the picker's shape); older hand-offs as ids. */
const triggerWarningIdsOf = (values: Record<string, any>): string[] =>
  (Array.isArray(values[FORM_FIELD_IDS.TRIGGER_WARNING_IDS])
    ? values[FORM_FIELD_IDS.TRIGGER_WARNING_IDS]
    : []
  )
    .map((w: unknown) => (typeof w === "string" ? w : (w as { id?: string })?.id))
    .filter((id: unknown): id is string => typeof id === "string" && id.length > 0);

/** The roleplay as the form holds it now (the primary language), for the reviewers. */
export const reviewedRoleplay = (values: Record<string, any>): AgentBuilderReviewedRoleplay => ({
  title: str(values[FORM_FIELD_IDS.TITLE]),
  challengeDescription: str(values[FORM_FIELD_IDS.DESCRIPTION]),
  persona: {
    name: str(values.name),
    age: values.age,
    gender: str(values.gender),
    profession: str(values.profession),
    currentLocation: str(values.currentLocation),
  },
  roleInstruction: str(values[FORM_FIELD_IDS.PROMPT]),
  backstory: str(values[FORM_FIELD_IDS.CHARACTER_PROFILE_TEXT]),
  openingStatements: str(values[FORM_FIELD_IDS.OPENING_STATEMENTS]),
  reminders: str(values[FORM_FIELD_IDS.REMINDERS]),
  // With their ranges: the starting state is the one whose range holds 0, not a flag.
  states: (Array.isArray(values.states) ? values.states : []).map((s: any) => ({
    name: str(s?.name),
    guidelines: str(s?.guidelines),
    scoreLower: typeof s?.scoreLower === "number" ? s.scoreLower : null,
    scoreUpper: typeof s?.scoreUpper === "number" ? s.scoreUpper : null,
  })),
  knowledgeSources: (Array.isArray(values[FORM_FIELD_IDS.KNOWLEDGE_SOURCE])
    ? values[FORM_FIELD_IDS.KNOWLEDGE_SOURCE]
    : []
  ).map((k: any) => ({ title: str(k?.title), content: str(k?.content) })),
  // Every behaviour of a row, not its first: the reviewers flagged a rubric as missing what a
  // row's later behaviours held.
  scoring: (Array.isArray(values[FORM_FIELD_IDS.BEHAVIOR_INSTRUCTIONS])
    ? values[FORM_FIELD_IDS.BEHAVIOR_INSTRUCTIONS]
    : []
  ).flatMap((row: any) =>
    (Array.isArray(row?.behaviors) ? row.behaviors : [])
      .map((behaviour: any) => str(behaviour?.name))
      .filter(Boolean)
      .map((name: string) => ({
        name,
        category: str(row?.category),
        score: Number(row?.score),
      })),
  ),
  triggerWarningIds: triggerWarningIdsOf(values),
  guardrailsOn: values[FORM_FIELD_IDS.OPT_GUARDRAILS] !== false,
});

/**
 * The fixes code makes from a review: every trigger warning the roleplay needs, and the
 * guardrails on. Returns what changed (form keys and values), empty when nothing did.
 */
export const reviewCodeFixes = (
  review: AgentBuilderReview,
  values: Record<string, any>,
): { key: string; value: unknown; label: string }[] => {
  const fixes: { key: string; value: unknown; label: string }[] = [];
  const current = Array.isArray(values[FORM_FIELD_IDS.TRIGGER_WARNING_IDS])
    ? (values[FORM_FIELD_IDS.TRIGGER_WARNING_IDS] as unknown[])
    : [];
  const have = new Set(triggerWarningIdsOf(values));
  const added = review.triggerWarnings.filter(w => !have.has(w.id));
  if (added.length) {
    // In the picker's shape ({id, name}): the save reads each one's id.
    fixes.push({
      key: FORM_FIELD_IDS.TRIGGER_WARNING_IDS,
      value: [...current, ...added.map(w => ({ id: w.id, name: w.name }))],
      label: `${added.length} trigger warning${added.length === 1 ? "" : "s"} added`,
    });
  }
  if (
    review.problems.some(p => p.field === "guardrails") &&
    values[FORM_FIELD_IDS.OPT_GUARDRAILS] === false
  ) {
    fixes.push({ key: FORM_FIELD_IDS.OPT_GUARDRAILS, value: true, label: "guardrails turned on" });
  }
  return fixes;
};

/** The review without the problems code has just fixed. */
export const withoutCodeFixed = (review: AgentBuilderReview): AgentBuilderReview => ({
  ...review,
  problems: review.problems.filter(p => !CODE_FIXED_FIELDS.has(p.field)),
});

/** The fields to write again, each with its reviewers' notes; only fields this build wrote. */
export const reviewRewrites = (
  problems: AgentBuilderReviewProblem[],
  written: ReadonlySet<AgentBuilderField>,
): Map<AgentBuilderField, string[]> => {
  const rewrites = new Map<AgentBuilderField, string[]>();
  for (const p of problems) {
    const field = p.field as AgentBuilderField;
    if (!REVIEW_REWRITE_FIELDS.has(p.field) || !written.has(field)) continue;
    const note = `${p.problem}${p.fix ? ` (fix: ${p.fix})` : ""}`;
    rewrites.set(field, [...(rewrites.get(field) ?? []), note]);
  }
  return rewrites;
};

export const blockingProblems = (review: AgentBuilderReview | null | undefined) =>
  (review?.problems ?? []).filter(p => p.severity === "blocking");

/** A problem as one line of the wizard's boxes. */
export const reviewProblemLine = (p: AgentBuilderReviewProblem) =>
  `${p.reviewer === "safety" ? "Safety" : "Consistency"} — ${REVIEW_FIELD_LABELS[p.field] ?? p.field}: ${p.problem}`;

/** The feed's line for the review row. */
export const reviewSummary = (
  review: AgentBuilderReview,
  fixed: { rewritten: number; inCode: string[] },
  options: { again?: boolean } = {},
): string => {
  const left = review.problems.length;
  const blocking = blockingProblems(review).length;
  const parts = [
    fixed.rewritten ? `${fixed.rewritten} field${fixed.rewritten === 1 ? "" : "s"} rewritten` : "",
    ...fixed.inCode,
    left
      ? `${left} problem${left === 1 ? "" : "s"} left${blocking ? ` (${blocking} blocking publish)` : ""}`
      : "no problems left",
  ].filter(Boolean);
  return `Consistency and safety review${options.again ? ", checked again" : ""}: ${parts.join(", ")}`;
};
