import type { AgentBuilderAssessment } from "@api";
import { BEHAVIOUR_STATES } from "@constants";

import { DEFAULT_EVENT_VALUES } from "./eventMapping";

/**
 * Roleplay Pilot phase 2: what the build's Assessment Designer and the plan's duration put on the
 * roleplay. One scored behaviour row per behaviour (the scenario takes at most 10), the timer
 * from the planned length, and the matched library events as event-map entries.
 */

/** The behaviour table's rows, in the shape the Competency picker writes (one behaviour each). */
export const assessmentBehaviourRows = (value: AgentBuilderAssessment | null | undefined) =>
  (value?.behaviours ?? [])
    .filter(b => b.id && b.name)
    .map((b, index) => ({
      id: `temp-assessment-${index}-${b.id}`,
      category: b.category,
      score: b.score,
      behaviors: [{ id: b.id, name: b.name }],
      instructions: [] as string[],
      stateInstructions: BEHAVIOUR_STATES.map(({ stateId }) => ({ stateId, instruction: "" })),
    }));

/** Above the planned length, so the last exchange is not cut off: 20%, at least 2 minutes. */
export const timerBufferMinutes = (minutes: number): number =>
  Math.max(2, Math.round(minutes * 0.2));

/** The timer's value (HH:MM:SS) for a planned length, within the form's 5 minutes to 2 hours. */
export const timerForDuration = (minutes: number | undefined): string | null => {
  if (typeof minutes !== "number" || !(minutes > 0)) return null;
  const total = Math.min(120, Math.max(5, Math.round(minutes + timerBufferMinutes(minutes))));
  const hours = Math.floor(total / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hours)}:${pad(total % 60)}:00`;
};

/** The event-map entries for library events, with the table's defaults for a new row. */
export const assessmentEventEntries = (events: AgentBuilderAssessment["events"] | undefined) =>
  (events ?? []).map(event => ({
    id: event.id,
    name: event.name,
    score: DEFAULT_EVENT_VALUES.SCORE,
    emoji: DEFAULT_EVENT_VALUES.EMOJI,
    message: DEFAULT_EVENT_VALUES.MESSAGE,
    feedbackStatus: DEFAULT_EVENT_VALUES.FEEDBACK_STATUS,
    branchingStatus: DEFAULT_EVENT_VALUES.BRANCHING_STATUS,
    branchInstruction: DEFAULT_EVENT_VALUES.BRANCH_INSTRUCTION,
    checklistVisibilityStatus: DEFAULT_EVENT_VALUES.CHECKLIST_VISIBILITY_STATUS,
    detectionConfig: {},
  }));

/** Adds entries to a version's mapped events, keeping the ones already there (by event id). */
export const mergeMappedEvents = <T extends { id?: string; eventId?: string }>(
  current: T[] | undefined,
  added: T[],
): T[] => {
  const have = new Set((current ?? []).map(e => e.eventId ?? e.id));
  return [...(current ?? []), ...added.filter(e => !have.has(e.eventId ?? e.id))];
};

/** The feed's line for the assessment row. */
export const assessmentSummary = (
  value: AgentBuilderAssessment,
  { withEvents = true }: { withEvents?: boolean } = {},
): string => {
  const doing = value.behaviours.filter(b => b.category === "SHOULD_DO").length;
  const avoiding = value.behaviours.length - doing;
  const created = value.behaviours.filter(b => b.created).length;
  const events = value.events.length;
  return (
    `Scoring: ${doing} should-do and ${avoiding} should-not-do behaviours` +
    (created ? ` (${created} new to the library)` : "") +
    (withEvents ? `, ${events} event${events === 1 ? "" : "s"}` : "")
  );
};

/** The label when the rubric came from the competencies: only the events were picked. */
export const assessmentEventsSummary = (value: AgentBuilderAssessment): string => {
  const events = value.events.length;
  return `Scoring: the competencies' behaviours, ${events} event${events === 1 ? "" : "s"}`;
};
