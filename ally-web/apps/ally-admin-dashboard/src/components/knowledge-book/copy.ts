/**
 * Words on the assistant book's knowledge screens (plan phase P3). Wording comes from the stories
 * (K1 to K12, B10, X3, X6) and the P0 state-copy table (`plans/assistant-book/design-sprint/
 * state-copy.md`). A line with no source there is marked `COPY: needs approval`. "Passage" is the
 * author's word for a chunk, "Author" is the Owner, and the UI never says "indexing" or "embedding".
 * `{name}` style slots are filled with `fill`.
 */

export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));

export const BOOK = {
  title: "What it knows",
  // COPY: needs approval
  subtitle: "Your assistant’s chapters and passages, and the sources they were read from.",
  help:
    // COPY: needs approval
    "The system reads what you add and sorts it into chapters. You can read and search the chapters, fix a sentence, or add a missing fact. You don’t arrange them.",

  tabs: { label: "Knowledge views", chapters: "Chapters", sources: "Sources" },

  // Empty state (state-copy §7).
  empty: {
    text: "Your assistant doesn’t know anything yet. Add a document, a website or some text, and it will organise them into chapters.",
    // COPY: needs approval
    readOnlyText: "Nothing has been added to this assistant’s knowledge yet.",
    add: "Add knowledge",
  },

  loading: "Loading what it knows…",
  // COPY: needs approval
  loadFailed: "Couldn’t load what it knows. Check your connection, then try again.",
  retry: "Try again",

  // The "Working" indicator and "Ready" notice (K1, state-copy §5).
  working: {
    label: "Working",
    leave: "You can leave this page. We’ll keep working and show “Ready” when it’s done.",
    reading: "Reading {name}",
    readingPages: "Reading {done} of {total} pages",
    chaptering: "Organising into chapters",
    indexing: "Getting it ready to answer",
    ready: "Ready",
    readyNotice: "{name} is ready. Your assistant can use it now.",
    // COPY: needs approval
    paused: "Paused: waiting for credits",
    // COPY: needs approval
    review: "Waiting for your review",
    dismiss: "Dismiss",
  },

  // One source's steps, in order (K3).
  steps: {
    label: "Steps for {name}",
    reading: "Reading",
    chaptering: "Organising into chapters",
    indexing: "Getting it ready to answer",
    ready: "Ready",
    done: "done",
    now: "in progress",
    next: "not started",
    failedAt: "stopped here",
    // COPY: needs approval
    pausedAt: "paused here",
  },

  // After-upload summary (K3).
  summary: {
    heading: "What just happened",
    added: {
      one: "Added 1 passage from {name}.",
      other: "Added {n} passages from {name}.",
    },
    sorted: "Sorted into {chapters} ({fresh} new).",
    sortedNone: "Sorted into {chapters}.",
    chapters: { one: "{n} chapter", other: "{n} chapters" },
    // COPY: needs approval
    fallback: "They went into one chapter for now.",
    see: "See what changed",
    hide: "Hide changes",
    dismiss: "Dismiss",
    // COPY: needs approval
    changesHeading: "Changes to your assistant’s knowledge",
    // COPY: needs approval
    changesEmpty: "No changes yet.",
    // COPY: needs approval
    changesFailed: "Couldn’t load the changes.",
  },

  // Chapters (K1, K4).
  chapter: {
    treeLabel: "Chapters",
    toggle: "{title}, {count}",
    open: "Open chapter {title}",
    close: "Close chapter {title}",
    count: { one: "{n} passage", other: "{n} passages" },
    isNew: "New",
    shared: "Shared",
    sharedFrom: "Shared from {name}",
    // COPY: needs approval
    sharedNote:
      "This chapter is shared with this assistant. You can read and search it here, and edit it where it belongs.",
    // COPY: needs approval
    sharedHelp:
      "Shared chapters come from your organisation or an Ally template. They keep the title they have where they live, so every assistant using them finds the same things.",
    waiting: "{n} waiting for credits",
    whatItCovers: "What this covers: {text}",
    // COPY: needs approval
    unfiled: {
      one: "1 passage isn’t in a chapter yet",
      other: "{n} passages aren’t in a chapter yet",
    },
    // COPY: needs approval
    unfiledHelp:
      "These were read before chapters were switched on, or sorting them didn’t finish. Use Re-sync on their source to sort them.",
    // COPY: needs approval
    noPassages: "No passages in this chapter yet.",
    // COPY: needs approval
    chunksFailed: "Couldn’t load this chapter’s passages.",
    // COPY: needs approval
    systemMade: "Chapters are made and kept by the system. You can’t move or rename them.",
  },

  // Passages (K5, K6).
  chunk: {
    label: "Passages in {title}",
    selectOne: "Select this passage",
    selectAll: "Select all passages in {title}",
    edit: "Edit",
    editLabel: "Edit passage: {text}",
    delete: "Delete",
    deleteLabel: "Delete passage: {text}",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    textLabel: "Passage text",
    // COPY: needs approval
    textHint: "The assistant uses this exact wording. Up to 4,000 characters.",
    byHand: "Typed by hand",
    edited: "Edited",
    ready: "Ready",
    waitingForCredits: "Waiting for credits",
    // COPY: needs approval
    gettingReady: "Getting ready",
    // COPY: needs approval
    failed: "Couldn’t be prepared",
    // COPY: needs approval
    waitingNote:
      "Saved. The assistant keeps using the old wording until this is prepared, which happens by itself when credits return.",
    // COPY: needs approval
    waitingNoteNew:
      "Saved. The assistant will use it once it’s prepared, which happens by itself when credits return.",
    // COPY: needs approval
    savedNote: "Saved.",
    deleteQuestion: "Delete this passage? The assistant stops using it at once.",
    deleteConfirm: "Delete passage",
    keep: "Keep it",
    // COPY: needs approval
    deleted: "Passage deleted",
    // COPY: needs approval
    edited_toast: "Passage edited",
    // COPY: needs approval
    saveFailed: "Couldn’t save. Check your connection, then try again. Your text is still here.",
    // COPY: needs approval
    tooLong: "A passage can be up to 4,000 characters. Split it into two.",
    // COPY: needs approval
    empty: "A passage needs some text.",
    doesntBelong: "Doesn’t belong here",
    doesntBelongLabel: "Doesn’t belong here: {text}",
    // COPY: needs approval
    doesntBelongHelp:
      "Opens the copilot with this passage attached. It reads the passage and tells you where it belongs.",
    askCopilot: "Ask the copilot to fix this",
    askCopilotLabel: "Ask the copilot to fix this: {text}",
    shownFrom: "From {name}",
  },

  // The message a passage action sends to the copilot (K4). No passage text: see askCopilot.ts.
  copilotAsk: {
    // COPY: needs approval
    fix: "Please help me fix a passage in the knowledge book.",
    // COPY: needs approval
    misplaced: "A passage in the knowledge book doesn’t belong where it is. Where should it go?",
  },

  // Bulk delete (K6).
  bulk: {
    selected: "{n} selected",
    delete: "Delete {n}",
    clear: "Clear selection",
    question: {
      one: "Delete 1 passage? The assistant stops using it at once.",
      other: "Delete {n} passages? The assistant stops using them at once.",
    },
    confirm: { one: "Delete 1 passage", other: "Delete {n} passages" },
    keep: "Keep them",
    // COPY: needs approval
    done: { one: "1 passage deleted", other: "{n} passages deleted" },
    // COPY: needs approval
    partial: "{done} deleted. {failed} couldn’t be deleted.",
  },

  // Conflict (K5, K6, state-copy §6 "Someone else edited this").
  conflict: {
    heading: "Someone else changed this passage while you were editing.",
    // COPY: needs approval
    body: "Here are both versions. Pick the one to keep.",
    yours: "Your version",
    theirs: "Their version",
    keepMine: "Keep mine",
    useTheirs: "Use theirs",
    // COPY: needs approval
    gone: "This passage was changed or removed, and the latest version isn’t available. Close this and reload the chapter to see it.",
    // COPY: needs approval
    close: "Close",
  },

  // Add a passage by hand (K5).
  addPassage: {
    open: "Add a passage",
    label: "New passage",
    // COPY: needs approval
    hint: "Type a fact the assistant should know. The system decides where it belongs.",
    chapterLabel: "Chapter (optional)",
    chapterAuto: "Let the system decide",
    submit: "Add passage",
    // COPY: needs approval
    added: "Passage added.",
  },

  // Search (K7).
  search: {
    label: "Search what it knows",
    // COPY: needs approval
    region: "Knowledge search",
    placeholder: "Search by words or meaning",
    submit: "Search",
    clear: "Clear search",
    chapter: "Chapter",
    source: "Source",
    status: "Status",
    any: "Any",
    statusReady: "Ready",
    statusWaiting: "Waiting",
    results: "{n} results",
    resultsOne: "1 result",
    // COPY: needs approval
    none: "Nothing matched “{q}”. Try other words, or fewer of them.",
    // COPY: needs approval
    failed: "Couldn’t search. Check your connection, then try again.",
    meaningPaused: "Meaning search is paused: no credits",
    // COPY: needs approval
    meaningPausedNote: "Showing exact words only. Full search comes back when credits do.",
    // COPY: needs approval
    meaningUnavailable: "Meaning search isn’t available right now. Showing exact words only.",
    inChapter: "In {title}",
    fromSource: "From {name}",
    matchedWords: "Matched words",
    matchedMeaning: "Matched meaning",
    // COPY: needs approval
    searching: "Searching…",
    // COPY: needs approval
    unfiledChapter: "Not in a chapter",
  },

  // Retrieval tester (K8, book plan P8). Stories K8: ranked, with the chapter and the score;
  // the passages that would be cited are marked; any result opens to edit.
  tester: {
    // COPY: needs approval
    open: "Try a question",
    // COPY: needs approval
    helpName: "What the question tester does",
    // COPY: needs approval
    close: "Hide the question tester",
    // COPY: needs approval
    help: "Type a question someone might ask. You’ll see which passages your assistant would answer from, how close each one is, and whether it would answer or say it doesn’t know. It doesn’t write an answer, and uses a very little credit to compare meanings.",
    // COPY: needs approval
    region: "Question tester",
    // COPY: needs approval
    label: "A question someone might ask",
    // COPY: needs approval
    placeholder: "For example: What are your fees?",
    // COPY: needs approval
    submit: "Try it",
    // COPY: needs approval
    trying: "Looking…",
    decision: {
      // COPY: needs approval
      answers: "It would answer from the passages marked “Would be used”.",
      // COPY: needs approval
      general:
        "Nothing here is close enough, so it would answer from general knowledge and say so.",
      // COPY: needs approval
      declines: "It would say it doesn’t know: the closest passage scores {top}, under {need}.",
      // COPY: needs approval
      noHits: "It would say it doesn’t know: no passage is close to this question.",
      // COPY: needs approval
      paused: "Meaning search is paused: no credits. Try again when credits are back.",
      // COPY: needs approval
      unavailable: "The tester isn’t available right now. Try again in a minute.",
    },
    // COPY: needs approval
    estimate:
      "An estimate: when it really answers it may also translate the question and read the passages next to these.",
    // COPY: needs approval
    score: "Score {score}",
    // COPY: needs approval
    rank: "#{n}",
    // stories K8: "Chunks that would be cited are marked"
    cited: "Would be used",
    // COPY: needs approval
    tooWeak: "Too far to answer from",
    // COPY: needs approval
    failed: "Couldn’t try that question. Check your connection, then try again.",
    // COPY: needs approval
    results: { one: "1 passage found", other: "{n} passages found" },
  },

  // Sources (K12).
  sources: {
    heading: "Sources",
    // COPY: needs approval
    hint: "Everything you’ve added, and what the system made of it.",
    label: "Sources",
    empty: "No sources yet.",
    type: { file: "File", website: "Website", text: "Text", manual: "Typed by hand" },
    status: {
      ready: "Ready",
      reading: "Reading",
      paused: "Paused",
      failed: "Couldn’t be read",
      // COPY: needs approval
      review: "Needs your review",
      archived: "Archived",
    },
    lastSynced: "Last synced {when}",
    // COPY: needs approval
    neverSynced: "Not read yet",
    chunks: { one: "{n} passage", other: "{n} passages" },
    shared: "Shared",
    // COPY: needs approval
    sharedNote: "Shared. Managed where it belongs.",
    resync: "Re-sync",
    resyncLabel: "Re-sync {name}",
    // COPY: needs approval
    resyncHelp: "Reads this source again. Websites are fetched again.",
    archive: "Archive",
    archiveLabel: "Archive {name}",
    // COPY: needs approval
    archiveHelp: "The assistant stops using it. Its passages are kept.",
    remove: "Remove",
    removeLabel: "Remove {name}",
    retry: "Retry",
    retryLabel: "Retry {name}",
    // COPY: needs approval
    removeQuestion:
      "Remove {name}? The assistant stops using it. Other assistants that share it keep it.",
    removeConfirm: "Remove source",
    keep: "Keep it",
    // COPY: needs approval
    archiveQuestion: "Archive {name}? The assistant stops using it, and its passages are kept.",
    archiveConfirm: "Archive source",
    // COPY: needs approval
    resyncStarted: "Reading {name} again.",
    // COPY: needs approval
    archived: "{name} archived.",
    // COPY: needs approval
    removed: "{name} removed.",
    // COPY: needs approval
    actionFailed: "Couldn’t do that. Check your connection, then try again.",
    // COPY: needs approval
    failedGeneric: "{name} couldn’t be read.",
    // COPY: needs approval
    desktopOnly:
      "Managing sources works on a larger screen. Open this on a laptop to re-sync, archive or remove one.",
  },

  // Add knowledge (K2).
  add: {
    heading: "Add knowledge",
    tabs: { label: "How to add", text: "Text", file: "File", website: "Website" },
    titleLabel: "Title",
    // COPY: needs approval
    titleHint: "A short name so you can find it in Sources.",
    textLabel: "Text to add",
    // COPY: needs approval
    textHint: "Paste what the assistant should know.",
    fileLabel: "Choose a file",
    // COPY: needs approval
    fileHint: "PDF, Word or EPUB.",
    urlLabel: "Website address",
    // COPY: needs approval
    tooLongText: "That text is too long. Add it in parts.",
    // COPY: needs approval
    urlHint: "We read this page and sort it into chapters.",
    submit: "Add",
    adding: "Adding…",
    // COPY: needs approval
    added: "Added. We’ll read it now. You can leave this page.",
    // COPY: needs approval
    wrongType: "That kind of file can’t be read. Use a PDF, Word or EPUB file.",
    // COPY: needs approval
    tooLarge: "That file is too large. Split it into smaller files, or paste the parts you need.",
    // COPY: needs approval
    failed: "Couldn’t add that. Check your connection, then try again.",
    // COPY: needs approval
    needText: "Add a title and some text first.",
    // COPY: needs approval
    needUrl: "Add a website address that starts with http.",
    cancel: "Cancel",
  },

  // Phone (D13).
  phone: {
    // COPY: needs approval
    readOnly:
      "On a phone you can browse and search what it knows. To change it, open this on a laptop, or ask the copilot to fix it.",
  },
} as const;

/** "1 passage" / "41 passages". */
export const plural = (n: number, forms: { one: string; other: string }): string =>
  fill(n === 1 ? forms.one : forms.other, { n });
