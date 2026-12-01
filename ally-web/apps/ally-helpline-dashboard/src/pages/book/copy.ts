/**
 * Every reader-facing string in the Handbook, in one place.
 *
 * Words come from plans/book-ai/PLAN.md §11 (and §9 where a screen is specified).
 * English only in v1, so this is a plain module rather than i18n keys; moving it
 * into the locale files later is a mechanical change.
 */
// COPY: needs approval — everything in this file.

export const COPY = {
  product: "Handbook",
  skipToContent: "Skip to content",
  browseAll: "Browse the whole handbook",

  // Front door (§9.2)
  frontDoor: {
    audience: "Written for curious people, not just engineers.",
    continueEyebrow: "Continue",
    continueAction: "Continue reading",
    minLeft: (n: number) => `${n} min left`,
    startEyebrow: "New here?",
    startTitle: "Start here",
    startMeta: (count: number, minutes: number) => `${count} chapters · about ${minutes} min`,
    startAction: "Begin the path",
    startContinueAction: "Next on the path",
    startDone: "You've read the whole path",
    browseHeading: "Browse by topic",
    sectionCount: (n: number) => `${n} chapters`,
    sectionProgress: (read: number, total: number) => `${read} of ${total} read`,
    whatsNewHeading: "What's new",
    updatedOn: (date: string) => `Updated ${date}`,
    about: "About this handbook",
  },

  // Reader chrome (§9.3)
  contents: "Contents",
  closeContents: "Close contents",
  aa: "Aa",
  readingSettings: "Reading settings",
  focus: "Focus",
  exitFocus: "Exit focus",
  focusHint: "Focus mode · press Esc or tap the top to exit",
  breadcrumbLabel: "Breadcrumb",
  resumeReading: "Resume reading",
  expandAll: "Expand all",
  collapseAll: "Collapse all",
  previous: "Previous",
  next: "Next",
  positionInSection: (i: number, n: number) => `${i} of ${n}`,
  chapterNav: "Previous and next chapter",

  // Marks (§9.5)
  marks: {
    new: "New",
    updated: "Updated",
    read: "Read",
    legendLink: "What do these marks mean?",
    legendTitle: "What the marks mean",
    legendNew: "New — added recently and not read yet.",
    legendUpdated: "Updated — changed in a meaningful way since you read it.",
    legendRead: "Read — you've finished it.",
    legendNone: "No mark — not read yet.",
    gotIt: "Got it",
  },

  // Chapter (§9.8)
  chapter: {
    inShort: "In short",
    goingDeeper: "Going deeper",
    goingDeeperOptional: "Optional detail",
    viewsDiffer: "Where views differ",
    viewLabels: ["One view", "Another view", "A third view", "A fourth view"],
    keyTakeaways: "Key takeaways",
    upNext: "Up next",
    related: "Related",
    minutes: (n: number) => `${n} min`,
    minRead: (n: number) => `${n} min read`,
    updated: (date: string) => `Updated ${date}`,
    complete: "Chapter complete",
    completeWhere: (i: number, n: number, section: string) => `${i} of ${n} in ${section}`,
    markRead: "Mark as read",
    markUnread: "Mark as unread",
    endOfHandbook: "You've reached the end of the handbook.",
    backToFront: "Back to the front page",
    pathStep: (i: number, n: number) => `Start here path · ${i} of ${n}`,
    pathNext: "Next on the path",
    writtenBy: "Written by Ally AI",
    aboutLink: "About this handbook",
    glossaryMore: "Read more",
    linkToSection: "Link to this section",
    diagramEnlarge: "Enlarge diagram",
    diagramClose: "Close diagram",
    diagramFailed: "This diagram couldn't be drawn. Its description:",
    tableLabel: "Table",
    announce: (title: string) => `Chapter: ${title}`,
  },

  level: {
    beginner: "Beginner",
    intermediate: "Intermediate",
    mixed: "All levels",
  } as const,

  // Updated banner (§9.5)
  updatedBanner: (date: string) => `Updated ${date}`,

  // Progress (§9.10)
  signinNudge: "Your progress is saved on this device.",
  signinAction: "Sign in",
  signinNudgeTail: "to keep it across devices.",
  dismiss: "Dismiss",
  storageUnavailable: "Progress can't be saved in private browsing. You can still read everything.",

  // Search (§9.9)
  search: {
    label: "Search the handbook",
    placeholder: "Search",
    shortcut: "/",
    titles: "Chapters",
    mentionedIn: "Mentioned in",
    searching: "Searching…",
    count: (n: number) => (n === 1 ? "1 result" : `${n} results`),
    none: (term: string) => `No chapters match "${term}".`,
    noneHint: "Try a simpler word, or browse topics:",
    clear: "Clear search",
    failed: "Full-text search isn't available right now. Chapter titles still work.",
  },

  // Aa panel (§9.6)
  settings: {
    presets: "Quick choices",
    presetComfortable: "Comfortable",
    presetComfortableHint: "The defaults",
    presetLarge: "Large print",
    presetLargeHint: "Bigger, clearer letters",
    presetFocus: "Focus",
    presetFocusHint: "Narrow column, essentials only",
    theme: "Theme",
    themeSystem: "Match my device",
    themeLight: "Light",
    themeSepia: "Sepia",
    themeDark: "Dark",
    textSize: "Text size",
    smaller: "Smaller text",
    larger: "Larger text",
    sizeValue: (step: number) => `Size ${step} of 5`,
    font: "Font",
    fontSerif: "Serif",
    fontSans: "Sans",
    fontHyperlegible: "Hyperlegible",
    fontDyslexic: "Dyslexia-friendly",
    depth: "Depth",
    depthEssentials: "Essentials",
    depthEssentialsHint: "Folds away the Going deeper parts",
    depthFull: "Full",
    depthFullHint: "Opens every Going deeper part",
    depthReadingTime: (n: number) => `This chapter: about ${n} min`,
    width: "Page width",
    widthNarrow: "Narrow",
    widthComfortable: "Comfortable",
    widthWide: "Wide",
    spacing: "Line spacing",
    spacingCompact: "Compact",
    spacingComfortable: "Comfortable",
    spacingAiry: "Airy",
    reset: "Reset to defaults",
    close: "Close reading settings",
    help: "What do the marks in Contents mean?",
  },

  // Feedback (§9.12)
  feedback: {
    question: "Was this clear?",
    clear: "Clear",
    unclear: "Unclear",
    report: "Report a problem",
    reportTitle: "What's the problem?",
    kinds: {
      inaccurate: "Something is inaccurate",
      confusing: "It's confusing",
      missing: "Something is missing",
      other: "Something else",
    },
    textLabel: "Tell us more (optional)",
    textHint: "Please don't include personal details.",
    remaining: (n: number) => `${n} characters left`,
    send: "Send",
    cancel: "Cancel",
    thanks: "Thanks — this goes straight to the editor.",
    tooMany: "You've sent a lot of feedback just now. Please try again in a few minutes.",
    failed: "That didn't send. Check your connection and try again.",
    retry: "Try again",
  },

  // States (§9.13)
  states: {
    preparingTitle: "The handbook is being prepared.",
    preparingBody: "Check back soon.",
    loadFailedTitle: "This page didn't load.",
    loadFailedBody: "Check your connection, then try again. Nothing you've read is lost.",
    retry: "Try again",
    notFoundTitle: "We couldn't find that page.",
    notFoundBody: "It may have moved. Search, or browse the topics below.",
    movedHere: "This topic moved here.",
    mergedInto: "This chapter was merged into",
    removed: "The chapter you were looking for was removed. This is the closest topic.",
    unavailable: "This chapter is temporarily unavailable.",
    handbookUpdated: "Handbook updated",
    refresh: "Refresh",
    loading: "Loading",
  },

  section: {
    start: "Start this section",
    continue: "Continue this section",
    done: "You've read every chapter here",
    chapterCount: (n: number) => (n === 1 ? "1 chapter" : `${n} chapters`),
    metaDescription: (title: string, n: number) =>
      `${title}: ${n === 1 ? "1 chapter" : `${n} chapters`} in plain language, in reading order.`,
  },

  about: {
    title: "About this handbook",
    whatTitle: "What this is",
    howTitle: "How it's written",
    how: 'Ally AI writes this handbook from a curated set of expert documents. It explains ideas in plain words and never quotes or names the documents. When experts disagree, the chapter says so in a "Where views differ" section instead of picking a side.',
    updatesTitle: "How it's kept up to date",
    updates: (date: string) =>
      `When new material is added, only the chapters it touches are rewritten. Each chapter shows when it last changed in a meaningful way. This edition was published ${date}.`,
    mistakesTitle: "Spotted a mistake?",
    mistakes:
      'At the end of every chapter, choose "Report a problem". It goes straight to the editor. You don\'t need an account.',
    privacyTitle: "Your reading stays on your device",
    privacy:
      "What you've read and your reading settings are kept in this browser only. They aren't sent to us.",
  },
} as const;
