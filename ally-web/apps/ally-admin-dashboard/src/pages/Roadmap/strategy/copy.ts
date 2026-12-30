import type {
  StrategyBudgetLevel,
  StrategyElementStatus,
  StrategyIssueSeverity,
  StrategyQuestionFormat,
  StrategyTargetOrgType,
  StrategyTargetRegion,
  StrategyTargetSize,
  StrategyTargetTrains,
} from "@types";

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

/**
 * All Roadmap → Strategy copy. Sentence case, verb-first buttons, plain words; no "successfully",
 * "please" or exclamation marks. "Spending limit", never "budget cap". Local to the page, like
 * `pages/PmAgent/copy.ts`.
 */
export const copy = {
  title: "Strategy",
  tabLabel: "Strategy",
  subtitle:
    "Ally's product strategy. An agent researches the product, writes the strategy and keeps it current from your answers.",
  tabBadgeLabel: (n: number) => `Strategy, ${plural(n, "item")} for you to look at`,
  loading: "Loading the strategy",
  viewSwitcher: "Strategy views",
  views: {
    questions: "Questions",
    strategy: "Strategy",
    targets: "Targets",
    settings: "Settings",
  },

  questions: {
    feedLabel: "Questions for you",
    slot: (n: number) => `Question ${n}`,
    why: "Why I'm asking",
    insight: {
      heading: "Worth knowing",
      more: "Tell me more",
      less: "Show less",
      general: "General knowledge, not drawn from Ally's own data.",
      sources: "From",
      kind: {
        ai: "AI",
        technology: "Technology",
        product: "Product",
        ux: "UX",
        strategy: "Strategy",
        principle: "Principle",
        ally: "Ally",
        users: "Ally's users",
        market: "Market",
      } as Record<string, string>,
    },
    affects: "Affects",
    evidence: "Evidence",
    submit: "Submit",
    somethingElse: "Something else",
    somethingElseLabel: "Your answer",
    somethingElsePlaceholder: "Say it in your own words",
    somethingElseEmpty: "Write your answer first.",
    somethingElseTooLong: (max: number) => `Keep it under ${max.toLocaleString()} characters.`,
    charactersLeft: (n: number) => `${n.toLocaleString()} characters left`,
    sendAnswer: "Send answer",
    cancel: "Cancel",
    notSure: "Not sure",
    notSureTip:
      "The agent researches this and brings the question back later, with evidence or as a smaller question.",
    skip: "Skip",
    skipTip:
      "Moves this topic down for a while. The agent also learns from what you skip, so it asks better questions.",
    contrarian: "Against the grain",
    contrarianTip:
      "This option deliberately goes against the agent's own framing, so the options don't steer you.",
    howSure: "How sure are you?",
    howSureValue: (n: number) => `${n}% sure`,
    or: "or",
    pickHint: (max?: number) => (max ? `Pick up to ${max}.` : "Pick all that apply."),
    rankHint: "Put these in order, most important first.",
    moveUp: (label: string) => `Move "${label}" up`,
    moveDown: (label: string) => `Move "${label}" down`,
    scaleHint: "Choose a point on the scale.",
    allocateHint: "Spread 100 points across the options to show how much each one matters.",
    allocatePoints: (label: string) => `Points for ${label}`,
    allocateTotal: (n: number) => `${n} of 100 placed`,
    allocateLeft: (n: number) =>
      n > 0 ? `${n} left to place` : n < 0 ? `${-n} too many` : "All 100 placed",
    keyboardHint: (n: number) => `With a card focused, press 1 to ${n} to choose.`,
    errors: {
      pickOne: "Pick an option first.",
      pickSeveral: "Pick at least one option.",
      tooMany: (max: number) => `Pick at most ${max}.`,
      rank: "Put every option in order.",
      scale: "Choose a point on the scale.",
      allocate: "The points must add up to 100.",
      allocateNegative: "Points can't be below zero.",
    },
    sending: "Saving your answer",
    conflict: "That question changed before your answer arrived. The list is up to date now.",
    failed: "Your answer wasn't saved. Try again.",
    invalid: "That answer doesn't fit this question.",
    origin: {
      issue: "Fixes a weak spot",
      unknown: "Fills a gap",
      low_confidence: "Checks a guess",
      recheck: "Still true?",
      drift: "Reality moved",
      comment: "From your comment",
      structure: "Structure change",
      not_sure_followup: "Follow-up",
      roadmap_goals: "Roadmap goals",
      product_hub: "Product Hub idea",
    } as Record<string, string>,
    format: {
      pick_one: "Pick one",
      pick_several: "Pick several",
      rank: "Rank",
      this_vs_that: "This or that",
      scale: "Scale",
      allocate: "Share 100 points",
      yes_no: "Yes or no",
    } as Record<StrategyQuestionFormat, string>,
  },

  status: {
    label: "Agent status",
    budget: {
      normal: "Spending is within the limit.",
      degraded:
        "Close to the spending limit: background research is paused and cheaper models are in use.",
      exhausted:
        "Spending limit reached: the agent makes no more AI calls this month. Your answers are saved and applied when there is room again.",
    } as Record<StrategyBudgetLevel, string>,
    budgetTag: {
      normal: "Normal",
      degraded: "Near the limit",
      exhausted: "Limit reached",
    } as Record<StrategyBudgetLevel, string>,
    pausedTag: "Paused",
    queued: (n: number) => `${plural(n, "answer")} waiting to be applied`,
    paused:
      "Paused. Your answers are saved, and nothing new runs until you turn the agent back on.",
    deepPass: (done: number, every: number) =>
      `${done} of ${every} answers before the next full review`,
    deepPassTip:
      "After every few answers the agent reviews the whole strategy, checks it against what makes a strategy good and rebuilds the questions.",
    working: (kind: string) => `Working now: ${kind}`,
    runKind: {
      discovery: "first read of the product",
      fast: "applying your answer",
      deep: "full review",
      drift: "drift check",
      lessons: "learning how you like to be asked",
      digest: "weekly email",
      themes: "roleplay themes",
      targets_sort: "sorting target organisations",
      targets_research: "researching target organisations",
    } as Record<string, string>,
    bench: (n: number) => `${plural(n, "question")} on the bench`,
    benchTip: "Ranked questions waiting behind these. Answering one refills its slot from here.",
    refresh: "Refresh questions",
    refreshing: "Refreshing",
    refreshTip:
      "Asks the agent for a full review now: it rechecks the strategy and rebuilds the questions. One review never spends more than 3% of the monthly limit.",
    refreshQueued: "The agent is reviewing the strategy. New questions arrive when it's done.",
    refreshNotQueued: (reason?: string) => {
      switch (reason) {
        case "already_running":
          return "A review is already going.";
        case "budget_exhausted":
          return "The spending limit is reached, so a review can't run this month.";
        case "paused":
          return "The agent is paused. Turn it back on in Settings first.";
        default:
          return reason || "The agent didn't start a review.";
      }
    },
    refreshFailed: "The review didn't start. Try again.",
  },

  discovery: {
    not_started: {
      title: "The agent hasn't started reading yet",
      body: "Before it asks you anything, the agent reads the product: the Product Manual, the code, analytics, the roadmap and more. It never asks what it can look up, so questions appear here only after that first read.",
    },
    running: {
      title: "The agent is reading the product",
      body: "It reads the Product Manual, the code, analytics, the roadmap and more before it asks you anything, so it never asks what it could look up. This can take a while. Questions appear here when it's done.",
    },
    failed: {
      title: "The agent's first read of the product stopped",
      body: "Recent runs in Settings say why. The agent tries again on its next scheduled run.",
    },
  },
  emptyFeed: "No questions yet — the agent is still researching.",
  emptyFeedExhausted:
    "No new questions this month: the spending limit is reached. Raise it in Settings, or questions return next month.",
  emptyFeedPaused: "No questions while the agent is paused. Turn it back on in Settings.",
  stateFailed: "The questions didn't load. They try again every 30 seconds.",
  openSettings: "Open settings",

  document: {
    heading: "The strategy",
    empty: "No strategy yet. The agent writes the first version once it has read the product.",
    emptyOwner:
      "No strategy yet. The agent writes the first version once it has read the product; its questions appear under Questions.",
    loadFailed: "The strategy didn't load.",
    retry: "Try again",
    readOnly:
      "You can read the strategy. Only its owner answers the agent's questions, edits it and comments.",
    version: (v: number, date: string) => `Version ${v} · ${date}`,
    score: "Strategy score",
    scoreTip:
      "How well the strategy holds up against what makes a strategy good, scored from 0 to 100 by an independent critic on another AI provider.",
    scoreOf: (n: number) => `${Math.round(n)} / 100`,
    noScore: "Not scored yet",
    trend: "Score by version",
    trendPoint: (v: number, score: number | null) =>
      `Version ${v}: ${score === null ? "not scored" : Math.round(score)}`,
    status: { unknown: "Open question", hypothesis: "Hypothesis", decided: "Decided" } as Record<
      StrategyElementStatus,
      string
    >,
    statusTip:
      "Decided: settled by your answers or edits. Hypothesis: the agent's best guess from evidence, not yet confirmed. Open question: not known yet.",
    confidence: (pct: number) => `${pct}% confidence`,
    answers: (n: number) => plural(n, "answer"),
    edits: (n: number) => plural(n, "edit"),
    source: (i: number) => `Source ${i}`,
    changedBanner: (n: number) =>
      `${plural(n, "section")} changed since you last looked. They're marked below.`,
    changedTag: "Changed since you last looked",
    noElements: "Nothing here yet.",
    openIssues: "Open issues",
    openIssuesTip:
      "Weak spots the critic found: gaps, conflicts and unchecked assumptions. The agent asks questions to resolve them.",
    noIssues: "No open issues.",
    severity: { low: "Low", medium: "Medium", high: "High" } as Record<
      StrategyIssueSeverity,
      string
    >,
    whatChanged: "What changed in this version",
    edit: "Edit",
    remove: "Remove",
    removeTitle: "Remove this statement?",
    removeNote:
      "It leaves the strategy now. It stays under Removed statements, where you can put it back.",
    removeSaved: "Removed from the strategy.",
    editLabel: (title: string) => `Edit statement in ${title}`,
    addStatement: "Add statement",
    addLabel: (title: string) => `New statement for ${title}`,
    comment: "Comment",
    commentLabel: (title: string) => `Comment on ${title}`,
    editTip: "Your edit counts as a decision: the agent treats it the same as an answer.",
    commentTip: "The agent turns your comment into a question for you or a fix to the strategy.",
    save: "Save",
    send: "Send",
    cancel: "Cancel",
    emptyText: "Write something first.",
    tooLong: (max: number) => `Keep it under ${max.toLocaleString()} characters.`,
    editSaved: "Saved. The agent applies your edit on its next pass.",
    commentSaved: "Comment sent. The agent turns it into a question or a fix.",
    saveFailed: "That didn't save. Try again.",
  },

  removed: {
    heading: (n: number) => `Removed statements (${n})`,
    from: (section: string, date: string) => `From ${section}, removed ${date}`,
    restore: "Put back",
    restored: "Back in the strategy.",
  },

  history: {
    heading: "Version history",
    only: "There's only one version so far.",
    compare: "Compare versions",
    from: "From",
    to: "To",
    versionOption: (v: number, date: string) => `Version ${v} (${date})`,
    loading: "Loading the versions",
    failed: "These versions didn't load.",
    same: "Pick two different versions to compare.",
    noChanges: "No changes listed.",
    score: (score: number | null) => (score === null ? "not scored" : `score ${Math.round(score)}`),
  },

  evidence: {
    title: "Evidence",
    open: (label: string) => `Open evidence: ${label}`,
    loading: "Loading the evidence",
    failed: "This evidence didn't load.",
    claim: "Claim",
    excerpt: "Excerpt",
    source: "Source",
    observed: "Seen",
    confidenceLabel: "Confidence",
    confidence: (pct: number) => `${pct}%`,
    close: "Close",
  },

  targets: {
    heading: "Target organisations",
    intro:
      "The organisations you want as Ally's clients. The agent sorts them into segments, suggests which segment to go after first and researches the best fits on the web. The strategy uses all of it.",
    loading: "Loading the target list",
    summaryFailed: "The target list didn't load.",
    retry: "Try again",
    emptyTitle: "No list yet",
    emptyBody:
      "Upload a CSV of organisations you'd like as clients, one row each. The agent sorts every row into a segment for a few dollars, then researches the segment you pick.",
    emptyColumns:
      "It needs a column with the organisation's name. Website and country help. Columns about people, such as contact names or emails, are dropped and never stored.",

    upload: "Upload CSV",
    uploadAnother: "Upload another CSV",
    uploadTip:
      "Rows that match an organisation already on the list fill in its gaps instead of adding a duplicate.",
    fileLabel: "CSV file of organisations",
    tooBig: "That file is over 5 MB. Split it into smaller files.",
    notCsv: "Choose a .csv file.",
    checking: "Checking the file",
    previewTitle: (fileName: string) => `Check ${fileName} before adding it`,
    previewRows: (rows: number, add: number, merge: number, skip: number) =>
      `${plural(rows, "row")}: ${add.toLocaleString()} to add, ${merge.toLocaleString()} already on the list, ${skip.toLocaleString()} skipped`,
    nameColumn: "Name column",
    websiteColumn: "Website column",
    countryColumn: "Country column",
    notFound: "not found",
    keptColumns: "Other columns kept",
    none: "None",
    droppedColumns: "Dropped",
    droppedNote: "Columns about people are dropped and never stored.",
    noDropped: "No columns about people were found.",
    confirm: "Add to the list",
    adding: "Adding",
    cancel: "Cancel",
    added: (n: number) =>
      `Added ${plural(n, "organisation")}. The agent starts sorting them in a moment.`,
    addedNotSorting: (n: number, reason: string) =>
      `Added ${plural(n, "organisation")}. Sorting hasn't started yet: ${reason}`,
    uploadFailed: "That file didn't upload. Try again.",

    totals: (total: number, sorted: number, researched: number) =>
      `${plural(total, "organisation")} on the list · ${sorted.toLocaleString()} sorted · ${researched.toLocaleString()} researched`,
    run: {
      targets_sort: "Sorting the list into segments",
      targets_research: "Researching organisations in your focus",
    } as Record<string, string>,
    runWaiting: "Waiting to start",
    lastImport: (file: string, date: string, added: number, merged: number, skipped: number) =>
      `Last upload: ${file} on ${date}. ${added.toLocaleString()} added, ${merged.toLocaleString()} merged, ${skipped.toLocaleString()} skipped.`,
    lastRunStopped: (kind: string, why: string) => `The last ${kind} stopped: ${why}`,
    lastRunBudget: "it reached the spending limit.",
    lastRunFailed: "something went wrong. It tries again later.",

    segments: "Segments",
    segmentsTip:
      "How the agent sorted the list, from what's in your file. Organisations not sorted yet aren't counted.",
    byType: "By type",
    byRegion: "By region",
    byTrains: "Trains counsellors or volunteers",
    noSegments: "Segments appear once sorting finishes.",
    segmentCount: (label: string, n: number) => `${label}: ${n.toLocaleString()}`,
    orgType: {
      crisis_line: "Crisis lines and helplines",
      counselling: "Counselling services",
      peer_support: "Peer support",
      community: "Community mental health",
      training: "Training providers",
      advocacy: "Advocacy and awareness",
      research: "Research",
      funder: "Funders",
      network: "Networks and federations",
      other: "Other",
    } as Record<StrategyTargetOrgType, string>,
    region: {
      africa: "Africa",
      south_asia: "South Asia",
      asia_pacific: "Asia Pacific",
      europe: "Europe",
      latin_america: "Latin America",
      middle_east: "Middle East",
      north_america: "North America",
      global: "Global",
      unknown: "Not known",
    } as Record<StrategyTargetRegion, string>,
    size: {
      small: "Small",
      medium: "Medium",
      large: "Large",
      unknown: "Not known",
    } as Record<StrategyTargetSize, string>,
    trains: { yes: "Yes", no: "No", unknown: "Not known" } as Record<StrategyTargetTrains, string>,

    focus: "Focus",
    focusTip:
      "Only organisations in the focus segment are researched on the web, one segment at a time. Pick at least one of type, region or whether they train counsellors, and leave the others on Any.",
    focusNone: "No focus yet. Pick a segment to start web research.",
    focusPickOne: "Pick a type, a region or whether they train counsellors to save a focus.",
    focusNow: (label: string, n: number) => `Researching ${label} (${plural(n, "organisation")})`,
    focusAll: "every organisation",
    trainsYes: "trains counsellors or volunteers",
    trainsNo: "doesn't train counsellors",
    trainsUnknown: "training not known",
    typeLabel: "Type",
    regionLabel: "Region",
    trainsLabel: "Trains counsellors or volunteers",
    any: "Any",
    saveFocus: "Save focus",
    clearFocus: "Stop researching",
    focusSaved: "Focus saved.",
    focusCleared: "Research stopped. The list stays.",
    focusFailed: "The focus didn't save. Try again.",
    suggestion: "The agent suggests",
    suggestionCount: (n: number) => `${plural(n, "organisation")} on your list`,
    useSuggestion: "Use this focus",

    research: "Web research",
    researchTip:
      "Each organisation researched costs roughly $0.10 to $0.30. Research stops for the month when it reaches its share of the spending limit, which you set in Settings.",
    researchSpend: (spent: string, cap: string) => `${spent} of ${cap} used this month`,
    researchProgress: (done: number, total: number) =>
      `${done.toLocaleString()} of ${total.toLocaleString()} in your focus researched`,
    researchUnavailable:
      "Web research needs an Anthropic key on the server. Sorting and segments still work.",
    researchNow: "Research next batch",
    researchNowTip:
      "Researches the next organisations in your focus now, instead of waiting for the hourly run.",
    needsFocus: "Pick a focus first.",
    researchQueued: "Research started. Results appear here as they come in.",
    researchNotQueued: (reason: string) => `Research didn't start: ${reason}`,
    researchFailed: "Research didn't start. Try again.",

    table: "Organisations",
    search: "Search by name",
    researchedLabel: "Research",
    researchedYes: "Researched",
    researchedNo: "Not researched yet",
    inFocusOnly: "Only the focus segment",
    sortLabel: "Sort by",
    sortFit: "Best fit first",
    sortName: "Name (A to Z)",
    colName: "Organisation",
    colCountry: "Country",
    colType: "Type",
    colRegion: "Region",
    colFit: "Fit",
    colContact: "Known contact",
    colContactTip:
      "Someone on the team already has a contact there, from Contacts. Only people with Contacts access see this.",
    fitScore: (n: number) => `${n} / 100`,
    notResearched: "Not researched",
    notFoundOnWeb: "Too little found",
    researchError: "Couldn't research",
    inFocusTag: "In focus",
    contactYes: "Yes",
    details: "Why",
    detailsLabel: (name: string) => `Why ${name} fits`,
    hideDetails: "Hide",
    hideDetailsLabel: (name: string) => `Hide notes for ${name}`,
    sources: "Sources",
    noNote: "No notes yet.",
    website: (name: string) => `${name} website (opens in a new tab)`,
    noMatches: "No organisations match these filters.",
    listFailed: "The list didn't load.",
    showing: (from: number, to: number, total: number) =>
      `${from.toLocaleString()} to ${to.toLocaleString()} of ${total.toLocaleString()}`,
    prev: "Previous page",
    next: "Next page",

    remove: "Remove the list",
    removeTitle: "Remove the whole list?",
    removeBody: (n: number) =>
      `This removes all ${plural(n, "organisation")}, their research and your focus. Anything the strategy already learned from them stays.`,
    removed: "The list was removed.",
    removeFailed: "The list wasn't removed. Try again.",
  },

  settings: {
    spending: "Spending",
    spendingLimit: "Spending limit",
    spendingLimitHelper: "In US dollars a month, from $1 to $5,000.",
    spendingLimitTip:
      "The most the agent may spend on AI in a calendar month (India time). It never goes over: at 80% background research stops and cheaper models are used; at 100% it stops until next month.",
    invalidLimit: "Enter an amount from $1 to $5,000.",
    researchShare: "Share for researching target organisations (%)",
    researchShareHelper: (usd: string, limit: string) => `${usd} of the ${limit} monthly limit`,
    researchShareTip:
      "The most of the spending limit that web research on your target organisations may use each month, from 0% to 50%. It comes out of the same limit, not on top of it.",
    invalidShare: "Enter a whole number from 0 to 50.",
    meterLabel: (spent: string, reserved: string, limit: string) =>
      `${spent} spent and ${reserved} reserved of ${limit}`,
    spent: (x: string) => `${x} spent`,
    reserved: (x: string) => `${x} reserved for work in progress`,
    ofLimit: (x: string) => `of ${x}`,
    forecast: (x: string) => `Forecast for the month: ${x}`,
    costPerAnswer: (x: string) => `${x} per answered question`,
    noCostPerAnswer: "No answered questions yet this month.",
    approximate: "Approximate: some costs are estimates until the provider reports them.",
    month: (start: string, end: string) => `This month: ${start} to ${end}`,
    models: "Model per role",
    modelsTip:
      "Which AI model does each job. Automatic uses the default for the role and drops to a cheaper model near the spending limit.",
    automatic: (tier: "fast" | "reasoning") =>
      `Automatic (${tier === "fast" ? "fastest model" : "strongest model"})`,
    schedule: "Schedule",
    answersPerDeepPass: "Answers before a full review",
    answersPerDeepPassTip:
      "After this many answers the agent reviews the whole strategy and rebuilds the questions. It also reviews every night.",
    nightlyHour: "Nightly review (hour, India time)",
    driftWeekday: "Weekly drift check",
    driftWeekdayTip:
      "Each week the agent rereads releases, the manual, metrics and the roadmap to spot where reality has moved away from the strategy.",
    digestWeekday: "Weekly email day",
    digestHour: "Weekly email (hour, India time)",
    digestTip:
      "One email a week: what changed, the score, spending so far and the most important open questions.",
    recheckDays: "Ask again about decisions after (days)",
    recheckDaysTip:
      'Each decided part of the strategy comes back as a "Still true?" question after this many days.',
    weekdays: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    hour: (h: number) => `${String(h).padStart(2, "0")}:00`,
    running: "Agent running",
    runningTip:
      "Off pauses all of the agent's work, including the nightly review and the weekly email. Your answers are still saved.",
    on: "On",
    off: "Off",
    save: "Save settings",
    saved: "Settings saved.",
    pausedNow: "The agent is paused.",
    resumedNow: "The agent is running again.",
    saveFailed: "Settings weren't saved. Try again.",
    loadFailed: "Settings didn't load.",
    wholeNumber: (min: number, max: number) => `Enter a whole number from ${min} to ${max}.`,
    runs: "Recent runs",
    noRuns: "No runs yet.",
    runsFailed: "Recent runs didn't load.",
    runLine: (kind: string, trigger: string) => `${kind} · ${trigger}`,
    runTrigger: {
      toggle: "first switch-on",
      answer: "after an answer",
      edit: "after an edit",
      comment: "after a comment",
      schedule: "scheduled",
      manual: "Refresh questions",
    } as Record<string, string>,
    runStatus: {
      pending: "Waiting",
      running: "Running",
      done: "Done",
      failed: "Failed",
      abandoned: "Stopped",
      budget: "Stopped at the spending limit",
    } as Record<string, string>,
    runSpent: (x: string) => `${x} spent`,
  },
};
