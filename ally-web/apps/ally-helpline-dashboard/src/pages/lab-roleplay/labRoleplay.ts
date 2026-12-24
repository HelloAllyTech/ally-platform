import type { LabCallRoleplay } from "@ally-ui-mono/ui-shared/lib/roleplay-lab-call";
import type { LabRoleplayBrief } from "@api";

/**
 * The words on the helpline's Lab roleplay pages that the shared call screens don't carry.
 * English only, as the roleplays are, so they are not in the locale files.
 */
export const LAB_ROLEPLAY_TEXT = {
  badge: "Lab roleplay",
  updating: "Being updated",
  updatingLong: "This roleplay is being updated. Try again later.",
  loadFailed: "This roleplay couldn't be loaded.",
  back: "Back to Learn",
  resultsTitle: "How it went",
  preparing: "Working out your results…",
  stillPreparing: "Your results are taking longer than usual. Check back in a minute.",
  refresh: "Refresh",
  notJoined: "The call ended before it started, so there are no results.",
  score: "Score",
  outOf: "out of 100",
  levels: "Your levels",
  safety: "Safety",
  safetyMissing: "Safety wasn't checked in this call.",
  transcript: "Conversation",
  coachNote: "Coach",
  playAgain: "Play again",
  continueCourse: "Continue",
  openResults: "Open the results of this call",
  backToCourse: "Back to the course",
  length: (time: string) => `Call length ${time}`,
} as const;

/** How long the results page keeps asking while the call's report is on its way. */
export const LAB_RESULT_POLL_MS = 3_000;
export const LAB_RESULT_WAIT_MS = 90_000;

/** A counselor's brief in the shape the shared call screens read. */
export const briefToRoleplay = (brief: LabRoleplayBrief): LabCallRoleplay => ({
  id: String(brief.scenarioId),
  code: brief.code,
  title: brief.title,
  brief: brief.summary,
  portrait: brief.portrait,
  focusSkills: brief.focusSkills.map(skill => ({
    code: skill.code,
    name: skill.name,
    definition: skill.definition,
  })),
});

/** The server's own words for a refused start, when it sent some. */
export const startRefusal = (error: unknown): string | null => {
  const data = (error as { data?: { message?: string | string[] } } | null)?.data;
  const message = Array.isArray(data?.message) ? data?.message.join(" ") : data?.message;
  return typeof message === "string" && message.trim() ? message : null;
};

/** Where the call's results are. */
export const labResultsRoute = (sessionId: string) =>
  `/lab-roleplay-results/${encodeURIComponent(sessionId)}`;

/** The course, case or pathway item a Lab roleplay is played as, if any. */
export interface LabContainer {
  trackItemProgressId?: string;
  caseSessionItemId?: string;
  scenarioPathSessionItemId?: string;
}

const CONTAINER_KEYS = [
  "trackItemProgressId",
  "caseSessionItemId",
  "scenarioPathSessionItemId",
] as const;

/** The container ids that are set, and only those (a request never sends an empty one). */
export const labContainerOf = (from: {
  trackItemProgressId?: string | null;
  caseSessionItemId?: string | null;
  scenarioPathSessionItemId?: string | null;
}): LabContainer => {
  const out: LabContainer = {};
  for (const key of CONTAINER_KEYS) {
    const value = from[key];
    if (typeof value === "string" && value.length > 0) out[key] = value;
  }
  return out;
};

/** The container ids carried in a Lab page's query string. */
export const labContainerFromSearch = (params: URLSearchParams): LabContainer =>
  labContainerOf({
    trackItemProgressId: params.get("trackItemProgressId"),
    caseSessionItemId: params.get("caseSessionItemId"),
    scenarioPathSessionItemId: params.get("scenarioPathSessionItemId"),
  });

/**
 * The Lab call screen for a scenario, played as the course, case or pathway item it was opened
 * from (a bare `trackItemProgressId` string is a course item, as before).
 */
export const labRoleplayRoute = (scenarioId: number, container?: string | LabContainer) => {
  const ids = labContainerOf(
    typeof container === "string" ? { trackItemProgressId: container } : (container ?? {}),
  );
  const query = new URLSearchParams(ids as Record<string, string>).toString();
  return query ? `/lab-roleplay/${scenarioId}?${query}` : `/lab-roleplay/${scenarioId}`;
};

/** A scenario that plays on the Lab call screen, not the Simulation one. */
export const isLabEngine = (engine?: string | null) => engine === "ROLEPLAY_LAB";

/**
 * Where a finished session's results are: the Lab results screen for a Lab call, the session
 * summary otherwise. Every link to a past session goes through this (the summary page also
 * sends a Lab session on, for links that can't know).
 */
export const sessionResultsRoute = (sessionId: string, isLabRoleplay?: boolean) =>
  isLabRoleplay ? labResultsRoute(sessionId) : `/simulation-summary/${sessionId}`;

/**
 * Coach notes placed after the line they came after, for the results conversation: every line,
 * with the notes made by then, in time order.
 */
export const conversationWithNotes = <L extends { t: number }, N extends { t: number }>(
  lines: L[],
  notes: N[],
): Array<{ kind: "line"; line: L } | { kind: "note"; note: N }> => {
  const sorted = [...notes].sort((a, b) => a.t - b.t);
  const out: Array<{ kind: "line"; line: L } | { kind: "note"; note: N }> = [];
  let next = 0;
  for (const line of lines) {
    while (next < sorted.length && sorted[next].t <= line.t) {
      out.push({ kind: "note", note: sorted[next++] });
    }
    out.push({ kind: "line", line });
  }
  while (next < sorted.length) out.push({ kind: "note", note: sorted[next++] });
  return out;
};
