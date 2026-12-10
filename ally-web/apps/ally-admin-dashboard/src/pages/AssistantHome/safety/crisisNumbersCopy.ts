/** OX1 §6 (TEXTS-OX1.md D1–D6): crisis numbers with a source and "last checked" date. */
export const CRISIS_NUMBERS_COPY = {
  title: "Helpline numbers it can give",
  number: "Number",
  source: "Source",
  lastChecked: "Last checked",
  always:
    "Crisis replies are always on. They're fixed text, checked before every reply, and never replaced by an exact answer.",
  // D4's short form: "Mark as changed" (D8) isn't built yet, so the 90-day promise isn't made.
  checks: "Ally checks these numbers regularly.",
  confirmedByYou: "Confirmed by you",
  checkAgain: (days: number) => `Check again: last checked ${days} days ago.`,
  noNumbers: "It gives findahelpline.com, which lists the helplines near the person.",
  loadFailed: "Couldn't load the helpline numbers. Try again in a moment.",
  unknownDate: "Not recorded",
};
