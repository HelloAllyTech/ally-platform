/** The team's notes feed (12-22). Kept apart from copy.ts so its words live together. */
export const notesCopy = {
  title: "Notes",
  from: "From",
  fromLabel: "Show notes from",
  everyone: "Everyone",
  you: "You",
  someone: "Someone",
  option: (name: string, n: number) => `${name} (${n})`,
  write: "Write a note",
  spoken: "Spoken",
  /** An Opportunity whose interview is finished. */
  detailed: "Detailed note",
  openLabel: (who: string, time: string) =>
    `Open ${who === "You" ? "your" : `${who}'s`} note, ${time}`,
  more: "Show more",
  less: "Show less",
  today: "Today",
  yesterday: "Yesterday",
  loading: "Loading notes…",
  loadFailed: "Notes didn't load.",
  older: "Show older notes",
  olderLoading: "Loading…",
  olderFailed: "Older notes didn't load. Try again.",
  emptyTitle: "No notes yet",
  emptyBody:
    "Write down something you saw, heard or thought. Everyone in the Hub can read it here.",
  nobody: "No notes from this person now.",
  showEveryone: "Show everyone's",
} as const;
