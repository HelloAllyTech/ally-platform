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
  /** UX3 (U7): adding, at the top of What it reads from. */
  add: {
    website: "Add a website",
    websitePlaceholder: "yourwebsite.org",
    read: "Read it",
    reading: "Reading {address}…",
    document: "Add a document",
    choose: "Choose a file",
    uploading: "Adding {name}…",
    added: "Added {name}. It's being read now.",
    hint: "PDF or Word, up to {mb} MB.",
    notAddress: "That doesn't look like a web address. Try something like yourwebsite.org.",
    empty: "{name} is empty (0 bytes). Choose another file.",
    tooLarge: "{name} is over {mb} MB. Choose a smaller file.",
    wrongType: "{name} isn't a PDF or Word file.",
    failed: "That didn't work. Try again.",
  },
  /** UX3 (U6): a website that couldn't be reached gets its own row. */
  site: {
    kind: "Website",
    failed: "Couldn't reach it",
    retry: "Try again",
    remove: "Remove",
  },
  /** UX3 (U17): a file that couldn't be opened, in plain words. */
  damaged: "It couldn't be opened. It may be damaged.",
  removeFile: "Remove",
  // COPY: approved 3 Dec (FX1 N29): the button's accessible name says which file.
  removeFileNamed: "Remove {name}",
  /** UX3 (U16): the owner says what it learned looks right; that ticks the checklist. */
  check: {
    ask: "Read them through. If something's wrong, correct it. When they're right, say so.",
    action: "Looks right",
    done: "You said these look right. Correct any of them whenever you like.",
  },
} as const;
