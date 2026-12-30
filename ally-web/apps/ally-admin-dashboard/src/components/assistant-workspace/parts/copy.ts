/**
 * PL1: the parts layout's own text. Ids match `docs/agents-v2/TEXTS-PL1.md`; drafts until Shehbaz
 * approves that file (Stop 2). Part names and "{n} left to do" reuse the approved copy.
 */
export const PL1_COPY = {
  list: {
    title: "Parts", // P-L1
    done: "Done", // P-L2
    needs: "Needs something", // P-L3
    locked: "Set by its safety pack", // P-L4
    allDone: "All done. Try it with Preview.", // P-L7
    show: "Show the parts", // P-L8
    settings: "Settings", // P-L9
    botWide: "Settings and preview",
    preview: "Preview", // P-L10
  },
  rows: {
    knowledge: "Knowledge",
    instructions: "Instructions",
    lists: "Lists ({n})", // P-L5
    sessions: "Sessions ({n})", // P-L6
    safety: "Safety",
    languages: "Languages",
    channels: "Channels",
    people: "People",
  },
  open: {
    oneOfLists: "One of {n} lists", // P-O1
    aiAndCost: "AI and cost for this part", // P-O2
    safetyModel:
      "Safety checks always run directly, with the model Ally has tested. You can't change it here.", // P-O3
  },
  copilot: {
    workingOn: "Working on: {part}", // P-C1
    openIn: "Open in {part}", // P-C2
  },
} as const;

/** `{n}` and `{part}` filled in. */
export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? String(values[key]) : all));
