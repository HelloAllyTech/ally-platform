/**
 * Good Bots phase 2: the success measure the Scorecard leads with. Kept out of HOME on purpose:
 * HOME's tests compare every string with the approved copy deck, and none of these is in it yet.
 * The measure's own name and its "what counts" line come from the server (`success-measure.ts`).
 * // COPY: needs approval
 */
export const SUCCESS_MEASURE_COPY = {
  // COPY: needs approval
  title: "Success measure",
  // COPY: needs approval
  suggestedTag: "Suggested",
  // COPY: needs approval
  suggested:
    "Suggested from what it's for. {why} You can change it in its settings, under Running it.",
  // COPY: needs approval. "34 of 52 conversations this week"
  outOf: "{count} of {base} {unit} this week",
  // COPY: needs approval. Booked: entries, with the share of conversations that added one.
  booked: "Entries this week, from {base} conversations. {rate}% of them added one.",
  // COPY: needs approval
  bookedThin: "Entries this week, from {base} conversations.",
  // COPY: needs approval
  none: "No conversations this week yet.",
  // COPY: needs approval
  noneSessions: "No sessions started this week yet.",
  // COPY: needs approval
  thin: "Too few conversations this week to show a rate. It shows from 10.",
  // COPY: needs approval. Sessions: under 10 started, nothing but that count is shown.
  thinSessions: "{base} sessions started this week. Numbers show once 10 have started.",
  // COPY: needs approval
  up: "Up {n} points from last week",
  // COPY: needs approval
  down: "Down {n} points from last week",
  // COPY: needs approval
  same: "The same as last week",
  // COPY: needs approval
  lastWeek: "Last week: {value}",
  // COPY: needs approval
  notCounted: "Finished sessions aren't counted here yet.",
  // COPY: needs approval
  whatCounts: "What counts",
};
