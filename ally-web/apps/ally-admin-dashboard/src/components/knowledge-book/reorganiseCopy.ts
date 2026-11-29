/**
 * Words for "Reorganise" (plan P9, stories X8, K4, G4), kept beside `copy.ts`. Lines quoted from
 * the stories are unmarked; the rest are `COPY: needs approval`. "Passage" is the author's word for
 * a chunk, and nothing says "embedding", "staged" or "regroup".
 */
export const REORGANISE = {
  button: "Reorganise",
  // COPY: needs approval
  buttonHelp: "Rebuild the chapter map from your sources.",
  heading: "Reorganise the chapters?",
  // COPY: needs approval
  intro:
    "The system sorts all your sources into chapters again. Your assistant keeps answering from the chapters it has now until you choose to switch.",
  // COPY: needs approval
  loadingEstimate: "Working out what it involves…",
  // COPY: needs approval
  estimateFailed: "Couldn’t work out the estimate. Check your connection, then try again.",
  estimate: {
    // COPY: needs approval
    passages: "Reads {sources} again: about {passages} passages",
    // COPY: needs approval
    hand: {
      one: "Moves the passage you typed by hand into the new chapters",
      other: "Moves {n} passages you typed by hand into the new chapters",
    },
    // COPY: needs approval
    cost: "About {cost} of your credits",
    // COPY: needs approval
    allyPays: "Ally pays {cost} for the template documents",
    // COPY: needs approval
    time: "About {minutes} min. You can leave this page.",
    // COPY: needs approval
    check:
      "Then it tries {questions} test questions on both versions, so you can compare before anything changes.",
    sources: { one: "{n} source", other: "{n} sources" },
  },
  // COPY: needs approval
  noCredits:
    "You’re out of credits, so it will wait until you add more. Nothing changes for your customers meanwhile.",
  // COPY: needs approval
  busy: "{name} is still being read. Reorganise once it is ready.",
  // COPY: needs approval
  skipped: "Left as they are: {sources}. {reasons}.",
  // COPY: needs approval
  lockNote: "While it runs, changes to the knowledge are paused.",
  start: "Reorganise now",
  cancel: "Cancel",

  progress: {
    // COPY: needs approval
    waiting: "Reorganising: about to start",
    // COPY: needs approval
    reading: "Reorganising: reading {done} of {total} sources",
    // COPY: needs approval
    readingNamed: "Reorganising: reading {name} ({done} of {total})",
    // COPY: needs approval
    credits: "Reorganising: paused, waiting for credits",
    // COPY: needs approval
    comparing: "Reorganising: comparing answers before and after",
    // COPY: needs approval
    switching: "Switching to the new chapters",
  },
  // COPY: needs approval
  locked:
    "Your knowledge is being reorganised. Changes are paused until you switch to the new version or keep the old one.",
  // COPY: needs approval
  stop: "Stop and keep the old version",

  review: {
    // COPY: needs approval
    heading: "The new chapters are ready",
    ready: "Ready: {differ} of {questions} test questions answer differently.",
    // COPY: needs approval
    none: "Ready: all {questions} test questions find the same answer.",
    // COPY: needs approval
    chapters: "{before} chapters now, {after} in the new version.",
    // COPY: needs approval
    declines: "Questions it would say it can’t answer: {before} now, {after} in the new version.",
    // COPY: needs approval
    examplesHeading: "Answers that change",
    // COPY: needs approval
    today: "Today",
    // COPY: needs approval
    after: "New version",
    // COPY: needs approval
    declined: "Says it doesn’t know",
    // COPY: needs approval
    from: "From “{chapter}”",
    // COPY: needs approval
    fromPassage: "A line from your knowledge",
    switch: "Switch to the new version",
    keep: "Keep the old version",
    // COPY: needs approval
    switchHelp: "Your customers get the new chapters at once. You can undo it for 7 days.",
  },

  failed: {
    // COPY: needs approval
    heading: "Reorganising stopped",
    // COPY: needs approval
    retry: "Try again",
  },

  done: {
    // COPY: needs approval
    switched: "Switched to the reorganised chapters on {when}.",
    // COPY: needs approval
    undoUntil: "You can undo this until {when}.",
    undo: "Undo",
    // COPY: needs approval
    undone: "Undone. The previous chapters answer again.",
    // COPY: needs approval
    kept: "Kept the old version. Nothing changed for your customers.",
    dismiss: "Dismiss",
  },
  // COPY: needs approval
  actionFailed: "Couldn’t do that. Check your connection, then try again.",
} as const;
