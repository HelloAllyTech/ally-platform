/**
 * UX2 (§4, P6): What it reads from, in plain words. Every line is new wording (TEXTS-UX2.md).
 * // COPY: needs approval
 */
export const READS_FROM_COPY = {
  title: "What it reads from",
  summary: "Learned from {sources} · {facts}",
  summaryNothing: "Nothing to read from yet. Add your website or a document.",
  stillReading: "Still reading…",
  webPages: "{n} web pages",
  webPageOne: "1 web page",
  documents: "{n} documents",
  documentOne: "1 document",
  and: " and ",
  facts: "{n} facts",
  factOne: "1 fact",
  noFacts: "No facts taken yet",
  kinds: { page: "Web page", document: "Document" },
  status: {
    ready: "Ready",
    reading: "Reading…",
    held: "Check before use",
    failed: "Couldn't read",
    partly: "Partly read",
    removed: "Not used any more",
  },
  failedWhy: "{reason}",
  failedNext: "Try a Word file, or paste the important parts into your notes.",
  partlyNext: "Its facts were taken, but it can't be searched. Try adding it again.",
  heldNext: "Check it below before your assistant uses it.",
  show: "Show the {n} facts from it",
  showOne: "Show the fact from it",
  hide: "Hide",
  open: "Open the page",
  /** UX3 (U16): the owner says what it learned looks right; that ticks the checklist. */
  check: {
    ask: "Read them through. If something's wrong, correct it. When they're right, say so.",
    action: "Looks right",
    done: "You said these look right. Correct any of them whenever you like.",
  },
} as const;
