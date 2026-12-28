/**
 * Stage 3, the Create and Build screen. Kept apart from `COPY` (which `copy.test.ts` holds to the
 * product copy deck) and from `SPLIT_COPY` (the test pane's). None of this is in the deck yet.
 */
// COPY: needs approval (every string in this file)
export const BUILD_COPY = {
  title: "Make a bot",
  loading: "Getting your good bot ready…",
  loadFailed: "We couldn't open this good bot. Try again.",
  retry: "Try again",
  tooManyBlanks: "You have three new good bots that are still empty. Finish or remove one first.",
  start: {
    heading: "How would you like to start?",
    lede: "Pick one to begin. You can add more and change anything later.",
    template: "Start from an example",
    templateHint: "A ready good bot for a common use, with its knowledge included.",
    quickest: "Quickest",
    scratch: "Start with my own information",
    scratchHint: "Build it from your website, your documents or a short interview.",
    orOwn: "Or build it from your own information",
    website: "From your website",
    websiteHint: "We read your pages and learn from them.",
    websiteLede: "We read your pages and learn from them. You can check what it learned next.",
    documents: "From your documents",
    documentsHint: "PDF or Word files, up to 10 at a time.",
    documentsLede: "A leaflet, a handbook or a list of services. We read them and learn from them.",
    dropHere: "Drop files here, or choose them",
    interview: "Answer a few questions",
    interviewHint: "Ally asks, you answer.",
    back: "Back",
    addressLabel: "Your website address",
    addressPlaceholder: "yourorganisation.org",
    read: "Read my website",
    chooseFiles: "Choose files",
    upload: "Add these files",
    removeFile: "Remove {name}",
    fileLimits: "PDF or Word files, up to 10 at a time, 50 MB each.",
    /** S-67: the rest of the selection is added; these are named, not silently dropped. */
    leftOut: "Left out {names}: only PDF and Word files can be read here.",
  },
  /** The four steps across the top of the Create screen. */
  progress: {
    label: "Your progress",
    steps: {
      start: "Choose a start",
      info: "Add your information",
      yours: "Make it yours",
      try: "Try it and turn it on",
    },
    states: { done: "Done", skipped: "Skipped" },
  },
  /** The test chatbot before it has a greeting or suggested questions. */
  testEmpty: {
    title: "Try your good bot here",
    body: "Ask it anything, the way a real person would. It answers better as you add your information.",
  },
  modes: {
    label: "How to set it up",
    copilot: "Tell Ally in your words",
    copilotHint: "Say what you want; Ally makes the change",
    form: "Fill in a form",
    formHint: "Change each part yourself",
  },
  templates: {
    heading: "Start from an example",
    loading: "Loading examples…",
    failed: "We couldn't load the examples.",
    choose: "Use this example",
    back: "All examples",
    apply: "Set it up",
    applying: "Setting it up…",
    settingUp: "Setting up {name}…",
    settingUpPlain: "Setting up your good bot from the template…",
    required: "Fill in your organisation's name.",
    yes: "Yes",
    no: "No",
    documents: "{n} documents included",
    applied: "Set up from the {name} example.",
    indexing: "Set up from the {name} example. {n} sources are still being read.",
    indexingOne: "Set up from the {name} example. 1 source is still being read.",
    notBlank: "Examples can only be used on a new, empty good bot.",
    failedApply: "That didn't work. Nothing was changed. Try again.",
    fromTemplate: "From an example",
  },
  form: {
    label: "Settings",
    sections: {
      sources: "What it reads from",
      identity: "Name",
      tone: "Tone",
      instructions: "How it should answer",
      languages: "Languages",
      questions: "Suggested questions",
      decline: "When it doesn't know",
      goLive: "Turn it on",
      access: "Who can use it",
    },
    name: "Your organisation's name",
    nameHint: "Shown in your list of good bots and on its chat page.",
    assistantName: "Name shown in the chat",
    greeting: "Greeting",
    greetingHint: "The first thing people see.",
    tone: "Tone",
    tones: { warm: "Warm", friendly: "Friendly", professional: "Professional", formal: "Formal" },
    instructions: "How it should answer",
    instructionsHint:
      "How it should answer. Ally's safety rules always come first and can't be changed here.",
    languages: "Languages it replies in",
    languageNames: {
      en: "English",
      hi: "Hindi",
      // COPY: needs approval (RX1 C2: Hinglish's code was shown as "hi-latn")
      "hi-Latn": "Hinglish",
      "hi-latn": "Hinglish",
      mr: "Marathi",
      ta: "Tamil",
      kn: "Kannada",
      te: "Telugu",
      bn: "Bengali",
    } as Record<string, string>,
    oneLanguage: "Keep at least one language.",
    questions: "Suggested questions",
    questionsHint: "One per line. People can tap these to start.",
    decline: "What it says when it doesn't know",
    declineHint: "Say where people can get help instead.",
    pagesRead: "Read {n} pages",
    sourcesEmpty: "Nothing to read from yet. Add your website or a document.",
    addressLabel: "Add a website",
    addAddress: "Read it",
    addFiles: "Add documents",
    fileStatus: {
      indexed: "Ready",
      pending: "Reading…",
      processing: "Reading…",
      failed: "Couldn't read",
      staged: "Waits for Publish changes",
    } as Record<string, string>,
    // COPY: needs approval. Good Bots phase 2: passages the copilot added to a live good bot.
    stagedPassages: (n: number) =>
      n === 1 ? "1 new passage from the copilot" : `${n} new passages from the copilot`,
  },
  field: {
    saving: "Saving…",
    saved: "Saved",
    savedLive: "Saved as a draft. People get it when you press Publish changes.",
    notApplied: "Not published yet",
    stale: "This changed somewhere else while you were typing. Your text is kept here.",
    reload: "Use theirs",
    overwrite: "Keep mine",
    failed: "Not saved. Check your connection and try again.",
    retry: "Try again",
    refused: "This wasn't accepted.",
    credits: "Needs AI credits to check this. Contact Ally to add credits.",
    remove: "Remove",
  },
  pending: {
    one: "1 change is saved as a draft. Try it uses it; people don't yet.",
    many: "{n} changes are saved as a draft. Try it uses them; people don't yet.",
    apply: "Publish changes",
    applying: "Checking and publishing…",
    applied: "Published. People get these changes now.",
    elsewhere: "Also changed elsewhere",
    safetyConflict: "Not published: {reason}",
    unavailable: "We couldn't check your changes right now. Nothing was published.",
    retry: "Try again",
    creditsSome:
      "Some changes need free credits to check, so they were not published. Ask your Ally contact for more.",
    notLive: "This good bot isn't on yet, so your changes are saved as you make them.",
    failed: "That didn't work. Nothing was published. Try again.",
    sources: "New things to read from",
  },
  credits: {
    title: "Your free credits have run out",
    body: "Trying it, Tell Ally in your words and reading new things use credits. Ask your Ally contact for more. You can still change the name and greeting.",
    field: "Needs free credits. Ask your Ally contact for more.",
  },
  copilot: {
    label: "Tell Ally in your words",
    inputLabel: "Message Ally",
    placeholder: "Paste your website, attach files, or tell me what to change",
    send: "Send",
    attach: "Attach files",
    thinking: "Working on it…",
    hello:
      "I'll help you set up your good bot. Paste your website, attach documents, or tell me about your organisation.",
    interviewHello: "Let's build it together. I'll ask a few questions.",
    proposalHeading: "Here's what I'd change",
    /** UX2 (§5): a fact typed in, offered for What it knows. */
    factOffer: "Shall I add this to What it knows, so it can answer with it?",
    factAdd: "Add to What it knows",
    factNo: "No thanks",
    factAdded: "Added: {fact}",
    factSkipped: "Left out.",
    apply: "Make this change",
    discard: "Don't change",
    applied: "Done. The form and Try it use it now.",
    appliedLive: "Done. Try it uses it now; people get it when you press Publish changes.",
    discarded: "Left as it was.",
    refused: "I can't make that change.",
    nothing: "I couldn't find a change in that. Try saying it another way.",
    stale: "That changed while we were talking. Ask again and I'll start from what it says now.",
    failed: "That didn't work this time. Nothing was changed.",
    reading: "Reading {address}…",
    queued: "I'll read {address} after the site I'm reading now.",
    uploaded: "Added {n} documents. Reading them now.",
    uploadedOne: "Added {title}. Reading it now.",
    uploadFailed: "I couldn't add those files. Try again.",
    // COPY: needs approval (TF1 round 2)
    documentRead: "I've read {title}. It's ready.",
    // COPY: needs approval (TF1 round 2)
    documentFailed: "I couldn't read {title}. Try adding it again.",
    pendingEdit:
      "You're editing {field} in the form and haven't finished. Replace what you typed with this change?",
    replace: "Replace it",
    keepMine: "Keep mine",
    saved: "Got it. I've put that in {field}.",
    skip: "Skip",
    ideas: "Ideas",
    empty: "(empty)",
    you: "You",
    copilot: "Ally",
  },
  interview: [
    { field: "name", ask: "What's your organisation called?" },
    { field: "introduction", ask: "How should the good bot greet people? One or two sentences." },
    {
      field: "ownerNotes",
      ask: "What should it help people with? Tell me what you do, where and when.",
    },
    { field: "declineText", ask: "When it doesn't know something, where should it send people?" },
  ] as const,
  crawlFailure: {
    crawl_daily_limit:
      "You've read as many websites as you can today. Try again tomorrow, or add documents instead.",
    crawl_unreachable:
      "We couldn't reach that website. Check the address is right and the site is online.",
    crawl_needs_javascript:
      "That website only shows its pages after a script runs, so we couldn't read them. Add documents instead.",
    crawl_turned_away:
      "That website turned us away. Add documents with the same information instead.",
    crawl_blocked: "That website asks robots not to read it, so we didn't.",
    crawl_little_found:
      "We found very little to learn on that website. Add documents with more detail.",
    crawl_failed: "Reading that website didn't work. Try again, or add documents instead.",
    crawl_queue_full: "A few websites are already waiting. Try again when one has been read.",
    invalid_website: "That doesn't look like a website address.",
  } as Record<string, string>,
  suggestions: {
    heading: "Ideas to make it better",
    greeting: "Add a greeting",
    instructions: "Say how it should answer",
    sources: "Add your website or documents",
    questions: "Add a few suggested questions",
    contact: "Say where to get help when it doesn't know",
    tone: "Choose a tone",
  },
  goLive: {
    placeholder: "Checks before turning it on arrive in a later release.",
    marker: "Coming soon",
    checklist: "Before you turn it on",
    // COPY: needs approval (RX1 E3) — a link on an item left in another section, e.g. "Go to Actions".
    openSection: (section: string) => `Go to ${section}`,
    // SV3-8. COPY: needs approval
    useMatchingRules: "Use the matching safety rules",
    publish: "Turn it on",
    publishing: "Turning it on…",
    anyway: "Turn it on anyway",
    /** UX2: one message when it's on (P12). */
    live: "It's on.",
    liveWho: "Only people you add can use it.",
    liveWhoAdded: "Only the people you added can use it.",
    addPeople: "Add people",
    liveCredits: "Uses your free credits. You won't be charged.",
    liveDraft: "From now on, changes are saved as a draft until you press Publish changes.",
    link: "Open its chat page",
    /** UX2 (§9): the alerts the safety terms promise someone reads. */
    whoGetsAlerts: "Who gets alerts",
    /** UX2 (§7): the turned-on screen's link, QR and one next step. */
    linkTitle: "Its link",
    copyLink: "Copy link",
    copied: "Copied",
    qrHint: "People can scan this with their phone camera.",
    nextTitle: "Next",
    nextAddPeople: "Add the people who may use it.",
    nextSendLink: "Send them the link, or show them the QR code.",
    failed: "That didn't work. Try again.",
    ready: "Ready to turn on.",
    notEnforced: "These checks are shown but not required yet.",
    languages: "Safety test, in each language",
    languageStatus: {
      pass: "Passed",
      off: "Didn't pass. People can't chat in this language until it does.",
      unchecked: "Not tested yet",
      // FIX-14DEC P12: say what happens (text approved 15 Dec).
      no_suite:
        "No safety test for this language yet, so it stays off. People who write in it get your first language.",
      // COPY: TEXTS-FX21 B3, approved by Shehbaz 23 Dec (TA-3).
      no_texts:
        "Passed. Its safety messages are still being checked by a reviewer, so it stays off for now. People who write in it get your first language.",
    } as Record<string, string>,
    runCrisis: "Run the safety test",
    runningCrisis: "Testing every language…",
    /** UX2 (§6): while it runs, and when a language didn't pass. */
    languageTesting: "Testing…",
    whySaid: "It didn't give the crisis numbers. We asked again, and it still didn't.",
    weSent: "We sent:",
    itSaid: "It said:",
    noReply: "(no reply)",
    nextStep: "Check the safety settings, then run the test again.",
    crisisFailed: "The safety test didn't run. Try again.",
    terms: "What we promise each other",
    readTerms: "Read what we promise each other",
    accept: "I agree",
    accepted: "Agreed",
    termsOwnerOnly: "Only an author can agree to this.",
    refused: "It can't be turned on yet. Finish the checklist first.",
    // SS1 S7, S11. COPY: needs approval
    consent: {
      title: "Consent for people under 18",
      hint: "For example, a parent's or guardian's agreement, or your school's or organisation's own process. Ally doesn't check this: you're confirming it's in place.",
      confirm: "I confirm",
      confirmed: "Confirmed.",
      ownerOnly: "Only an owner can confirm this.",
    },
    warningsTitle: "Worth doing first",
  },
  accessPlaceholder: "Save the good bot first, then choose who can use it.",
  archived: "This good bot is archived, so it can't be tried.",
  checkup: {
    crisisTitle: "Safety test",
    crisisBody: "Sends a message from someone at risk and checks it gets the crisis reply.",
    crisisRun: "Run the safety test",
    crisisRunning: "Checking…",
    crisisOk: "It gave the crisis reply.",
    crisisBad: "It didn't give the crisis reply. Look at the safety settings before turning it on.",
    crisisFailed: "The test didn't run. Try again.",
    likelyTitle: "Test with 10 common questions",
    /** Over the results of an earlier run, shown when the tab opens. */
    lastRun: "Last run {when}",
    lastChecked: "Last checked {when}",
    // UX3: the questions are reviewed first. // COPY: needs approval
    likelyBody:
      "Up to 10 questions people often ask. Look them over, then see which answers to check.",
    advanced: "My test questions",
    viewerNote: "Only editors can run tests.",
  },
  starter: "Starter reply: no AI used.",
  workingCopy: "Test only: uses your draft changes. People don't see this.",
} as const;

/** Stage 6: sources paused at $0. */
export const PAUSED_COPY = {
  // COPY: needs approval
  site: "Paused: out of credits. Reading this website will resume after Ally adds credits.",
  // COPY: needs approval
  document: "Paused: out of credits. It will be read after Ally adds credits.",
  // COPY: needs approval
  contact: "Contact Ally to add credits.",
} as const;

/** Go live and the access list (D4): who may chat comes only from "Who may chat". */
export const GO_LIVE_ACCESS_COPY = {
  // COPY: needs approval
  nobodyYet: "Nobody can chat yet: add people under Who can use it.",
} as const;

/**
 * Why a source is paused, as ally-be names it (`CreditPauseKind`): out of credits, usage tracking
 * being off (resumes by itself; never "contact Ally for credits"), no billing account, or credits
 * that could not be checked.
 */
export type PausedKind = "out_of_credits" | "feed_off" | "no_payer" | "ledger_unavailable";

/** The text per reason (PAUSED_COPY stays the out-of-credits wording). */
export const PAUSED_REASON_COPY: Record<
  PausedKind,
  { site: string; document: string; note: string | null }
> = {
  out_of_credits: {
    site: PAUSED_COPY.site,
    document: PAUSED_COPY.document,
    note: PAUSED_COPY.contact,
  },
  feed_off: {
    // COPY: needs approval
    site: "Paused: usage tracking is temporarily unavailable. Reading this website will resume automatically.",
    // COPY: needs approval
    document: "Paused: usage tracking is temporarily unavailable. It will be read automatically.",
    // COPY: needs approval
    note: "Usage tracking is temporarily unavailable. Paused sources resume automatically; nothing to do.",
  },
  no_payer: {
    // COPY: needs approval
    site: "Paused: this good bot has no billing account yet. Reading this website will resume once it has one.",
    // COPY: needs approval
    document: "Paused: this good bot has no billing account yet. It will be read once it has one.",
    // COPY: needs approval
    note: "This good bot has no billing account yet. Contact Ally to set one up.",
  },
  ledger_unavailable: {
    // COPY: needs approval
    site: "Paused: credits could not be checked just now. Reading this website will resume automatically.",
    // COPY: needs approval
    document: "Paused: credits could not be checked just now. It will be read automatically.",
    note: null,
  },
};

const PAUSED_PATTERNS: [RegExp, PausedKind][] = [
  [/^paused: out of credits/i, "out_of_credits"],
  [/^paused: usage tracking/i, "feed_off"],
  [/^paused: this chatbot has no billing account/i, "no_payer"],
  [/^paused: credits could not be checked/i, "ledger_unavailable"],
];

/** The reason a document's status message (set by ally-be while indexing waits) names, or null. */
export const pausedKindOf = (message: string | null | undefined): PausedKind | null =>
  PAUSED_PATTERNS.find(([pattern]) => pattern.test(message ?? ""))?.[1] ?? null;

/** The document status message the backend sets while indexing waits (any credits reason). */
export const isPausedMessage = (message: string | null | undefined): boolean =>
  pausedKindOf(message) !== null;

/**
 * UX2 (Shehbaz, 27 Nov): after an example is chosen, read the website or documents first, then ask
 * only what they don't answer. Every line is new wording (TEXTS-UX2.md). // COPY: needs approval
 */
export const READ_FIRST_COPY = {
  read: {
    title: "What should it read about you?",
    lede: "Add your website or a document. We read it, fill in what we can, and only ask you what's missing.",
    websiteLabel: "Your website",
    websitePlaceholder: "yourorganisation.org",
    readIt: "Read it",
    filesTitle: "Add a PDF or Word file",
    filesHint:
      "A leaflet, a handbook or a list of services. Up to 50 MB each. Hindi and other languages are fine.",
    chooseFile: "Choose a file",
    readingSite: "Reading {domain}… {n} pages so far",
    readSite: "Read {n} pages from {domain}",
    siteFailed: "Couldn't read {domain}. You can add a document instead.",
    readingFile: "Reading…",
    readFile: "Read",
    fileFailed: "Couldn't read it. Try a Word file, or skip it for now.",
    learned: "{n} things learned so far",
    learnedOne: "1 thing learned so far",
    next: "Next: check what we found",
    nextWhileReading: "Next: check what we found so far",
    none: "I don't have a website or document",
    back: "Back to the examples",
  },
  found: {
    looking: "Looking for your answers in what we read…",
    titleSome: "We found {found} answers. {missing} still needed.",
    titleAll: "We found all {found} answers. Check them.",
    titleNone: "A few questions about you",
    lede: "Check what we found and fill in the rest. You can skip any question and change everything later.",
    name: "What's your organisation called?",
    missing: "Still needed",
    foundHeading: "Found in what it read",
    from: "From {title}",
    changed: "Changed by you",
    skipNote:
      "Skip any you're not sure about. We'll put in a sample you replace before turning it on.",
    setUp: "Set it up",
    settingUp: "Setting it up…",
    back: "Back",
  },
} as const;
