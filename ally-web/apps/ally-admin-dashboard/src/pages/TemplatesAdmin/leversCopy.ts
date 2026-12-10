// COPY: needs approval
/** The Templates admin editor's Levers tab (Good Bots template lever presets). */
export const LEVERS_COPY = {
  tab: "Levers",
  intro:
    "How a good bot made from this template starts out. Live levers are set when someone sets it up and can be undone from its History; levers not built yet are kept and used once they are.",
  empty: "This template presets no levers: a good bot made from it starts with the usual settings.",
  add: "Add a lever",
  addPlaceholder: "Find a lever",
  remove: "Remove",
  live: "Set when it’s set up",
  planned: (phase: number | "later" | null) =>
    phase === "later" ? "Not built yet: later" : `Not built yet: phase ${phase}`,
  asksFirst: "Asked first on a good bot that exists",
  floor: "Organisations can’t go below this",
  leaveAsIs: "Leave as it is",
  yes: "Yes",
  no: "No",
  onePerLine: (max: number) => `One per line, at most ${max}.`,
  records: "Written as JSON: a list of records.",
  badJson: "This isn’t valid JSON, so it wasn’t kept.",
} as const;
