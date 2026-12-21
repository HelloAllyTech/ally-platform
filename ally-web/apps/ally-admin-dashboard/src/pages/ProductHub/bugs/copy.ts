/**
 * Every word on the Hub's Bugs pages (chunk 10l, boards HubBugs and HubReportBug). Bug Hunter's own
 * labels (severity, status, source, the decline reasons) come from `pages/BugHunter/bugFindingLabels`
 * so the two screens never disagree about a word.
 */
export const bugsCopy = {
  heading: "Bugs",
  reportBug: "Report a bug",
  buckets: {
    needs_you: "Needs you",
    failed: "Failed",
    in_progress: "In progress",
    backlog: "Backlog",
    merged: "Merged",
    done: "Done",
  },
  bucketLabel: "Which bugs",
  searchLabel: "Search the bugs, or pick which",
  showBuckets: "Pick which bugs",
  filters: "Filters",
  filtersCount: (n: number) => (n === 1 ? "1 filter on" : `${n} filters on`),
  clear: "Clear",
  facet: {
    severity: "Severity",
    repo: "Repo",
    source: "Source",
    age: "Age",
    duplicates: "Duplicates only",
  },
  ages: {
    all: "Any age",
    day: "Today",
    week: "This week",
    stale: "Older than a week",
    ancient: "Older than a month",
  },
  duplicates: (n: number) => `×${n}`,
  duplicatesLabel: (n: number) => `${n} look the same`,
  waitingOnYou: "Waiting on you",
  footer: "Anyone reports a bug from the admin sidebar or the app. They all land here.",
  windowed: (shown: number) =>
    `Showing the newest ${shown === 1 ? "bug" : `${shown.toLocaleString()} bugs`}. Older ones are on Bug Hunter's page.`,
  empty: "No bugs here.",
  emptyFiltered: "No bugs match. Clear the filters to see them all.",
  failed: "Couldn't load the bugs.",
  retry: "Retry",
  pick: "Pick a bug on the left to read it.",
  notOpen: "Bugs aren't open to you. Ask the product owner if you need them.",
  notFound: "That bug isn't here. It may be on Bug Hunter's page.",
  loadFailed: "Couldn't load this bug.",
  back: "‹ Bugs",
  /** The header's first line: code, type and area. */
  kind: "Bug",
  reportedBy: (who: string) => `Reported by ${who}`,
  foundBy: "Found by Bug Hunter",
  someone: "someone",
  /** "In Ankita's words"; Bug Hunter's own finding reads "What Bug Hunter found". */
  inWords: (first: string | null) => (first ? `In ${first}'s words` : "In the reporter's words"),
  whatFound: "What Bug Hunter found",
  evidence: "Evidence",
  noEvidence: "No evidence yet. Bug Hunter adds it once it has looked.",
  plan: "How Bug Hunter plans the fix",
  noPlan: "Bug Hunter hasn't planned a fix yet.",
  howSure: (level: string, repo: string | null) =>
    repo ? `How sure: ${level} · touches ${repo} only` : `How sure: ${level}`,
  sure: { high: "high", medium: "medium", low: "low" },
  workLog: "Work log",
  noWorkLog: "Nothing logged yet.",
  status: "Status",
  steps: ["Received", "Investigating", "Waiting for approval", "Fixing", "PR", "Released"] as const,
  closed: (status: string) => `Closed: ${status}`,
  details: "Details",
  detail: {
    severity: "Severity",
    repo: "Repo",
    source: "Source",
    screen: "Screen",
    duplicates: "Duplicates",
  },
  none: "none",
  notSet: "not set",
  pullRequest: "Pull request",
  noPr: "None yet",
  openPr: (n: number | null) => (n ? `#${n} on GitHub` : "Open on GitHub"),
  onBugHunter: "Open in Bug Hunter",
  /** The decision buttons: only for people Bug Hunter lets decide (BUG_HUNTER_V2_VERDICTS). */
  approve: "Approve fix",
  reject: "Reject…",
  startFix: "Start fix",
  retryFix: "Try the fix again",
  merge: "Merge",
  release: "Release",
  approveTitle: "Approve this fix?",
  approveBody: "Bug Hunter opens a pull request with its fix. You still merge it.",
  rejectTitle: "Reject this bug?",
  rejectBody: "Pick why. Not a bug and wrong repo also teach Bug Hunter for next time.",
  startTitle: "Start a fix?",
  startBody: "Bug Hunter puts this bug on its queue and works on a fix.",
  mergeTitle: "Merge the pull request?",
  mergeBody: "GitHub merges the fix into master. This can't be undone from here.",
  releaseTitle: "Release this fix?",
  releaseBody: "The app's production release runs with this fix in it.",
  cancel: "Cancel",
  decisionFailed: "That didn't go through. Try again.",
  /** What a decision started, said once it went through. */
  decided: {
    approve: "Approved. Bug Hunter is opening a pull request with its fix.",
    reject: "Rejected. Bug Hunter won't fix it.",
    start: "Started. Bug Hunter is working on a fix.",
    merge: "Merging the fix into master.",
    release: "Release started.",
  },
  /** The report-page link from Home: Bug Hunter may not have the report yet. */
  waitingForBugHunter: (code: string | null) =>
    code
      ? `${code} is saved. Bug Hunter hasn't picked it up yet; it appears here once it has, usually within the hour.`
      : "The report is saved. Bug Hunter hasn't picked it up yet; it appears here once it has, usually within the hour.",
};

/** Home's reply when a message was filed as a bug (chunk 10l, board HubReportBug). */
export const homeBugCopy = {
  reported: (code: string | null) =>
    `That sounds like something broken, so I reported it as a bug${code ? `: ${code}` : ""}. Bug Hunter is looking into it.`,
  savedNotQueued: "It's saved, and reaches Bug Hunter within the hour.",
  attached: (parts: string[]) => `Attached on its own: ${parts.join(" · ")}`,
  openBug: "Open the bug",
  isIdea: "It's an idea, not a bug",
  undo: "Undo",
  keptAsNote: (title: string) => `Saved as an idea: ${title}.`,
  reportStays: (code: string | null) =>
    `The bug report${code ? ` ${code}` : ""} stays with Bug Hunter: a report can't be withdrawn yet.`,
  undone:
    "Your words are back in the box. The bug report stays with Bug Hunter: a report can't be withdrawn yet.",
  failed: "That didn't go through. Try again.",
  openNote: "Open the idea",
};
