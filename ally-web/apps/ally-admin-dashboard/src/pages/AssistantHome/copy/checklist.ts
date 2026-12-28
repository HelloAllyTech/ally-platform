/**
 * UX2 (§2): the home's checklist, in the owner's words. Every line is new wording
 * (TEXTS-UX2.md). UX3 lines are in TEXTS-UX3.md. // COPY: needs approval
 */
export const CHECKLIST_COPY = {
  label: "Your checklist",
  progress: "{done} of {total} done",
  next: "Next: {item}",
  allDone: "All done",
  ready: "Ready · {done} of {total}",
  show: "Show the checklist",
  /** OX1 (8 Dec): the checklist folds into a pill in the header, opened on click. */
  pill: {
    left: "{n} left to do",
    leftOne: "1 left to do",
    allDone: "All done",
    needsYou: ", something needs you",
    todo: "To do",
    done: "Done ({n})",
    close: "Close",
  },
  hide: "Hide",
  stages: {
    about: "Tell it about you",
    understood: "Check it understood",
    safe: "Keep people safe",
    practise: "Practise",
    on: "Switch it on and watch",
  },
  items: {
    name: "Name and greeting",
    answers: "Your answers",
    sources: "What it reads from",
    learned: "What it learned",
    lists: "Its lists",
    safety: "Safety settings",
    safety_test: "Safety test",
    try_it: "Try it",
    common_questions: "Test with common questions",
    turn_on: "Turn it on",
    who: "Who can use it",
    share: "Share the link",
    first_chat: "First conversation",
  },
  /** The short line under an item, by item and what's true now. */
  lines: {
    answersOf: "{answered} of {total} answered",
    pagesAndDocs: "{pages} web pages · {documents} documents",
    pages: "{pages} web pages",
    pagesOne: "1 web page",
    documents: "{documents} documents",
    documentsOne: "1 document",
    reading: "Reading…",
    failed: "A file couldn't be read",
    /** UX3 (U6): nothing could be read, by what failed. */
    filesFailed: "{n} files couldn't be read",
    siteFailed: "The website couldn't be reached",
    nothingRead: "Nothing could be read yet",
    /** UX3 (U6): read, with a website that failed. */
    siteUnread: "website couldn't be reached",
    held: "A file to check before use",
    facts: "{n} facts",
    factsOne: "1 fact",
    /** UX3 (U16): before the owner says it looks right. */
    factsToCheck: "{n} facts to check",
    factsToCheckOne: "1 fact to check",
    /** UX3 (U2). */
    skipped: "{n} skipped",
    skippedOne: "1 skipped",
    /** UX3 (U9): "3 of 4 · Accept the safety terms". */
    safetyOf: "{done} of {total}",
    samples: "{n} samples to replace",
    samplesOne: "1 sample to replace",
    samplesIn: "{n} samples left in {list}",
    samplesInOne: "1 sample left in {list}",
    // TEXTS-FX20 D4.1, D4.2: drafts, waiting for approval.
    listUnusableOne: "The bot can't use {list} yet",
    listsUnusable: "The bot can't use {n} lists yet",
    unread: "{n} couldn't be read",
    unreadOne: "1 couldn't be read",
    langsFailed: "Didn't pass: {languages}",
    langsUntested: "Not tested yet: {languages}",
    people: "{n} people",
    peopleOne: "1 person",
    chats: "{n} chats",
    chatsOne: "1 chat",
    paused: "Paused",
  },
  /** UX3 (U9): the first safety setting still missing, as what to do. */
  safetyMissing: {
    // COPY: approved 3 Dec (FX1 S4, the brief's wording)
    helpline: "Confirm your helpline number so crisis replies include it",
    audience_age: "Say who will chat with it",
    human_contact: "Add a way to reach a person",
    purpose: "Say what it's for",
    safety_terms: "Accept the safety terms",
  },
  /** The state, for screen readers (the icon carries it on screen, with the colour). */
  states: {
    done: "Done",
    noted: "Done, with a note",
    needs: "Needs you",
    todo: "Not started",
    failed: "Didn't work",
    busy: "In progress",
  },
  /** The Home section's card for the next item: why, and its one action. */
  nextCard: {
    eyebrow: "Next",
    /** UX3 (U3): turning it on again after a pause. */
    whyPaused: "It's paused. People see that it's away.",
    why: {
      name: "Give it your organisation's name and a short greeting. It's the first thing people see.",
      answers: "Some of your answers are still empty. They make it answer like you would.",
      sources: "Add your website or a document, so it answers from what you've written.",
      learned: "Check what it learned from what it read. Correct anything that's wrong.",
      lists: "Replace the sample rows, so nobody is offered something that doesn't exist.",
      safety:
        "Say who will chat with it, how people can reach a person and what it's for, and accept the safety terms.",
      safety_test:
        "We send messages from someone who may be at risk and check it gives the crisis numbers.",
      try_it: "Ask it three questions like a real person would.",
      common_questions: "Ask it 10 questions people often ask, and check the answers.",
      turn_on: "When you're happy with it, turn it on. Only people you add can use it.",
      who: "Nobody can chat yet. Add the people who can use it.",
      share: "Send the link to the people you added, or share it on WhatsApp.",
      first_chat: "When someone chats, their conversation shows up in the Inbox.",
    },
    action: {
      name: "Add the name and greeting",
      answers: "Fill in your answers",
      sources: "Add a website or document",
      learned: "Check what it learned",
      lists: "Replace the samples",
      safety: "Open safety settings",
      safety_test: "Run the safety test",
      try_it: "Try it",
      common_questions: "Test with common questions",
      turn_on: "Turn it on",
      who: "Add people",
      share: "Share the link",
      first_chat: "Open the Inbox",
    },
  },
} as const;
