import type { PmCardCategory, PmReasonChip, PmRiskLevel } from "@types";

/**
 * All PM Agent surface copy. Sentence case, verb-first buttons, plain words; no "successfully",
 * "please" or exclamation marks. Local to the page (the sidebar label lives in `en.pmAgent`).
 */
export const copy = {
  title: "PM Agent",
  subtitle:
    "An AI product manager that proposes a few ideas a day. Each one goes straight onto the Roadmap, marked PM Agent; here are its questions, anything it couldn't file, and how it runs.",
  /** Shown instead of the decision buttons to someone whose Roadmap role can read but not decide. */
  readOnlyReview: "You can read these. Deciding on a suggestion needs the Idea role or above.",
  /** Shown instead of the agent's controls to someone who is not an Owner. */
  readOnlyAgent: "Only a Roadmap Owner can turn the agent on or off or change how it runs.",
  views: { review: "Review", tracking: "Tracking", agent: "Agent" },
  agentBadge: (n: number) => `Agent (${n})`,
  agentBadgeLabel: (n: number) =>
    `Agent, ${n} lesson${n === 1 ? "" : "s"} waiting for you to confirm`,
  viewSwitcher: "PM Agent views",
  today: (toReview: number, needsYou: number) =>
    `Today · ${toReview} to review${needsYou > 0 ? ` · ${needsYou} needs you` : ""}`,
  runNow: "Run now",
  running: "Running",
  runStarted: "The agent started a run.",
  runNotStarted: (reason?: string, retryAt?: string) => {
    const when = retryAt
      ? new Date(retryAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : "";
    switch (reason) {
      case "cooldown":
        return `Run now was used a moment ago. Try again after ${when}.`;
      case "daily_limit":
        return "Run now has been used 3 times today. The agent also runs by itself every day.";
      case "already_running":
        return "A run is already going.";
      case "queue_full":
        return "Enough of its ideas are waiting for review in To build. Review some first.";
      case "budget_exhausted":
        return "This month's budget is used up.";
      case "disabled":
        return "The agent is switched off.";
      case "replaced":
        return "The Product Hub agent does this work now.";
      default:
        return reason || "The agent did not start a run.";
    }
  },

  kind: { recommendation: "Recommendation", question: "Question" },
  category: {
    ui_ux: "UI/UX",
    product: "Product",
    architecture: "Architecture",
    code_health: "Code health",
    infra: "Infra",
    cost: "Cost",
    strategy_content: "Strategy and content",
  } as Record<PmCardCategory, string>,
  size: { S: "Small", M: "Medium" } as Record<string, string>,
  risk: { low: "Low risk", medium: "Medium risk", high: "High risk" } as Record<
    PmRiskLevel,
    string
  >,
  riskMark: { low: "▽", medium: "◇", high: "△" } as Record<PmRiskLevel, string>,

  queueLabel: "Cards to review",
  positionOf: (n: number, m: number) => `${n} of ${m}`,
  decidedCount: (x: number) => `${x} decided`,
  focus: "Focus",
  exitFocus: "Exit focus",
  focusTip: "Hide the queue and enlarge the card. Press Z to toggle, Esc to exit.",
  needsYouTag: "Needs you",
  prev: "Previous card",
  next: "Next card",

  why: "Why",
  change: "Change",
  impact: (name: string, direction: string) => `Impact to watch: ${name} (${direction})`,
  directions: { up: "should rise", down: "should fall" } as Record<string, string>,
  fullPlan: "Full plan",
  evidence: (n?: number) => (n === undefined ? "Evidence" : `Evidence (${n})`),
  planSections: {
    problem: "Problem",
    steps: "Steps",
    files: "Files",
    acceptanceCriteria: "Acceptance criteria",
    testPlan: "Test plan",
    defaultsChosen: "Defaults chosen",
    alternativesDropped: "Alternatives dropped",
    rollback: "Rollback",
    risk: "Risk",
    repos: "Repos",
  },
  evidenceLoading: "Loading evidence",
  evidenceNone: "No evidence items are attached to this card.",
  evidenceFailed: "Couldn't load the evidence.",
  evidenceFresh: (when: string) => `Data from ${when}`,
  evidenceStale: (when: string) => `Data from ${when}. It may be out of date.`,
  reviewedByCritic: "Plan checked by the quality gate",

  accept: "Accept and add to roadmap",
  filesToRoadmap: "Goes on the roadmap as posted by Product Manager Agent",
  notFileable: "Written before roadmap filing, so it can't be added. Reject it or give feedback.",
  reject: "Reject",
  feedback: "Give feedback",

  roadmapEntry: "Roadmap entry",
  roadmapEntryTip:
    "Accepting adds exactly this text to the roadmap. The agent checked it against the roadmap's filing checklist.",
  roadmapGoal: (goal: string) => `Goal: ${goal}`,
  roadmapEffort: (effort: string) => `Size: ${effort.toUpperCase()}`,
  readinessMet: "Meets the roadmap's filing checklist",

  acceptedToast: (title: string) => `Accepted: ${title}. Adding it to the roadmap.`,
  undo: "Undo",
  undone: "Accept undone. The card is back in your queue.",
  undoTooLate: "Too late to undo. It's being added to the roadmap.",
  rejectedToast: (title: string) => `Rejected: ${title}`,
  reasonPrompt: "Tell the agent why (optional)",
  reasonSaved: "Reason saved.",
  reasonFailed: "Couldn't save the reason.",
  reasons: {
    not_priority: "Not a priority",
    already_planned: "Already planned",
    wrong_idea: "Wrong idea",
    too_risky: "Too risky",
    other: "Other",
  } as Record<PmReasonChip, string>,
  decideFailed: "Couldn't save that decision. The card is back in your queue.",
  conflict: "Someone else already decided this card. The list is refreshing.",

  feedbackTitle: "Give feedback",
  feedbackHelp: "This card closes. A revised card will replace it.",
  feedbackLabel: "What should change?",
  feedbackPlaceholder: "Say what to change, in a sentence or two",
  feedbackEmpty: "Write what should change before sending.",
  feedbackChips: ["Smaller scope", "Different approach", "Needs more evidence", "Wrong audience"],
  feedbackSend: "Send",
  feedbackSendNow: "Send and revise now",
  feedbackSendNowTip:
    "Runs the revision straight away instead of at the next scheduled run. Uses budget.",
  feedbackCancel: "Cancel",
  feedbackSent: "Feedback sent. A revised card will replace this one.",
  feedbackSentNow: "Feedback sent. The agent is revising the card now.",

  questionAsking: "Why I'm asking",
  questionUsedFor: "Used for",
  suggested: "Suggested",
  suggestedTip: "The agent's pick, based on what it knows so far.",
  somethingElse: "Something else",
  somethingElseLabel: "Your answer",
  somethingElsePlaceholder: "Type your own answer",
  somethingElseEmpty: "Write an answer before sending.",
  somethingElseTooLong: (max: number) => `Keep the answer under ${max} characters.`,
  sendAnswer: "Send answer",
  skip: "Skip",
  skipTip: "The agent won't ask this again for 14 days.",
  answeredToast: "Answer saved. The agent will use it from the next run.",
  skippedToast: "Skipped. The agent won't ask again for 14 days.",

  needsYouTitle: "Needs you",
  retry: "Retry",
  fileAnyway: "Add to roadmap anyway",
  filedAnyway: "Adding it to the roadmap anyway.",
  duplicatesLabel: "Possible duplicates already on the roadmap",
  dismiss: "Withdraw",
  dismissTip: "Takes the card back. The agent may propose the idea again.",
  retried: "Trying again to add it to the roadmap.",
  dismissed: "Withdrawn.",
  actionFailed: "Couldn't do that. Try again.",

  setupTitle: "Set up the PM Agent",
  setupBody:
    "Confirm what the agent should focus on, how much it may spend each month, and how many cards it may queue. Its first cards are mostly questions that help it learn your context.",
  setupMandate: "Mandate",
  setupMandateHelp: "What the agent should look for. Edit it any time under Agent.",
  setupBudget: "Monthly budget (USD)",
  setupCap: "Queue cap",
  setupStart: "Turn on the agent",
  setupSaved: "The agent is on. Its first run is scheduled.",
  setupDefaultMandate:
    "Find the changes most likely to help learners and counsellors, using our analytics, code and roadmap. Prefer small, low-risk changes with clear evidence.",

  stateRunning: "The agent is looking at your data. Cards appear here as they pass its checks.",
  stateQueueFull: (n: number) =>
    `${n} of its ideas and questions are waiting for review. The agent pauses until some are reviewed in To build or answered here.`,
  stateCaughtUp: (next: string) => `All caught up. Next run ${next}.`,
  stateCaughtUpNoRun: "All caught up.",
  stateNothingBar: (when: string) => `Reviewed the data${when} and nothing met the bar.`,
  recentRuns: {
    title: "Recent runs",
    empty: "No runs yet.",
    trigger: { scheduled: "Daily run", manual: "Run now", revision: "Revision" } as Record<
      string,
      string
    >,
    cards: (n: number) => `${n} card${n === 1 ? "" : "s"} added`,
    droppedTitle: "Why candidates were dropped",
    lane: (lane: string, n: number) => `${lane.replace(/_/g, " ")}: ${n}`,
  },
  stateDisabled: "The agent is off.",
  stateDisabledBody: "Nothing runs and nothing is spent while it is off.",
  turnOn: "Turn on",
  stateReplaced: "The Product Hub agent does this work now.",
  stateReplacedBody:
    "No new cards come here; any already here can still be decided. To switch back: Product Hub › Settings › Agent.",
  stateBudget: "The monthly budget is used up.",
  stateBudgetBody:
    "Raise it here under Agent, or the total for all agents in Product Hub › Settings › Agent. It resets next month.",
  openSettings: "Open settings",
  runFailedTitle: "The last run failed",
  runFailedBody: "No cards were lost. You can try again.",
  loadError: "Couldn't load the PM Agent.",
  loadErrorCached:
    "Couldn't refresh. You're seeing the last cards that loaded, and actions are off.",
  offline: "You're offline. You're seeing the last cards that loaded, and actions are off.",
  retryLoad: "Try again",
  loading: "Loading cards",
  agentLooking: "Looking at your data",
  noCardSelected: "Pick a card from the queue.",

  keysTitle: "Keyboard shortcuts",
  keysHint: "Press ? for shortcuts",
  keysClose: "Close",
  keys: [
    { keys: ["J", "↓"], label: "Next card" },
    { keys: ["K", "↑"], label: "Previous card" },
    { keys: ["A"], label: "Accept and add to roadmap" },
    { keys: ["R"], label: "Reject" },
    { keys: ["F"], label: "Give feedback" },
    { keys: ["1", "–", "4"], label: "Pick a question option" },
    { keys: ["Z"], label: "Toggle focus" },
    { keys: ["U"], label: "Undo the last accept" },
    { keys: ["Esc"], label: "Close a panel or leave focus" },
    { keys: ["?"], label: "Show this list" },
  ],
  keysTyping: "Shortcuts are off while you type in a field.",

  announce: {
    accepted: (t: string) => `Accepted ${t}. Undo is available for 10 seconds.`,
    rejected: (t: string) => `Rejected ${t}.`,
    feedback: (t: string) => `Sent feedback on ${t}.`,
    answered: (t: string) => `Answered ${t}.`,
    skipped: (t: string) => `Skipped ${t}.`,
    restored: (t: string) => `Couldn't save the decision on ${t}. It is back in the queue.`,
    undone: (t: string) => `Undid the accept on ${t}.`,
    moved: (t: string, n: number, m: number) => `${t}. Card ${n} of ${m}.`,
  },

  tracking: {
    empty: "Nothing accepted yet. Cards you accept show up here as they move through the roadmap.",
    groups: {
      needsYou: "Needs you",
      inProgress: "On the roadmap",
      shipped: "Released",
      other: "Not pursued and other",
    },
    emptyGroup: "Nothing here.",
    /** The stepper's first step; the rest are the Roadmap's own stage words (en.roadmapV2.stages). */
    filingStep: "Filing",
    stepsLabel: "Roadmap progress",
    notPursuing: "Not pursuing",
    notPursuingLabel: "The Roadmap is not pursuing this idea",
    opportunityFallback: "Roadmap idea",
    removedFromRoadmap: (code: string | null) =>
      `${code ?? "The idea"} was removed from the Roadmap.`,
    stepDone: "done",
    stepCurrent: "current step",
    stepNext: "not reached",
    cost: (usd: string) => `Build cost ${usd}`,
    prLink: (n: number) => `PR ${n}`,
    prState: "Open PR",
    loadError: "Couldn't load tracking.",
    noRevert: "",
    impact: {
      label: "Impact",
      notMeasurable: "Impact not measurable",
      notMeasurableTip:
        "The agent couldn't tie this change to a metric it can read, so it won't check the result.",
      baseline: (v: string) => `Baseline ${v}`,
      baselineTip: "The metric over the 14 days before release.",
      verdict: { improved: "Improved", flat: "Flat", worse: "Worse" } as Record<string, string>,
      verdictIcon: { improved: "▲", flat: "■", worse: "▼" } as Record<string, string>,
      checksLabel: "Impact checks",
      pending: (rel: string) => `Due ${rel}`,
      insufficient: "Not enough data to tell",
      unavailable: "Couldn't read this metric",
      measured: (v: string) => v,
      measuredNoValue: "Measured",
      day: (d: number) => `+${d} d`,
      waiting: "Checking 14 and 30 days after release",
    },
  },

  agent: {
    sections: { settings: "Settings", memory: "Memory", history: "History", health: "Health" },
    lessonsEnabled: "Weekly lessons",
    lessonsEnabledTip:
      "Once a week the agent looks back over your decisions and writes down patterns it can use. Off means it stops learning new lessons; active ones stay in use.",
    lessonsWeekday: "Lesson day",
    lessonsWeekdayTip: "The weekday the agent reviews your decisions, in India time.",
    weekdays: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    invalidWeekday: "Pick a day of the week.",
    switcher: "Agent sections",
    enabled: "Agent on",
    enabledTip: "The kill switch. Off means no runs and no spend.",
    ownerOnly: "Only a Roadmap Owner can change these settings.",
    noticesNote:
      "New cards, a card that could not be filed, and proposed lessons are sent to the Roadmap Owners as notices.",
    budget: "Monthly budget (USD)",
    budgetTip:
      "Covers the agent's own analysis. When it is used up the agent stops until next month.",
    budgetMeter: (spent: string, total: string) => `${spent} of ${total} used this month`,
    budgetReserved: (r: string) => `${r} reserved for runs in progress`,
    queueCap: "Queue cap",
    queueCapTip:
      "The most cards the agent keeps open. When the queue is full it stops until you decide on some. 1 to 10.",
    runHour: "Run hour (IST)",
    runHourTip: "The agent runs once a day at this hour, India time.",
    mandate: "Mandate",
    mandateTip: "What the agent should focus on and avoid. It reads this at every run.",
    save: "Save settings",
    saved: "Settings saved.",
    saveFailed: "Couldn't save settings.",
    invalidBudget: "Enter a budget of 0 or more.",
    invalidCap: "Enter a whole number from 1 to 10.",
    invalidHour: "Enter a whole hour from 0 to 23.",
    mandateRequired: "Write a mandate for the agent.",
    memoryIntro:
      "Things the agent has learned from your answers and rejections. Edit or remove any of them.",
    memoryEmpty:
      "The agent hasn't learned anything yet. Answer a question or reject a card to teach it.",
    memoryEdit: "Edit",
    memoryRemove: "Remove",
    memorySave: "Save",
    memoryCancel: "Cancel",
    memoryEmptyValue: "Write the fact before saving.",
    memoryRemoved: "Fact removed.",
    memorySaved: "Fact saved.",
    memoryFailed: "Couldn't update memory.",
    memoryInactive: "Not in use",
    lessonsTitle: "What I've learned",
    lessonsEmpty: "Lessons appear after a few weeks of decisions",
    lessonsIntro:
      "Patterns the agent found in your decisions. Active lessons shape what it proposes.",
    lessonGroups: {
      proposed: "Proposed (needs you)",
      active: "Active",
      expired: "Expired",
    },
    lessonScopeLabel: (scope: string, category?: string) => {
      if (scope === "global") return "All cards";
      const name = (category ?? "").replace(/_/g, " ");
      const kind = scope === "lane" ? "Area" : "Category";
      return name ? `${kind}: ${name}` : kind;
    },
    lessonSupport: (n: number, pct: string) => `Based on ${n} decisions (${pct} consistent)`,
    lessonEvalPassed: (n: number, before: string, after: string) =>
      `Checked against ${n} past decisions: agreement ${before} to ${after}`,
    lessonEvalFailed: (n: number, before: string, after: string) =>
      `Checked against ${n} past decisions: agreement ${before} to ${after}, so it was not activated`,
    lessonEvalNone: "Not checked yet",
    lessonManual: "Edited by you",
    lessonKeep: "Keep",
    lessonKeepTip:
      "Makes this lesson active so the agent follows it. It needs your confirmation because it changes what whole groups of cards the agent proposes, or touches risk or size limits.",
    lessonKeepTipPlain: "Makes this lesson active so the agent follows it.",
    lessonConfirmed: "Lesson kept.",
    lessonConfirmFailed: "Couldn't keep this lesson. It may have changed; reload and try again.",
    lessonEdit: "Edit",
    lessonSave: "Save",
    lessonCancel: "Cancel",
    lessonRemove: "Remove",
    lessonRemoveConfirm: "Remove lesson",
    lessonRemovePrompt: "Remove this lesson? The agent will stop using it.",
    lessonEmptyText: "Write the lesson before saving.",
    lessonSaved: "Lesson saved.",
    lessonRemoved: "Lesson removed.",
    lessonFailed: "Couldn't update the lesson.",
    lessonsRun: "Run now",
    lessonsRunning: "Running",
    lessonsRunTip:
      "Reviews your last 90 days of decisions now instead of waiting for the weekly run. It uses part of the monthly budget.",
    lessonsRunStarted: "The agent started reviewing your decisions.",
    lessonsRunNotStarted: (reason?: string) =>
      reason ? `The review didn't start: ${reason}` : "The review didn't start.",
    lessonsRunFailed: "Couldn't start the review.",
    historyEmpty: "No decided cards yet.",
    historyIntro: "Cards you rejected, answered, skipped or sent feedback on.",
    historyOutcome: {
      rejected: "Rejected",
      feedback_closed: "Feedback sent",
      answered: "Answered",
      skipped: "Skipped",
      expired: "Expired",
    } as Record<string, string>,
    healthTitle: "How the agent is doing",
    healthEmpty: "Not enough decisions yet to show rates.",
    healthLoadError: "Couldn't load health.",
    metrics: {
      acceptRate7d: "Accept rate, 7 days",
      acceptRate30d: "Accept rate, 30 days",
      shippedRate: "Released rate",
      costPerAcceptedCardUsd: "Cost per accepted card",
      repeatedRejectionRate: "Repeated rejection rate",
      impactMeasuredCount: "Changes with measured impact",
      impactImprovedRate: "Changes that improved their metric",
      activeLessons: "Active lessons",
      proposedLessons: "Lessons waiting for you",
      lessonAgreementDelta: "Lessons effect on agreement",
    },
    metricTips: {
      acceptRate7d: "Share of decided cards you accepted in the last 7 days.",
      acceptRate30d: "Share of decided cards you accepted in the last 30 days.",
      shippedRate: "Share of accepted cards that reached production.",
      costPerAcceptedCardUsd: "Agent spend divided by cards you accepted.",
      repeatedRejectionRate:
        "Share of rejections on ideas close to ones you rejected before. Lower is better.",
      impactMeasuredCount:
        "Released changes whose metric the agent has read at least once after release.",
      impactImprovedRate: "Share of measured changes whose metric moved the right way.",
      activeLessons: "Lessons the agent is following now.",
      proposedLessons: "Lessons that need your confirmation before the agent follows them.",
      lessonAgreementDelta:
        "Average change in how often the agent's review agrees with your real decisions, from adding lessons. Above zero is better.",
    },
    spendByLane: "Spend by area",
    loadError: "Couldn't load settings.",
  },
  never: "never",
  justNow: "just now",
};
