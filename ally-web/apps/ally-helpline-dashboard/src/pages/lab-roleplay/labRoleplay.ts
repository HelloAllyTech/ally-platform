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

/** The Lab call screen for a scenario; `trackItemProgressId` when played in a course. */
export const labRoleplayRoute = (scenarioId: number, trackItemProgressId?: string) =>
  trackItemProgressId
    ? `/lab-roleplay/${scenarioId}?trackItemProgressId=${encodeURIComponent(trackItemProgressId)}`
    : `/lab-roleplay/${scenarioId}`;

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
