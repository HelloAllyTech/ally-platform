/**
 * Every word the Product Hub shows, once. Plain words only: no system terms (toggle, version id,
 * matrix, enum values) reach a label. The Hub is owner-only while it is built, so this stays
 * English-only like the rest of the admin dashboard.
 */
export const hubCopy = {
  search: "Search ideas, PRDs, people",
  searchLabel: "Search the Hub",
  title: "Product Hub",
  /** The left panel on every Hub page (canvas: IdeasPane). */
  panel: {
    label: "Product Hub",
    /** The revamp's panel (canvas "Revamp · act first", boards 1–2). */
    home: "Ideas",
    notes: "Notes",
    /** 12-30: Decisions' two places. */
    prds: "PRDs",
    questions: "Questions",
    /** Revamp R7: Needs you's other rows. */
    edits: "Edits to review",
    replies: "Replies & mentions",
    ready: "Ready for next step",
    stuck: "Stuck",
    recentChats: "Recent chats",
    /** A chat's stage tag in Recent chats. */
    // 12-15 (owner): each tag says what the chat is now. A chat starts as a Question or an Idea;
    // a question can become an idea, and an idea an Opportunity.
    chatStage: {
      question: "Question",
      note: "Note",
      not_started: "Idea",
      in_interview: "Idea",
      opportunity: "PRD",
      building: "Building",
      released: "Released",
      closed: "Closed",
    },
    newIdea: "New idea",
    needsYou: "Decisions", // 12-15 (HP11): Decisions replaces Needs you.
    interviews: "Interviews",
    bugs: "Bugs",
    bugsWaiting: (n: number) => (n === 1 ? "1 bug waiting on you" : `${n} bugs waiting on you`),
    manual: "Manual",
    strategy: "Strategy",
    updates: "Updates",
    roadmap: "Roadmap",
    settings: "Settings",
    openMenu: "Open the menu",
    closeMenu: "Close the menu",
    somethingWaits: "Something is waiting on you",
    /** Phone (12-18): the drawer's list of the Hub's sections, and Decisions' list picker. */
    sections: "Hub sections",
    show: "Show",
  },
  header: {
    /** Phone: the title row's button that opens the Hub's panel as a drawer (board K §4). */
    menu: "Menu",
    /** Phone (12-18): the app bar's arrow back to the page above. */
    back: (page: string) => `Back to ${page}`,
    /** The trail's last step on an idea, until its title has loaded. */
    idea: "Idea",
    // Audit #25: every Tools link leaves the Hub; the menu says so before you pick.
    toolsLeave: "These open outside the Hub. Product Hub in the side menu brings you back.",
    home: "Ideas",
    needsYou: "Decisions",
    needsYouCount: (n: number) => (n === 1 ? "1 waiting on you" : `${n} waiting on you`),
    roadmap: "Roadmap",
    tools: "Tools",
    toolsHint: "The old Roadmap's tools, while the Hub takes over from it",
    settings: "Settings",
  },
  tools: {
    oldRoadmap: "Old Roadmap",
    builder: "Builder",
    strategy: "Strategy",
    pmAgent: "PM Agent",
    bugs: "Bugs",
    interviews: "Interviews",
    manual: "Manual",
    updates: "Updates",
    /** One line under each tool in Settings' Tools menu (12-25). */
    about: {
      strategy: "Vision, bets and won't-do",
      bugs: "What is broken, and each fix",
      pmAgent: "Its questions and what it filed",
      interviews: "User-interview notes",
      manual: "What the product does today",
      updates: "What shipped",
      roadmap: "The Roadmap from before the Hub.",
      builder: "What it is building, its rules and its settings",
    },
    leaves: "Opens outside the Hub",
  },
  /** Each page's title in the page top, and the trail's section (canvas "Revamp · act first"). */
  page: {
    /** 12-15 (owner): the landing page's heading is the product's name, not "Home". */
    home: "Product Hub",
    note: "Note",
    roadmap: "Roadmap",
    roadmapAbout: "Where every idea and PRD is now.",
    questionsAbout: "Questions the Hub couldn't settle by research, oldest first.",
    decisionsAbout: "Everything but PRDs that waits on you, the most useful first.",
    ideas: "Ideas",
    needsYou: "Decisions",
    prds: "PRDs",
    prdsAbout: "PRDs waiting for a decision.",
    questions: "Questions",
    bugs: "Bugs",
    interviews: "Interviews",
    manual: "Manual",
    updates: "Updates",
    strategy: "Strategy",
    pmAgent: "PM Agent",
    settings: "Settings",
  },
  empty: {
    needsYou: {
      title: "Needs you",
      what: "Questions people pass to you, and decisions waiting on you, will appear here, newest first.",
      now: "Nothing is waiting on you.",
    },
    roadmap: {
      title: "Roadmap",
      what: "An idea becomes a PRD once every section its type needs is agreed. PRDs will appear here, each with its leader.",
      now: "Until then, the old Roadmap works as it does today.",
      action: "Open the old Roadmap",
    },
  },
  settings: {
    title: "Settings",
    nav: "Settings",
    sections: {
      criteria: "Sections & criteria",
      types: "Types",
      agents: "Agents",
      budget: "Budget",
      // Audit #25: "Old Roadmap" is also the Tools link to the old Roadmap itself.
      oldRoadmap: "Old Roadmap import",
      manual: "Manual",
    },
    /** Phone (12-18): the Manual's settings as their own entry in the Settings picker. */
    manualSettings: "Manual settings",
    /** 12-15: the Manual tab's switch between the Manual and its settings. */
    manualPair: "The Manual or its settings",
    /** 12-25: the dropdown at the end of the tabs. */
    tools: "Tools",
    loadFailed: "Settings didn't load.",
    retry: "Try again",
    loading: "Loading Settings…",
    saved: "Saved",
    saveFailed: "That didn't save.",
    conflict:
      "Someone else saved a change while you were editing. Your edits are still here: reload theirs, then make your change again.",
    reloadLatest: "Load the latest",
    dismiss: "Dismiss",
    cancel: "Cancel",
    save: "Save",
    edited: (version: number, who: string | null, when: string | null) =>
      [`Version ${version}`, who ? `edited by ${who}` : null, when].filter(Boolean).join(" · "),
  },
  criteria: {
    title: "Sections & criteria",
    intro:
      "A section is agreed by itself the moment all its required checks are met. Changes make a new version; ideas already being interviewed keep theirs.",
    newPiece: "New section",
    pieces: "Sections",
    checks: (n: number) => (n === 1 ? "1 check" : `${n} checks`),
    interviewedBy: "Interviewed by",
    defaultExpertise: "Default expertise",
    ideaOwnerToo: "The idea owner can answer",
    none: "None",
    columns: {
      check: "Check",
      answeredBy: "Who can answer",
      metWhen: "Counts as met when",
      required: "Required",
      actions: "Actions",
    },
    yes: "Yes",
    optional: "Optional",
    addCheck: "Add a check",
    editCheck: "Edit",
    moveUp: "Move up",
    moveDown: "Move down",
    remove: "Remove",
    checkLabel: "Check",
    checkWhat: "What must be true, in plain words",
    tag: "Expertise",
    chooseTag: "Choose a tag",
    unsaved: "Unsaved changes",
    discard: "Discard changes",
    saveVersion: "Save as a new version",
    keepVersionNote:
      "Ideas already being interviewed keep the version they started with. New interviews use this one.",
    savedVersion: (n: number) =>
      `Saved as version ${n}. Ideas already being interviewed keep the version they started with.`,
    nothingChanged: "Nothing changed, so no new version was made.",
    requiredFor: "Required for",
    editInTypes: "Edit in Types",
    archivePiece: "Archive this section",
    archived: "Archived",
    archiveBlocked: "A section can be archived once no type uses it.",
    pieceName: "Name",
    pieceKey: "Short name for links (lowercase, no spaces)",
    firstCheck: "First check",
    needsRequired: "At least one check must be required.",
    leaveWarning: "You have unsaved changes to this section's checks. Leave them?",
  },
  types: {
    title: "Types",
    intro:
      "Which sections each type of idea needs before it becomes a PRD. Changes make a new version; ideas already being interviewed keep theirs.",
    type: "Type",
    cellLabel: (type: string, piece: string) => `${piece} for ${type}`,
    save: "Save as a new version",
    unsaved: "Unsaved changes",
    discard: "Discard changes",
    savedVersion: (n: number) =>
      `Saved as version ${n}. Ideas already being interviewed keep the version they started with.`,
    nothingChanged: "Nothing changed, so no new version was made.",
    needsRequired: (type: string) => `${type} needs at least one Required section.`,
    empty: "There are no types yet.",
  },
};

/** Settings › People (12-25, canvas): roles first, then who does each job. */
export const peopleCopy = {
  title: "People",
  intro: "Put people in roles, then choose which roles or people do each job.",
  loading: "Loading people",
  failed: "Couldn't load people.",
  oldServer: "This page needs the newest server version. It works again after the next release.",
  hubOff: "Hub off",
  saved: "Saved",
  save: "Save",
  saving: "Saving…",
  cancel: "Cancel",
  back: "Back",
  edit: "Edit",
  editNamed: (name: string) => `Edit ${name}`,
  nobody: "Nobody yet",
  productOwner: "Product owner",
  autos: {
    idea_owner: "Idea owner",
    opportunity_leader: "PRD leader",
    answerers: "Whoever answers for it",
  },
  roles: {
    title: "Roles",
    add: "New role",
    jobs: (n: number) => (n === 0 ? "No jobs yet" : n === 1 ? "1 job" : `${n} jobs`),
    filled: ["The Hub fills in ", " and ", " itself. You can use both below."],
    none: "No roles yet.",
  },
  work: {
    title: "Who does what",
    groups: {
      decides: { title: "Decides", about: "Any of them can. The first decision settles it." },
      answers: { title: "Answers questions about", about: "Asked in this order." },
      told: { title: "Gets told", about: "Everyone listed." },
      settings: {
        title: "Looks after Settings",
        about: "Nobody else sees People, PRDs or Agent.",
      },
    },
    firstListed: "first listed",
    nextAfter: "If nobody answers, ask the next person after",
    nextAfterShort: "If nobody answers, ask the next person",
    days: (n: number) => (n === 1 ? "1 working day" : `${n} working days`),
  },
  /** Each job by its key; the ones that answer for a piece go by the piece's name. */
  jobs: {
    decide_opportunity: {
      name: "Accepts or rejects a PRD",
      about: "Who accepts or rejects PRDs.",
    },
    pick_leader: {
      name: "Picks a PRD's leader",
      about: "Who chooses who leads a PRD.",
    },
    update_roadmap: {
      name: "Updates the Roadmap",
      about:
        "Who changes a PRD's stage and details, archives it, edits its text and sends it to be built. Its leader and whoever decides PRDs always can. Everyone else reads and comments.",
    },
    reopen_piece: {
      name: "Reopens an agreed section",
      about: "Who can open a section again after it was agreed.",
    },
    own_agent_ideas: {
      name: "Owns ideas the agent creates",
      about: "Who owns an idea when the Hub agent creates it. The first person listed owns it.",
    },
    told_build: {
      name: "When something goes to build",
      about: "Who hears when something goes to build. Its idea owner and leader always do.",
    },
    look_after_settings: {
      name: "Sees and changes Settings",
      about: "Who sees and changes People, PRDs and Agent. Nobody else sees them.",
    },
  } as Record<string, { name: string; about: string }>,
  answersAbout: (piece: string) => `Who answers questions about the ${piece}.`,
  /** One job as a line under a role. */
  usedFor: (group: "decides" | "answers" | "told" | "settings", name: string) =>
    group === "answers"
      ? `Answers questions about the ${name}`
      : group === "told"
        ? "Told when something goes to build"
        : name,
  job: {
    ordered: "Asked in this order",
    first: "The first listed owns them",
    anyOf: "Any of them",
    everyone: "Everyone listed",
    add: "Add a role or person",
    search: "Type a name",
    noMatch: (q: string) => `Nothing matches “${q}”.`,
    groups: { roles: "Roles", auto: "Filled in by the Hub", people: "People" },
    count: (n: number) => (n === 1 ? "1 person" : `${n} people`),
    always: "Always",
    empty: "Add at least one person, or a role with people in it.",
    leaderOnly: "Add someone else too: a PRD may not have a leader yet.",
  },
  role: {
    newTitle: "New role",
    name: "Name",
    namePlaceholder: "Data, Research, Support…",
    people: "People",
    peopleAbout: "Asked from the top. If someone doesn't answer, the next person is asked.",
    addPerson: "Add a person",
    usedFor: "Used for",
    usedForNone: "Nothing yet. Add it to a job under Who does what.",
    useFor: "Use it for",
    useForAbout: "Optional. It's added to whoever already does the job.",
    showAll: (n: number) => `Show all ${n} jobs`,
    create: "Create role",
    remove: "Delete role",
    hubOff: (names: string) =>
      `${names} can't open the Hub yet, so they won't see or hear about this work until it's turned on for them.`,
    takesOver: "Nobody else does these jobs. Choose who takes over.",
  },
  remove: {
    title: (name: string) => `Delete ${name}?`,
    aloneOne: "Nobody else does this job. Choose who takes over first.",
    aloneMany: "Nobody else does these jobs. Choose who takes over first.",
    keep: "The people in it keep their other roles.",
    confirm: "Delete role",
    cancel: "Keep it",
    pick: "Choose who takes over",
    takesOver: (job: string) => `Who takes over: ${job}`,
    done: (name: string) => `${name} deleted`,
  },
  moveUp: (name: string) => `Move ${name} up`,
  moveDown: (name: string) => `Move ${name} down`,
  take: (name: string) => `Remove ${name}`,
} as const;

/** "Sandeep", or a stable stand-in when the account has no name. */
export const personName = (p: { userId: number; name: string | null } | null | undefined) =>
  p ? p.name?.trim() || `Admin #${p.userId}` : "";

/**
 * "4 Dec" style, the canvas's date. Every Hub date chip goes through here, so they all read the
 * same day: the viewer's own time zone, never UTC (12-11: an idea read "10 Dec" and its
 * Opportunity "11 Dec" for one moment just after midnight in India).
 */
export const shortDate = (iso: string | Date | null | undefined): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

/** The day an old idea was written (12-28), with its year when that isn't this year. */
export const writtenOn = (iso: string): string => {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
  });
};

/** "14:05", the viewer's own time zone, beside a `shortDate`. */
export const shortTime = (iso: string | Date | null | undefined): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
};

/** "4 Dec 14:05": a date chip with its time. */
export const shortDateTime = (iso: string | Date | null | undefined): string | null => {
  const day = shortDate(iso);
  return day ? `${day} ${shortTime(iso)}` : null;
};

/**
 * When something happened, for a history that orders events (audit #26): today and yesterday with
 * the time, so two events on one day read in order; older ones by date.
 */
export const eventWhen = (iso: string | null | undefined, now = new Date()): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const time = shortTime(d);
  if (d.toDateString() === now.toDateString()) return `Today ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;
  return shortDate(iso);
};

/**
 * Settings › Old Roadmap (chunk 03, design board "OldRoadmap"): the dry run's review screen. Words
 * the owner reads; the server's own refusals (cap, one at a time) are shown as it writes them.
 */
export const oldRoadmapCopy = {
  title: "Bring over the old Roadmap",
  dryRun: "Dry run · nothing written yet",
  intro:
    "Each old Roadmap item is checked against today's criteria, using what it already holds: its description, filing interview, brief, PRD, plan checks and Builder plan. Anything built or released becomes a PRD as it is, and nobody is asked to justify it again. Nothing on the old Roadmap changes.",
  editorsOnly:
    "Only people who can change Settings can check the old Roadmap and review how it would come across.",
  loading: "Loading the last check…",
  loadFailed: "The last check didn't load.",
  retry: "Try again",
  empty: {
    title: "No check yet",
    body: (cap: number) =>
      `A check reads every old Roadmap item and asks a small model to match it against the criteria in Sections & criteria. It costs at most $${cap}, and stops before it would go over.`,
  },
  start: "Check the old Roadmap",
  starting: "Starting…",
  startAgain: "Check again",
  startAgainHint:
    "Runs a new check against today's Settings. This check and your review of it stay as they are.",
  stop: "Stop",
  stopping: "Stopping…",
  startFailed: "The check didn't start.",
  stopFailed: "The check didn't stop.",
  progress: (done: number, total: number, cost: string) =>
    `Checked ${done} of ${total} · ${cost} so far`,
  progressHint:
    "This takes a few minutes. You can leave this page; the check carries on and the counts update here.",
  status: {
    running: "Checking",
    done: "Finished",
    stopped_at_cap: "Stopped at the cost limit",
    stopped: "Stopped",
    interrupted: "Cut off by a restart",
    failed: "Failed",
  } as Record<string, string>,
  statusDetail: {
    stopped_at_cap:
      "The next item could have taken the check over its limit, so it stopped there. Items it reached are shown; the rest weren't checked.",
    stopped: "Stopped by hand. Items it reached are shown; the rest weren't checked.",
    interrupted:
      "The server restarted during the check. Items it reached are shown; the rest weren't checked.",
    failed: "The check failed. Items it reached are shown.",
  } as Record<string, string>,
  checkedOn: (when: string) => `Checked ${when}`,
  resumed: (n: number) => `Picks up from the last check: ${n} already graded.`,
  resumable: (n: number) =>
    `Checking again picks up from here: ${n} already graded, so only the rest are checked and the cost limit counts both.`,
  counts: {
    checked: "items checked",
    idea: "become ideas, sections pre-filled",
    opportunity: "become PRDs",
    not_started: "become Not started ideas: kept, nothing asked",
    closed: "become Closed ideas: kept for reference",
    leftOut: (n: number) => `${n} left out`,
  },
  filter: "Filter",
  filters: {
    all: (n: number) => `All ${n}`,
    idea: (n: number) => `Ideas ${n}`,
    opportunity: (n: number) => `PRDs ${n}`,
    not_started: (n: number) => `Not started ${n}`,
    closed: (n: number) => `Closed ${n}`,
  },
  list: "Old Roadmap items",
  listEmpty: "No items here.",
  showing: (from: number, to: number, total: number) => `${from}–${to} of ${total}`,
  previous: "Previous",
  next: "Next",
  landing: {
    idea: "Idea",
    opportunity: "PRD",
    not_started: "Not started idea",
    closed: "Closed idea",
  } as Record<string, string>,
  was: (stage: string) => `was ${stage}`,
  questionsToAsk: (n: number) => (n === 1 ? "1 question to ask" : `${n} questions to ask`),
  metOf: (met: number, total: number) => `${met} of ${total} met`,
  leftOutTag: "Left out",
  looksRightTag: "Looks right",
  notChecked: {
    not_started: "not checked: Not started ideas aren't graded",
    closed: "not checked: Closed ideas aren't graded",
    built: "not checked: built work isn't graded",
    end_person_text: "not checked: written by an app user",
    not_reached: "not checked: the check stopped first",
    grading_failed: "not checked: grading failed",
  } as Record<string, string>,
  pick: "Pick an item to see how it would come across.",
  itemLoadFailed: "That item didn't load.",
  type: { idea: "Idea", bug: "Bug" } as Record<string, string>,
  from: (name: string) => `from ${name}`,
  landsAs: "Lands as",
  landsAsAuto: (what: string) => `${what} (as the rules say)`,
  landsAsChanged: "You changed where this lands.",
  landsSentence: {
    idea: (owner: string | null) =>
      owner
        ? `Lands as an idea owned by ${owner}, with the sections below pre-filled.`
        : "Lands as an idea, with the sections below pre-filled.",
    opportunity: () => "Lands as a PRD as it is. Nobody is asked to justify it again.",
    not_started: () =>
      "Lands as a Not started idea: kept and searchable, and nobody is asked anything until someone starts its interview.",
    closed: () => "Lands as a Closed idea: kept for reference, never pursued.",
  } as Record<string, (owner: string | null) => string>,
  reason: {
    archived: "It was archived.",
    declined: "It was declined.",
    released: "It was released.",
    building_or_later: "Its plan had reached building or later.",
    thin_and_stale: "It has only a description and nobody has touched it for 90 days.",
    everything_else: "It isn't archived, declined, built or stale.",
  } as Record<string, string>,
  alsoMatched: (reasons: string) =>
    `Also true, but a rule earlier in the order decided: ${reasons}`,
  skipped: {
    not_started: "Not started ideas aren't checked against criteria.",
    closed: "Closed ideas aren't checked against criteria.",
    built:
      "Not checked: it is already built or released, so it comes over as a PRD as it is and nothing is asked about it.",
    end_person_text:
      "Not checked: an app user wrote it, and what end users write never goes to a model. It comes over with nothing pre-filled.",
    not_reached: "Not checked: the check stopped before it reached this item.",
    grading_failed:
      "Not checked: the model's answer didn't come back in a usable shape. A new check will try it again.",
  } as Record<string, string>,
  piece: {
    notStarted: "Not started",
    allMet: "Met · would be agreed",
    metOf: (met: number, total: number) => `${met} of ${total} met`,
    requirement: {
      required: "Required",
      required_if_ui: "Required if it has screens",
      optional: "Optional",
    } as Record<string, string>,
  },
  verdict: { met: "Met", partly_met: "Partly met", missing: "Missing" } as Record<string, string>,
  noEvidence: "Nothing in the item shows this",
  questionsTo: (n: number, who: string) =>
    `${n === 1 ? "1 question" : `${n} questions`} would go to ${who}. They aren't sent all at once: they show when the idea is opened.`,
  questionsToSeveral: (n: number) =>
    `${n === 1 ? "1 question" : `${n} questions`} would go to the idea owner or the experts named in Settings. They aren't sent all at once.`,
  looksRight: "Looks right",
  looksRightDone: "Marked as looking right",
  undoLooksRight: "Undo",
  leaveOut: "Leave this one out",
  leftOut: "Left out of the cut-over",
  putBack: "Put it back",
  reviewFailed: "That change didn't save.",
  bringOver: (n: number) => (n === 1 ? "Bring over 1 item" : `Bring over ${n} items`),
  bringOverHint: (cost: string, n: number) =>
    `The old Roadmap stays readable until you switch it off. Checking cost ${cost} for ${n} ${n === 1 ? "item" : "items"}.`,
  bringOverButton: "Bring them over",
  /** The copy into the Hub (chunk 10a): bring over once, then refresh. */
  copy: {
    title: "Copy into the Hub",
    oneWay:
      "One-way: the old Roadmap is never changed. Items land quietly as Not started, PRD or Closed, with no questions or emails.",
    notYet: "Nothing brought over yet",
    notYetBody: "Review the dry run below, then bring the items over.",
    bring: "Bring them over",
    refresh: "Refresh from the old Roadmap",
    stop: "Stop",
    stopFailed: "The copy didn't stop. Try again.",
    running: (done: number, total: number) => `Copying… ${done} of ${total}`,
    lastRefreshed: (when: string) => `Last refreshed ${when}`,
    inHub: (n: number) =>
      n === 1
        ? "1 item in the Hub came from the old Roadmap"
        : `${n} items in the Hub came from the old Roadmap`,
    counts: {
      added: "Added",
      updated: "Updated",
      closed: "Closed",
      regraded: "Re-graded",
      cost: "Cost",
    },
    reused: (n: number) => `${n} grades reused from the dry run`,
    kept: (n: number) => `${n} left as they are because the Hub has moved them on`,
    leftOut: (n: number) => `${n} left out`,
    notReached: (n: number) => `${n} not reached`,
    failed: (n: number) => `${n} didn't copy`,
    status: {
      running: "Copying",
      done: "Done",
      stopped: "Stopped",
      stopped_at_cap: "Stopped at the cost limit",
      interrupted: "Interrupted by a restart",
      failed: "Failed",
    } as Record<string, string>,
    daily: "Refreshes every day just after midnight UTC.",
    manualOnly: "Refreshes only when someone presses Refresh.",
    limit: (cap: string) => `Each refresh stops at ${cap} of checking cost.`,
    startFailed: "That didn't start.",
    busy: "A copy is already running.",
  },
  openOld: "Open the old Roadmap",
  fromOld: (code: string) => `From the old Roadmap · ${code}`,
};

/** Old Roadmap stage words, as the old Roadmap showed them. */
export const oldStageLabel: Record<string, string> = {
  new: "New",
  prioritised: "Prioritised",
  released: "Released",
  archived: "Archived",
};

export const oldPlanStageLabel: Record<string, string> = {
  idea: "Idea",
  filed: "Filed",
  prd: "PRD",
  design: "Design",
  ready: "Ready",
  building: "Building",
  launching: "Launching",
  measuring: "Measuring",
  learned: "Learned",
  closed: "Closed",
};

/** "$3.10": cents always shown, so small costs don't read as nothing. */
export const usd = (n: number) => `$${(Number.isFinite(n) ? n : 0).toFixed(2)}`;

/** Like usd, but a real cost under a cent reads "under $0.01", not "$0.00". */
export const usdSmall = (n: number) => (n > 0 && n < 0.01 ? "under $0.01" : usd(n));

/**
 * Hub Home: capture, what was understood, and My ideas (chunk 04; ideas only since plan HP10). Canvas boards "Home"
 * and "Home · phone".
 */
/** 12-15: a question asked on Home, as a chat of its own. */
export const questionChatCopy = {
  label: "Ask the Hub again in this chat",
  placeholder: "Ask a follow-up, or describe an idea",
  working: "Looking into it…",
  failed: "The Hub couldn't answer that. Ask again in a moment.",
  noAnswer: "No answer was saved for this one.",
  becameIdea: "This chat is an idea now. Opening it…",
  filedBug: "Filed as a bug.",
  openBug: "Open it",
  notFound: "We couldn't find that chat.",
  backHome: "Back to Ideas",
};

export const homeCopy = {
  greeting: (name: string) => (name ? `Hi ${name.split(/\s+/)[0]}` : "Hi"),
  prompt: "Share an idea, ask about the Hub, or ask it to do something.",
  inputLabel: "Your idea, question or request",
  /** Rotating grey examples in the box (chunk 10c): an idea, a question, a request. */
  examples: [
    "Counsellors lose their notes when the app closes",
    "Do we already have something for offline mode?",
    "What's waiting on me?",
    "Close my idea about dark mode",
  ],
  placeholder: "Type, or press the mic to speak",
  placeholderPhone: "Type or press the mic",
  send: "Send",
  sending: "Reading it…",
  sendFailed: "Couldn't save that. Your words are still in the box. Try again.",
  you: "You",
  hub: "Product Hub",
  // Chunk 10c: the front door's replies.
  wasQuestion: "This was a question",
  saveAsIdea: "Save as an idea",
  undone: "Undone",
  undoFailed: "Couldn't undo that. Try again.",
  switchFailed: "Couldn't change that. Try again.",
  sources: "Sources",
  agentNoAnswer: "I couldn't find an answer just now. Try asking another way.",
  agentBudget: "I've answered as many questions as I can today. Try again tomorrow.",
  agentCapped: "I've answered as many questions as I can today. Try again tomorrow.",
  didNothing: "I didn't change anything.",
  understoodTitle: "What I understood",
  savedAsIdea: "I've saved it as an idea.",
  understoodLead: "Here's what I understood:",
  notUnderstood: {
    failed:
      "I saved it, but couldn't read it just now, so I took the title from your words. Pick a type and an area.",
    daily_cap:
      "I saved it. I've read as many as I can today, so I took the title from your words. Pick a type and an area.",
  },
  title: "Title",
  type: "Type",
  area: "Area",
  pickType: "Pick a type",
  noType: "No type yet",
  noArea: "No area yet",
  areaPlaceholder: "For example: Courses › Assessments",
  edit: "Change",
  save: "Save",
  cancel: "Cancel",
  editFailed: "Couldn't save that change. Try again.",
  titleRequired: "A title can't be empty.",
  similarLead: (who: string, when: string) => `${who} had a similar idea on ${when}:`,
  similarYou: "You",
  someone: "Someone",
  linkEvidence: "Link it as evidence",
  linked: "Linked as evidence",
  unlink: "Unlink",
  notRelated: "Not related",
  linkFailed: "Couldn't link it. Try again.",
  actionFailed: "Couldn't do that. Try again.",
  /** The first reply after a capture (canvas: Ideas · capture). */
  reply: "The Hub's reply",
  savedAsYourIdea: "saved as your idea",
  change: "Change",
  done: "Done",
  looking: "Looking into it: usage, tickets and earlier ideas. This can take a minute.",
  found: "What I found",
  attach: "Attach a file",
  similarSame: (who: string, when: string) => `${who} raised something like this on ${when}:`,
  linkedUndo: "Linked as evidence.",
  undo: "Undo",
  knows: "People who know this:",
  oneThing: (i: number, n: number) =>
    n > i ? `One thing I can't look up · ${i} of about ${n}` : "One thing I can't look up",
  passToName: (name: string) => `Pass to ${name}`,
  notNow: "Not now? It waits in My ideas and asks nothing.",
  needsType: "Pick a type, and I'll look into it.",
  stopped: "I couldn't finish looking into it just now.",
  carryOn: "Carry on in the idea",
  /** Chunk 10f: while the Hub's question waits, the composer replies to it. */
  replyPlaceholder: "Reply to the Hub…",
  replyHint: "Replying answers the Hub's question. Leave any time: it's here when you come back.",
  newIdeaInstead: "Start a new idea instead",
  replyInstead: "Reply to the question instead",
  newIdeaHint: "Your next message starts something new: an idea, a question or a request.",
  answeredSoFar: (n: number) => (n === 1 ? "1 question answered" : `${n} questions answered`),
  earlierToday: "Earlier today",
  open: "Open",
  /** An idea's state (plan HP10). */
  state: {
    not_started: "Not started",
    in_interview: "In interview",
    opportunity: "PRD",
    closed: "Closed",
  } as Record<string, string>,
  myIdeas: "My ideas",
  stateFilter: "Show ideas by state",
  allStates: "All",
  noIdeas: "Ideas you capture will be listed here. Write one in the box to start.",
  noIdeasInState: {
    not_started: "No ideas waiting to start.",
    in_interview: "No ideas in interview.",
    opportunity: "No ideas have become PRDs yet.",
    closed: "No closed ideas.",
  } as Record<string, string>,
  notStartedHint:
    "Not started ideas ask nothing. They stay searchable, and the Hub shows them next to new ideas that share the same pain.",
  listFailed: "Couldn't load this list.",
  retry: "Try again",
  interview: "Interview",
  spoken: "Spoken",
  openIdea: (title: string) => `Open ${title}`,
  newIdea: "New idea",
  search: "Search my ideas",
  searchPlaceholder: "Search my ideas",
  noMatch: (q: string) => `No ideas match "${q}".`,
  /**
   * Board G (10 Dec): a fresh Home opens on what waits on you, as the shared cards, at most three,
   * oldest first; the rest are one link away.
   */
  /** The act-first Home (revamp R2, canvas board 1). */
  /** 12-22: Home's "Full Opportunity": a detailed, interview-based Opportunity. */
  fullOpportunity: {
    button: "New PRD",
    heading: "Write a new PRD",
    explain:
      "Say the pain or gain in your own words. The Hub's AI asks only until it is clear who it affects, what the pain or gain is, and why it matters. It works out the rest from the product manual, the Context Library, the code and analytics. You check it, then send it to the product owner.",
    label: "What is the pain or gain?",
    placeholder: "For example: trainers cannot tell which learners are stuck",
    start: "Start interview",
    starting: "Starting…",
    cancel: "Cancel",
    close: "Close",
    leave: {
      title: "Leave this interview?",
      body: "If you close it now, you will lose your progress. Nothing goes to the product owner until you send it.",
      confirm: "Close and lose progress",
      stay: "Keep going",
    },
    /** The interview as a form, one question at a time (12-22). */
    flow: {
      progress: (met: number, checks: number) => `${met} of ${checks} clear`,
      choices: "Suggested answers",
      orOwn: "Or say it in your own words",
      yourAnswer: "Your answer",
      placeholder: "Type your answer",
      next: "OK",
      sending: "Sending…",
      enterHint: "Press Enter to continue",
      failed: "We could not send that. Your answer is still here. Please try again.",
      working: "The Hub is reading what you wrote…",
      workingNote: "Your next question appears here when it is ready.",
      stopped: "The Hub stopped before its next question. Your answers are saved.",
      startAgain: "Start again",
      writing: "That is all we need from you. The Hub is writing the rest…",
      writingNote: "You can check it and change anything before it goes to the product owner.",
      done: (code: string) => (code ? `Done. This is now ${code}.` : "Done. This is now a PRD."),
    },
    failed: "We could not start that. Your words are still here. Please try again.",
  },
  /** 12-22: the shared feed of notes under Home's box. */
  noteFeed: {
    empty: "No notes yet. Whatever you write above is posted here for everyone on the roadmap.",
    someone: "Someone",
    detailed: "Detailed note",
    /** 12-23: a plan saved from Claude Code; the row shows its title and opens its summary. */
    plan: "Plan from Claude Code",
    more: (n: number) => `Show ${n} more`,
    /** 12-28: an idea that came from the old Roadmap, and the item it was. */
    oldRoadmap: "Old Roadmap",
    withdraw: "Withdraw",
    you: "You",
    search: "Search notes",
    searchPlaceholder: "Search notes or people",
    filter: "Show",
    sort: "Sort",
    everyone: "Everyone",
    mine: "Mine",
    sorts: { newest: "Newest first", oldest: "Oldest first", author: "Person A to Z" },
    noMatch: "No notes match. Clear the search or change the filter.",
    count: (shown: number, all: number) => `${shown} of ${all} ${all === 1 ? "note" : "notes"}`,
    withdrawFailed: "We could not withdraw that note. Please try again.",
  },
  act: {
    today: (n: number) =>
      n === 0
        ? "Nothing needs you today."
        : n === 1
          ? "1 thing needs you today."
          : `${n} things need you today.`,
    listTitle: "Needs you",
    /** 12-22: what waits in Decisions beyond Home's own rows, one row per tag. */
    groups: {
      line: (kind: string, n: number): string => {
        const many = n !== 1;
        switch (kind) {
          case "candidate":
            return many ? `${n} ideas from the Hub agent` : "1 idea from the Hub agent";
          case "draftQuestion":
          case "generated":
            return many ? `${n} PRDs wait on you` : "1 PRD waits on you";
          case "owner":
            return many ? `${n} product owner decisions` : "1 product owner decision";
          case "assigned":
            return many ? `${n} pieces of work assigned to you` : "1 piece of work assigned to you";
          case "proposal":
            return many ? `${n} suggestions from the Hub agent` : "1 suggestion from the Hub agent";
          default:
            return `${n} waiting`;
        }
      },
      agentCards: (n: number) =>
        n === 1 ? "1 decision an agent is waiting on" : `${n} decisions agents are waiting on`,
    },
    quickestFirst: "Quickest first",
    seeAll: (n: number) => `See all ${n}`,
    open: "Open",
    kind: {
      question: "Question",
      decision: "Decision",
      bug: "Bugs",
      edit: "Edit",
      reply: "Reply",
      ready: "Ready",
      stuck: "Stuck",
    },
    stuckDays: (n: number) => `Stuck · ${n} days`,
    quick: (label: string) => `${label} · Recommended`,
    quickHint: (label: string) => `Answer “${label}”. You can undo it for a few seconds.`,
    leaderHint: "They choose how it's built and own the result. You can undo it for a few seconds.",
    bugs: (n: number) =>
      n === 1 ? "1 bug waits on your decision" : `${n} bugs wait on your decision`,
    placeholder: "Share an idea, report a bug, or ask the Hub",
  },
  waitingCards: {
    prompt: "Here's what waits on you. Answer here, or tell the Hub something new below.",
    label: "Waiting on you",
    more: (n: number) => `${n} more waiting`,
    toNeedsYou: "Needs you ›",
  },
};

/** An idea's own page (chunk 04). */
export const ideaCopy = {
  openOpportunity: (code: string) => `Open ${code} on the Roadmap`,
  /** Chunk 10f: the header's one line under the title, e.g. "Idea · Feature · roleplays". Ideas only
   * since plan HP10; the key stays `note`. */
  note: "Idea",
  metaClosed: "closed",
  /** Hub-fixes 12-10: the header says where it really is, not only "Idea". */
  metaNotStarted: "not started",
  metaInInterview: "in interview",
  /** Hub-fixes 12-10: the owner closes or reopens it from the ⋯ beside Details. */
  close: {
    menu: "Close idea",
    done: "Idea closed. Anything waiting on it was withdrawn.",
    failed: "Couldn't close this idea.",
  },
  reopen: {
    menu: "Reopen idea",
    done: "Idea reopened.",
    failed: "Couldn't reopen this idea.",
  },
  metaBecame: (code: string) => `became ${code}`,
  metaOldRoadmap: "from the old Roadmap",
  back: "All ideas",
  theirWords: "In your words",
  spokenNote: "Spoken, then turned into text",
  captured: (when: string) => `Captured ${when}`,
  kindIdea: "Idea",
  evidence: "Linked as evidence",
  noEvidence: "Nothing linked yet.",
  similar: "Ideas that look similar",
  noSimilar: "No earlier ideas look similar.",
  notFound: "We couldn't find that idea.",
  loadFailed: "Couldn't load this idea.",
  /** Chunk 10i: the owner deletes an idea for good, from the ⋯ beside Details. */
  remove: {
    menu: "Delete idea",
    title: "Delete this idea?",
    body: "Its chat, answers and sections are removed for good. This can't be undone.",
    cancel: "Cancel",
    confirm: "Delete",
    done: "Idea deleted",
    failed: "Couldn't delete this idea.",
  },
  /** The idea page as one conversation (canvas: Ideas · interview open). */
  cardSoFar: "The card so far",
  /** The header button that opens the idea's words, what it understood, its pieces, what's linked
   * and what looks similar. Short; the counts only when there is something to count. */
  details: "Details",
  detailsCounts: (linked: number, similar: number) =>
    [linked ? `${linked} linked` : null, similar ? `${similar} similar` : null]
      .filter(Boolean)
      .join(" · "),
  hideDetails: "Hide details",
  more: "More",
  detailsTitle: "The idea's details",
  pieces: "Sections and evidence",
};

/**
 * An idea's pieces (chunk 05). Verdict words match the dry run's (met, partly met, missing);
 * "missing" means not shown yet, never shown false [FP-0485]. Counts say "n of m" [FP-2438].
 * Reopening says what will happen before it happens [FP-2214].
 */
export const piecesCopy = {
  title: "Sections",
  intro:
    "Each section is agreed by itself once every required check has evidence that meets it. Only a person can reopen an agreed section.",
  summary: (locked: number, needed: number) => `${locked} of ${needed} sections agreed`,
  piecesChip: (locked: number, needed: number) => `${locked} of ${needed} agreed`,
  waiting: {
    closed: "This idea is closed. Its sections stay here for reference and can't change.",
    start: "Sections are set up when the interview starts.",
    type: "Pick a type first: the type decides which sections this idea needs.",
    setup: "This idea's sections aren't set up yet.",
  },
  setUp: "Set up sections",
  setUpFailed: "Couldn't set up the sections.",
  loadFailed: "Couldn't load this idea's sections.",
  locked: "Agreed",
  open: "Open",
  checksMet: (met: number, total: number) => `${met} of ${total} checks met`,
  requiredMet: (met: number, total: number) => `${met} of ${total} required`,
  requirement: {
    required: "Required",
    required_if_ui: "Required if it has screens",
    optional: "Optional",
  } as Record<string, string>,
  hasScreens: "Does this idea have screens?",
  yes: "Yes",
  no: "No",
  notNeeded: "Not needed for this idea",
  version: (v: number) => `Criteria version ${v}`,
  newerVersion: (v: number) => `Settings has a newer version (${v}).`,
  moveTo: (v: number) => `Move to version ${v}`,
  moveHint:
    "Evidence carries over check by check, and the section is checked again: it may be agreed, or open again if the new version asks for more.",
  moved: (name: string, v: number, state: string) =>
    state === "locked" ? `${name} is on version ${v} and agreed.` : `${name} is on version ${v}.`,
  verdict: { met: "Met", partly_met: "Partly met", missing: "Missing" } as Record<string, string>,
  grade: { met: "Meets it", partly_met: "Partly meets it", missing: "Doesn't meet it" } as Record<
    string,
    string
  >,
  required: "Required",
  optional: "Optional",
  rule: {
    answer: "Needs an answer",
    source: "Needs a source",
    answer_and_source: "Needs an answer and a source",
    two_sources: "Needs evidence, or a plan to gather it",
  } as Record<string, string>,
  /** How an evidence check was settled: by evidence, or by a plan (owner, 12-09, 12-10). */
  backedBy: (sources: string[]) => `Backed by: ${sources.join("; ")}`,
  evidenceToGather: (plan: string) => `Evidence to gather: ${plan}`,
  noEvidence: "No evidence yet.",
  answerKind: "Answer",
  sourceKind: "Source",
  recordedBy: (who: string, when: string) => `${who} · ${when}`,
  you: "You",
  someone: "Someone",
  codeCheck: (name: string) => `Code check: ${name}`,
  judge: (model: string) => `Judge (${model})`,
  notCounted: "Doesn't count: they don't answer this check.",
  withdrawn: (who: string, reason: string) => `Withdrawn by ${who}: ${reason}`,
  showWithdrawn: (n: number) => `Show ${n} withdrawn`,
  hideWithdrawn: "Hide withdrawn",
  withdraw: "Withdraw",
  withdrawReason: "Why? (optional)",
  withdrawFailed: "Couldn't withdraw it.",
  addEvidence: "Add evidence",
  kindLabel: "What is it?",
  answerLabel: "Your answer",
  sourceRefLabel: "Where is it? A link, a file or a document",
  sourceLabelLabel: "What is it called? (optional)",
  fromNote: "From a linked idea",
  fromElsewhere: "From somewhere else",
  noteLabel: "Linked idea",
  quoteFromNote: "Quote from the linked idea, word for word",
  quoteOptional: "Quote (optional)",
  gradeLabel: "Does it meet the check?",
  save: "Save",
  cancel: "Cancel",
  saveFailed: "Couldn't save the evidence.",
  answerRequired: "Write the answer first.",
  sourceRequired: "Say where the source is.",
  quoteRequired: "Copy the quote from the linked idea.",
  lockedToast: (name: string) => `${name} is agreed.`,
  stillLockedNote: "It's agreed. Evidence you add is kept; to change what it rests on, reopen it.",
  reopen: "Reopen",
  reopenTitle: (name: string) => `Reopen ${name}`,
  reopenWhich: "Which checks no longer hold?",
  reopenWhy: "Why?",
  reopenHint:
    "Their evidence is withdrawn with your reason, and the section is agreed again only when new evidence meets them.",
  reopenPick: "Pick at least one check.",
  reopenReason: "Say why it no longer holds.",
  reopenFailed: "Couldn't reopen it.",
  reopened: (name: string) => `${name} is open again.`,
  noReopen: "Reopening is decided by the person Settings names for it.",
  proposal: "Should this be reopened?",
  proposedBy: (who: string) => `Asked by ${who}`,
  agent: "an agent",
  acceptReopen: "Reopen it",
  keepLocked: "Keep it agreed",
  decideFailed: "Couldn't answer it.",
  otherEvidence: "Evidence for checks not in this version",
  history: "History",
  event: {
    locked: "Agreed: every required check met",
    reopened: (who: string, reason: string) => `Reopened by ${who}: ${reason}`,
    version_moved: (from: number, to: number) => `Moved from version ${from} to ${to}`,
    proposal: (status: string, who: string) =>
      status === "accepted" ? `Reopening accepted by ${who}` : `Reopening declined by ${who}`,
  },
};

/** The Idea agent's interview on the Opportunity case (chunk 06). */
/** Chunk 10q, answer first (boards: Answer first · Home, Options, Confirm, Remaining, Phone). */
export const answerFirstCopy = {
  researched: "Researched before asking anything",
  readWords: "Read your words",
  showSteps: "Show steps",
  hideSteps: "Hide steps",
  workedOut: "Here's what I worked out",
  settled: (n: number, m: number) => `${n} of ${m} settled`,
  toConfirm: (n: number) => `${n} to confirm`,
  needYou: (n: number) => `${n} need${n === 1 ? "s" : ""} you`,
  notQuite: "Not quite",
  notQuiteHint: "\u201cNot quite\u201d sends a line back to be asked",
  sentBack: "Sent back. It will be asked again.",
  notQuiteFailed: "Couldn't send that back. It's still settled. Try again.",
  checks: "Checks",
  askedOnce: "Each check is asked once, even when two sections need it.",
  needsYouRow: "needs you",
  confirmRow: "confirm",
  partlyRow: "partly",
  recommended: "Recommended",
  pickAll: "Pick all that fit. My best guess is already picked.",
  pickOne: "Pick one. My best guess is already picked.",
  pickAllNone: "Pick all that fit.",
  pickOneNone: "Pick one.",
  // 12-23: research carries on behind the question.
  stillLooking: "I'm still looking things up. You can answer now.",
  foundSince: "I found this while you were here:",
  useFound: "Add to my answer",
  ownAnswer: "Your own answer",
  ownPlaceholder: "Something else, or correct this\u2026",
  freeText: "Free text",
  freePlaceholder: "In your own words",
  iThink: "I think:",
  source: "Source:",
  yesRight: "Yes, that's right",
  correctIt: "Correct it",
  correctHint: "Correct it: edit the sentence, or say what's wrong",
  saveCorrection: "Save correction",
  cancel: "Cancel",
  toConfirmHead: "To confirm",
  questionOf: (i: number, n: number) => `Question ${i} of ${n}`,
  nOf: (i: number, n: number) => `${i} of ${n}`,
  settles: (what: string) => `settles ${what}`,
  confirmN: (n: number) => (n === 1 ? "Confirm 1 answer" : `Confirm ${n} answers`),
  thenMore: (q: number, c: number) =>
    [q ? `Then ${q} more` : "Then", c ? `${q ? "and " : ""}${c} to confirm` : ""]
      .filter(Boolean)
      .join(" "),
  // The confirm cards on screen are counted too, so the title matches what's below (12-10 check).
  roundTitle: (n: number, confirms = 0) =>
    n === 0
      ? "Check what I worked out"
      : `${n === 1 ? "1 question" : `${n} questions`}${
          confirms ? ` and ${confirms} to confirm` : ""
        } left${n + confirms > 1 ? " \u00b7 answer them in one go" : ""}`,
  // `n` counts every card of the round (questions and confirms), as "Send N answers" does: prod
  // 12-11 said "send all 2" over a "Send 5 answers" button.
  roundHint: (n: number) =>
    n <= 1
      ? "My best guess is already picked. Change it only if it's wrong."
      : `Each best guess is already picked. Change only what's wrong, then send all ${n === 3 ? "three" : n}.`,
  ready: (r: number, n: number) => `${r} of ${n} ready`,
  allRecommended: "all on recommended answers",
  oneAtATime: "Answer one at a time",
  allAtOnce: "Answer them in one go",
  sendN: (n: number) => (n === 1 ? "Send 1 answer" : `Send ${n} answers`),
  notSure: "Not sure",
  skip: "Skip",
  failed: "Couldn't send that. Your answer is still here. Try again.",
  measure: "How the interview went",
  mAsked: "Questions asked",
  mTap: "Answered with one tap",
  mResearch: "Checks settled by research",
  mTime: "Time answering",
  minutes: (ms: number) =>
    ms < 60_000 ? `${Math.max(0, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`,
  changeTypeArea: "Type and area",
  answered: "Answered:",
  quickFixes: "Quick fixes",
  seeChecks: "See \u203a",
  seeLess: "Hide checks",
};

/**
 * Board J (12-11): the interview's history you can follow. Each answered card is one row: the
 * check it settles, what the Hub proposed and what the person did with it; sent rounds fold to one
 * line, and one Hub line says what changed. A question asked while a round waits gets its reply
 * right above the composer, with a way back to the round.
 */
export const historyCopy = {
  round: (n: number) => `Round ${n}`,
  answered: (n: number) => `${n} answered`,
  see: "See",
  hide: "Hide",
  askingNow: (n: number) => `Round ${n} \u00b7 asking now`,
  youAgreed: "\u2713 You agreed",
  proposed: "proposed",
  youChose: "you chose",
  inYourWords: "in your words:",
  passedWith: (name: string, ago: string) => `\u2192 With ${name}${ago ? ` \u00b7 ${ago}` : ""}`,
  answerWillShow: "\u00b7 their answer will show here",
  notSure: "Not sure \u00b7 asked again later",
  skipped: "Skipped",
  answeredBy: (name: string) => `\u00b7 answered by ${name}`,
  hub: "Hub",
  /** 12-15: a sent round replays as the cards it asked, frozen, with what was answered. */
  roundLine: (n: number, answered: number) =>
    `Round ${n} \u00b7 ${answered === 1 ? "1 answered" : `${answered} answered`}`,
  showEarlier: (n: number) => (n === 1 ? "Show 1 earlier question" : `Show ${n} earlier questions`),
  agreed: "Agreed",
  chose: "Chose",
  ownWords: "In my words:",
  notSureShort: "Not sure",
  answeredByName: (name: string) => `${name} answered`,
  /** The Hub's message with what it settled from research alone. */
  workedOutIntro: (n: number) =>
    n === 1
      ? "I worked this out myself, from what I looked up:"
      : `I worked these ${n} out myself, from what I looked up:`,
  /** "Noted. Goal updated; 2 checks settled, 3 to go." Built from counts, never by a model. */
  noted: (updated: string[], settled: number, toGo: number) => {
    const names =
      updated.length <= 1
        ? updated.join("")
        : `${updated.slice(0, -1).join(", ")} and ${updated[updated.length - 1]}`;
    const counts = [
      settled > 0 ? `${settled === 1 ? "1 check" : `${settled} checks`} settled` : "",
      toGo > 0 ? `${toGo} to go` : "none to go",
    ]
      .filter(Boolean)
      .join(", ");
    return `Noted. ${names ? `${names} updated; ` : ""}${counts}.`;
  },
  you: "You",
  youAsked: "You asked:",
  seeReply: "See reply",
  hideReply: "Hide reply",
  continueInterview: (n: number) =>
    `Continue the interview \u00b7 ${n === 1 ? "1 answer" : `${n} answers`} waiting`,
  continueShort: (n: number) => `Continue \u00b7 ${n === 1 ? "1 answer" : `${n} answers`} waiting`,
  continueOn: (title: string) => `Continue on ${title} \u203a`,
  roundWaits: (round: number | null, n: number) =>
    `${round ? `Round ${round} of this idea` : "This idea's round"} waits on you \u00b7 ${
      n === 1 ? "1 answer" : `${n} answers`
    }`,
};

export const interviewCopy = {
  title: "Interview",
  conversation: "Interview with the Hub's agents",
  working:
    "Looking into what's already known, then picking the next question. This can take a minute.",
  workedOutLink: (n: number) => `What I worked out (${n})`,
  whyAsking: "Why I'm asking:",
  toSettle: "to settle",
  found: "Looked it up first",
  somethingElse: "Something else…",
  answerLabel: "Answer in your own words",
  answerPlaceholder: "Or answer in your own words",
  answer: "Answer",
  notSure: "Not sure",
  notSureNote: "Anything you do know? (optional)",
  notSureSend: "Send",
  cancel: "Cancel",
  skip: "Skip",
  skipHint: "Skip, and I'll ask the next one",
  sent: "Answer saved",
  failed: "That didn't go through. Try again.",
  locked: (name: string) => `${name} is complete: every required check has evidence.`,
  /** A section locked while another is still to come. */
  lockedNext: (name: string, next: string) => `${name} is complete. Next: ${next}`,
  /** The last needed piece locked; the page is fetching the Opportunity it made. */
  becoming: "Making it a PRD…",
  becomingFailed: "Couldn't open the PRD yet. Reload in a moment.",
  /**
   * Chunk 10s: every needed part is agreed, and the idea waits for its owner to say "make it an
   * Opportunity" in the chat.
   */
  ready: {
    // 12-14: one ready moment, in the chat: read the draft beside it, or make it now.
    ask: "Every section is settled. Read it through, then make it a PRD.",
    reviewDraft: "Review the PRD",
    accept: "Make it a PRD",
    accepting: "Making it a PRD…",
    /** Feedforward under the button: what accepting does [FP-2214]. */
    whatHappens:
      "It goes on the Roadmap with a number, and a leader is chosen for it. You can keep talking here instead.",
    /** Anyone but the owner. */
    waitingOnOwner: "Everything this idea needs is agreed. Waiting for its owner to make it a PRD.",
    /** A 409: something changed after the page read it. */
    changed:
      "Something this idea needs changed since you looked, so it isn't ready yet. The chat is up to date now.",
    failed: "That didn't go through. Try again.",
    /** What a message typed instead of accepting became (the Hub setting that reads it is off). */
    savedAsNew: "Saved as a new idea:",
    reported: "Reported as a bug. Bug Hunter picks it up.",
  },
  /** The closing card once the idea is an Opportunity. */
  allLocked: "Every needed part is agreed",
  nowOpportunity: "Your idea is now a PRD:",
  youChooseLeader: "Next: you choose its leader.",
  theyChooseLeader: (name: string) => `Next: ${name} chooses its leader.`,
  someoneChoosesLeader: "Next: whoever Settings › People names chooses its leader.",
  ledBy: (name: string) => `Led by ${name}.`,
  rowNowOpens:
    "Its text, leader and stage are on the PRD's page. This chat stays here to keep talking.",
  openOpportunity: (code: string) => `Open ${code}`,
  /** The quiet progress line [FP-2438]. */
  progress: (met: number, checks: number, piece = "Problem & evidence") =>
    `${piece}: ${met} of ${checks} settled`,
  /** Chunk 09: what comes after this piece locks. */
  thenNext: (piece: string) => `then ${piece}`,
  /** A divider in the conversation where the interview moves to another piece. */
  pieceDivider: (piece: string) => piece,
  /** Conflicts with the strategy (chunk 09): the interview never argues them. */
  conflictAsked: (owner: string, statement: string, ago: string) =>
    `Asked ${owner} whether this goes against “${statement}” · waiting ${ago}`,
  conflictNotFiled: (statement: string) =>
    `This seems to go against “${statement}”. It waits for the strategy owner, who doesn't have the Hub yet.`,
  conflictAnswered: (owner: string) => `${owner} decided:`,
  conflictUndecided: (owner: string) =>
    `${owner} hasn't decided yet. This check waits for their decision.`,
  conflictWithdrawn: "The strategy changed, so the question was put away.",
  strategyOwner: "the strategy owner",
  productOwner: "the product owner",
  waitingOnStrategy: (owner: string) =>
    `Waiting for ${owner}. Nothing is needed from you until they answer.`,
  /** It waits on another piece's decision while this one still has checks open (12-11). */
  waitingElsewhere: (owner: string, piece: string) =>
    `${piece} is waiting for ${owner}. Start again to work on what's still open here meanwhile.`,
  /** The decision it waits on is the reader's own: where to make it. */
  waitingOnYouDecision: "This waits on your decision in",
  waitingOnYouStrategy: "This waits on your answer in",
  needsYouLink: "Needs you",
  strategyLink: "Strategy",
  more: (n: number) => (n === 1 ? "about 1 more question" : `about ${n} more questions`),
  nothingYet: "No question right now. Start again to look for what's still missing.",
  stoppedFailed: "The last pass stopped before it could ask anything.",
  // Audit #15: a reason from the run's recorded error, and whether trying again can help.
  stoppedUnreachable:
    "The Hub's research service didn't answer. Trying again helps once it's back; if it keeps failing, tell an admin.",
  stoppedError: "Something went wrong while looking into it. Trying again may help.",
  stoppedBudget: "The last pass hit its spending limit before it could ask anything.",
  startAgain: "Start again",
  /** Chunk 10f: the interview is one chat; the composer under it answers the waiting question. */
  replyLabel: "Your reply to the Hub's question",
  replyPlaceholder: "Reply in your own words…",
  openIdea: (title: string) => `Open '${title}'`,
  agentHint:
    "Write anything: a change to an earlier answer, a question, or a new idea. The Hub works out which.",
  replyHint:
    "Replying answers the question above. Leave any time: the conversation stays here, and Ideas shows it where you left it.",
  replying: "Sending your reply…",
  waitingPassed: (name: string) =>
    `Waiting for ${name} to answer. Nothing is needed from you until they do.`,
  /** Why the reply box is off: nothing is waiting for an answer from you. */
  noReply: {
    working: "The Hub is looking into it. You can reply once it asks the next question.",
    waiting: (name: string) => `Nothing to answer: waiting for ${name}.`,
    waitingOnYouDecision: "Nothing to answer here: your decision waits in Needs you.",
    waitingOnYouStrategy: "Nothing to answer here: your answer waits in Strategy.",
    passed: (name: string) => `Nothing to answer: the open question is with ${name}.`,
    locked: "Nothing to answer: this part is complete.",
    opportunity: "Nothing to answer: this idea is now a PRD.",
    becoming: "Nothing to answer: this idea is becoming a PRD.",
    ready: "Nothing to answer. Accept above, or keep talking here.",
    readyNotMine: "Nothing to answer: waiting for the idea's owner.",
    stopped: "Nothing to answer right now. Start again above to look for what's still missing.",
    notUnderWay: "Nothing to answer: this idea isn't being looked into yet.",
  },
  sentIdea: (iso: string, now = new Date()) => {
    const d = new Date(iso);
    const time = shortTime(d);
    const day = d.toDateString() === now.toDateString() ? "Today" : shortDate(d);
    return `${day}, ${time} · you sent this idea`;
  },
  lookedUp: "Looked it up:",
  you: "You",
  answeredBy: (name: string) => `${name} answered`,
  status: {
    answered: "Answered",
    not_sure: "Not sure",
    skipped: "Skipped",
    withdrawn: "No longer needed",
    asked: "Waiting",
  } as Record<string, string>,
  passedTo: (name: string, ago: string) => `Passed to ${name} · waiting ${ago}`,
  notStarted: "Not started: nothing is being asked about this idea.",
  /** Chunk 10f: every note opens as its chat, in every state. */
  lookedUpFirst: "Looked it up first",
  fromOldRoadmapLine: (code: string, when: string, who: string | null) =>
    // Hub-fixes 12-10: "raised" only with a name; without one, just the date.
    who
      ? `From the old Roadmap · ${code} · raised ${when} by ${who}`
      : `From the old Roadmap · ${code} · ${when}`,
  nobodyYet: (old: boolean) =>
    old
      ? "This came over from the old Roadmap and nobody has looked into it yet."
      : "Nobody has looked into this yet.",
  treatAs: "I'd treat it as a",
  forArea: (area: string) => ` for ${area}`,
  workOutType: "I'll work out what kind of idea it is from your reply.",
  replyOrGo:
    "Reply with anything you know, or just say “go”, and I'll research it first and ask only what I can't find.",
  needsTypeSays:
    "Before I ask anything I need to know what kind of idea this is. Reply with anything you know, or just say “go”, and I'll work it out.",
  pickedType: (type: string) => `I've treated it as a ${type}. You can change that in Details.`,
  youClosed: "You closed this.",
  closedOldRoadmap: "This was closed on the old Roadmap.",
  similarLine: (who: string, when: string) => `${who} raised something like this on ${when}:`,
  similarYou: "You",
  linkThem: "Link them",
  notRelated: "Not related",
  linkedThem: "Linked as evidence.",
  linkFailed: "Couldn't link them.",
  startPlaceholder: "Reply to start…",
  askedPlaceholder: "Reply, or tell me anything else…",
  idlePlaceholder: "Add anything, or correct an answer…",
  nothingWaiting: "Nothing is waiting on you. Anything you type is still read and used.",
  startFailed: "Couldn't start it. Your words are still in the box.",
  closedBar: (when: string) => `Closed on ${when}. The chat is read-only.`,
  closedBarOld: "Closed on the old Roadmap. The chat is read-only.",
  reopen: "Reopen",
  reopenFailed: "Couldn't reopen it.",
  opportunityBar: (code: string) =>
    `This is now ${code}. Work goes on there; this chat stays as how it was decided.`,
  lookIntoIt: "Look into it now",
  lookIntoItHint: "I'll research it first and ask only what I can't look up.",
  needsType: "Pick a type for this idea, and I'll start looking into it.",
  // Audit #5: it has a type, but nothing was set up for it to ask about.
  typeWithoutPieces: (type: string) =>
    `This idea is set as ${type}, but its sections aren't set up yet, so there's nothing to ask about yet. Set them up under Details › Sections.`,
  /** The side panel: what the product owner will read. */
  caseTitle: "Problem & evidence so far",
  caseLoading: "Loading its checks…",
  caseNotYet: "What the product owner will read. Its checks appear once the interview starts.",
  pieceTitle: (piece: string) => `${piece} so far`,
  pieceIntro: (n: number) => `It is agreed by itself when all ${n} are settled.`,
  afterLock: (pieces: string[]) =>
    `Once this is agreed, ${pieces.join(" and ")} ${pieces.length === 1 ? "is" : "are"} next.`,
  caseIntro: (n: number) =>
    `What the product owner will read. It is agreed by itself when all ${n} are settled.`,
  caseLocked: "Agreed. This is what the product owner reads.",
  caseMark: { met: "Met", partly_met: "Partly met", asking: "Asking now", open: "Open" },
  asking: "Asking now",
  withSomeone: (name: string) => `With ${name}`,
  byYou: "you",
};

/** Needs you's Edits to review and Replies & mentions (revamp R7). */
export const workCopy = {
  editsTitle: "Edits to review",
  editsAbout:
    "Someone edited a PRD section and the Hub has newer text for it. Take the Hub's text or keep the edit.",
  repliesTitle: "Replies & mentions",
  repliesAbout: "Comments and answers in PRDs you're part of, waiting on your reply.",
  noEdits: "No edits wait on you.",
  noReplies: "Nothing waits on your reply.",
  editTitle: (heading: string) => `The Hub has newer text for ${heading}`,
  editWhy: (by: string | null) => (by ? `edited by ${by}` : null),
  accept: "Accept edit",
  keep: "Keep the edit",
  reviewInPrd: "Review in the PRD",
  accepted: "The Hub's text is in the PRD.",
  kept: "Kept the edit.",
  reply: "Reply",
  replyLabel: "Your reply",
  replied: "Replied.",
  cancel: "Cancel",
  open: "Open",
  on: (quote: string) => `on “${quote.length > 60 ? `${quote.slice(0, 60)}…` : quote}”`,
  mention: "Mentioned you",
  readyTitle: "Ready for next step",
  readyAbout: "Your ideas with no questions left. Make each a PRD when you're ready.",
  noReady: "None of your ideas is ready yet.",
  readyLine: "No questions left. Make it a PRD?",
  make: "Make it a PRD",
  made: (code: string) => `It's a PRD now: ${code}.`,
  makeFailed: "Couldn't make it a PRD. Try again.",
  stuckTitle: "Stuck",
  stuckAbout:
    "PRDs you lead, or own with no leader yet, that have waited in PRD for two weeks or more.",
  noStuck: "Nothing you lead is stuck.",
  stuckLine: (days: number) => `In PRD for ${days} days. Still the plan?`,
  acceptForBuilding: "Accept for building",
  acceptedForBuilding: "Moved to Approved.",
  acceptFailed: "Couldn't accept it for building. Try again.",
  someone: "Someone",
  failed: "That didn't go through. Try again.",
};

/** Passing questions and Needs you (chunk 07). */
export const needsYouCopy = {
  title: "Needs you",
  of: (i: number, n: number) => `${i} of ${n} only you can answer`,
  aboutSeconds: (s: number) => `About ${s} seconds`,
  skipNext: "Skip to the next",
  ideaLine: (owner: string, piece: string, checks: string) =>
    `${owner}'s idea · ${piece}${checks ? `, ${checks}` : ""}`,
  passedAgo: (ago: string) => `passed ${ago}`,
  sentBackAgo: (ago: string) => `sent back ${ago}`,
  whyAsking: "Why I'm asking",
  found: "Looked it up first",
  somethingElse: "Something else…",
  passOn: "Pass on…",
  sendBack: (name: string) => `Send back to ${name}`,
  notSure: "Not sure",
  notSureNote: "Anything you do know? (optional)",
  // Audit #27: Not sure confirms, like every other action; these were hardcoded.
  notSureSent: (owner: string) => `Sent back to ${owner} as not sure.`,
  questionForYou: "Question for you",
  whyYou: (why: string) => `Why you: ${why}`,
  theIdeasOwner: "The idea's owner",
  ownWords: "Or answer in your own words",
  send: "Send",
  cancel: "Cancel",
  willSee: (owner: string) => `${owner} will see:`,
  next: (text: string) => `Next: ${text}`,
  thenClear: "Then you're all clear.",
  lastOne: "This is the last one. After it, you're all clear.",
  allClear: "You're all clear",
  allClearWhat: "Nothing is waiting on you. When someone passes you a question, it lands here.",
  cardSoFar: "The card so far",
  openIdea: "Open the idea",
  yourQuestion: "your question",
  notStarted: (names: string) => `Not yet: ${names}`,
  related: "From the interview, about this",
  updates: "Updates",
  noUpdates: "No updates yet.",
  /** 12-14: the idea a passed question is about, opened for context. */
  seeIdea: "See the idea",
  noQuestions:
    "No questions wait on you. When the Hub can't settle something by research, or someone passes you a question, it lands here.",
  markRead: "Mark all read",
  dailyEmail: "A daily email lists what's waiting, on days something is.",
  loadFailed: "Needs you didn't load.",
  retry: "Try again",
  loading: "Loading what's waiting on you…",
  failed: "That didn't go through. Try again.",
  thanks: "Thanks. That's on its way to the idea's owner.",
  queue: "Waiting on you",
  sentBackBadge: "Sent back",
  verdict: { met: "Met", partly_met: "Partly met", missing: "Open" } as Record<string, string>,
  someone: "Someone",
  afterAnswer: "After you answer: ",
  pickLeaderNext: (code: string) => `pick a leader for ${code}`,
  opensHere: " opens here.",
  evidence: "Evidence",
  answersSoFar: "Answers so far",
  /** Revamp R3 (canvas board 3): the list and the one-at-a-time view. */
  line: {
    open: (n: number) => `Open · ${n}`,
    start: "Start with the first →",
    answer: "Answer →",
    passedBy: (name: string, note: string | null) =>
      note ? `Passed to you by ${name}: ${note}` : `Passed to you by ${name}`,
    forPiece: (piece: string) => `for ${piece}`,
    leaderWhy: "They choose how it's built and own the result.",
    note: "Each one opens on its own, with the next one a click away.",
    bar: "Needs you",
    step: (kind: "question" | "decision", i: number, n: number) =>
      `${kind === "question" ? "Question" : "Decision"} ${i} of ${n}`,
    back: "← Back to the list",
    backLabel: "Back to the list",
    skip: "Skip to next →",
    upNext: "Up next in Needs you",
    allDone: "That was the last one. Nothing else needs you.",
  },
  overview: {
    waiting: (n: number) => `${n} waiting on you · newest first`,
    passedToYou: "Questions passed to you",
    sentBackToYou: "Sent back to you",
    interviews: "Interviews for your expertise",
    interviewsWhat: "Interviews sent to you for what you know will land here.",
    decisions: "Decisions",
    passedBy: (name: string) => `${name} passed you a question`,
    sentBackBy: (name: string) => `${name} sent back the question you passed them`,
    you: "you",
    settles: (checks: string) => `Settles: ${checks}`,
    passedTimes: (n: number) => (n === 2 ? "Passed twice" : `Passed ${n} times`),
    answerOrPass: "Answer it, or pass it on",
    locked: "Every section is agreed",
  },
  bet: {
    title: "Outside the strategy bets",
    question: (idea: string) =>
      `"${idea}" doesn't name a strategy bet. Accept it as worth doing outside the bets?`,
    why: (owner: string) => `${owner}'s reason:`,
    theOwner: "The idea's owner",
    accept: "Accept: worth doing outside the bets",
    decline: "Decline: it should name a bet",
    sendDecline: "Send decline",
    noteLabel: "Why it should name a bet (optional)",
    notePlaceholder: "Which bet it might serve",
    accepted: "Accepted. The interview carries on.",
    declined: "Declined. The owner will be asked to name a bet.",
    failed: "Couldn't record your decision. Try again.",
  },
  decision: {
    locked: (ago: string) => `every section agreed ${ago}`,
    open: "Open the PRD",
    choose: "Choose a leader",
    intro: "One person owns it from here: they choose how it's built and own the result.",
    next: (name: string) =>
      `Next, ${name} chooses how it's built. You can change the leader later.`,
    summary: "Summary",
    noCase: "No summary yet.",
    documents: "PRD",
    allLocked: "all agreed",
    someLocked: (locked: number, n: number) => `${locked} of ${n} agreed`,
    row: (met: number, total: number, date: string | null) =>
      date ? `${met} of ${total} · ${date}` : `${met} of ${total}`,
    gone: "This decision isn't waiting on you any more.",
    lockedLabel: "Agreed",
    openLabel: "Open",
  },
  ago: (iso: string | null, now = Date.now()) => {
    if (!iso) return "";
    const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} min ago`;
    const h = Math.round(mins / 60);
    if (h < 24) return `${h} h ago`;
    const d = Math.round(h / 24);
    return d === 1 ? "1 day ago" : `${d} days ago`;
  },
  pass: {
    title: "Pass this question",
    titleOn: "Pass it on",
    to: "Pass to",
    pick: "Pick someone",
    suggested: "Suggested",
    everyone: "Everyone else",
    tagged: (pieces: string[]) => `Answers questions about the ${pieces.join(", ")}`,
    countsAll: "their answer settles it",
    countsSome: "their answer settles part of it",
    countsNone: "you'll confirm their answer",
    note: "Why them, or what to look at (optional)",
    send: "Pass it",
    sent: (name: string) => `Passed to ${name}`,
    nobody: "Nobody else can see the Product Hub yet, so there's no one to pass it to.",
    loading: "Loading people…",
  },
  sendBackDialog: {
    title: (name: string) => `Send it back to ${name}`,
    reason: "Why it isn't yours, or who might know (optional)",
    send: "Send it back",
    sent: (name: string) => `Sent back to ${name}`,
  },
  idea: {
    passTo: "Pass to…",
    passFirst: "This was asked before. Someone else may know it better.",
    out: "With someone else",
    withWhom: (name: string, ago: string) => `With ${name} · ${ago}`,
    sentBack: "Sent back to you",
    passAgain: "Pass to someone else",
    answerHere: "Answer it",
    // Owner, 12-11: "Waiting on someone who knows" read as if it was with someone else. It waits
    // on the owner: say what happened and what they can do.
    stuck: "Still open after two tries",
    stuckWhat:
      "The Hub asked these twice and still has no answer it can use. Have it ask you again, or pass it to someone who knows.",
    stuckContext: (label: string) => `Asked twice · settles ${label}`,
    /** Chunk 10m: the owner takes a stuck check back; the interview asks it again. */
    answerMyself: "Ask me again",
    takenBack: "It's back with you. Its next question will come up in the chat.",
    answeredBy: (name: string) => `Answered by ${name}`,
  },
};

/** The Hub's Roadmap: Opportunities, their case, leader and documents (chunk 08). */
export const roadmapCopy = {
  title: "Roadmap",
  loading: "Loading the Roadmap…",
  /** The Opportunity page while it loads (hub-fixes 12-10: it used to say "the Roadmap"). */
  loadingOpportunity: "Loading the PRD…",
  failed: "The Roadmap didn't load.",
  retry: "Try again",
  oldRoadmap: "Open the old Roadmap",
  /** The Opportunities list in the left panel. */
  panel: {
    title: "PRDs",
    noLeader: "no leader yet",
    pieces: (locked: number, needed: number) => `${locked}/${needed} PRD sections agreed`,
    none: "No PRDs yet. An idea becomes one once every section its type needs is agreed.",
  },
  toolbar: {
    show: "Show",
    filters: "Filters",
    mine: "Mine",
    anyone: "Anyone's",
    ledByMe: "Led by me",
    area: "Area",
    anyArea: "Any area",
    clear: "Clear filters",
    filtersSet: (n: number) => (n === 1 ? "Filters, 1 set" : `Filters, ${n} set`),
  },
  filters: {
    active: "Active",
    needsLeader: "Needs a leader",
    revisiting: "Being revisited",
    all: "All",
    anyType: "Any type",
    anyLeader: "Any leader",
    noLeader: "No leader yet",
    search: "Search PRDs",
  },
  columns: {
    code: "ID",
    title: "PRD",
    type: "Type",
    status: "Status",
    pieces: "PRD",
    leader: "Leader",
    updated: "Updated",
  },
  status: {
    needs_leader: "Needs a leader",
    led: "Led",
    revisiting: "Being revisited",
    settled: "No leader needed",
  } as Record<string, string>,
  piecesAria: (locked: number, needed: number) => `${locked} of ${needed} PRD sections agreed`,
  footer: (shown: number, total: number) =>
    `${shown} of ${total} · ideas still in interview stay in Ideas and Needs you`,
  noMatch: "No PRD matches these filters.",
  preview: {
    openFull: "Open full page",
    close: "Close",
  },
  back: "Roadmap",
  summary: "Summary",
  noCase: "The case hasn't been written down yet.",
  shapedBy: (people: string, answers: number, days: number | null) =>
    [
      `Shaped by ${people}`,
      answers === 1 ? "1 answer" : `${answers} answers`,
      days === null
        ? null
        : `${days === 1 ? "1 day" : `${days} days`} from first message to agreed case`,
    ]
      .filter(Boolean)
      .join(" · "),
  raisedIt: "raised it",
  thanksTo: "Thanks to",
  view: {
    locked: "Agreed",
    open: "Open",
    whyWeBelieve: "Why we believe it",
    analytics: "from analytics",
    tickets: "support tickets",
    raised: "people raised it on their own",
    documents: "Documents",
    allLocked: "all agreed",
    someLocked: (locked: number, n: number) => `${locked} of ${n} agreed`,
    downloadAll: "Download all (.md, .pdf)",
    evidence: "Evidence",
    linkedIdeas: "Linked ideas",
    hypothesis: "Hypothesis",
    hypothesisWhat:
      "What we believe it will change, and how we'll know, isn't recorded in the Hub yet.",
    idea: "idea",
    answers: "answers",
    nobodyYet: "Nobody yet.",
  },
  leader: {
    needs: "Needs a leader",
    /** The one line at the top of the right column. */
    needsSuggested: (name: string) => `Needs a leader · Suggested: ${name}`,
    makeLeader: "Make leader",
    chooseOther: "Choose someone else",
    chooseOtherTitle: "Choose a leader",
    close: "Close",
    choose: "Choose a leader",
    make: (name: string) => `Make ${name} the leader`,
    someoneElse: "Someone else…",
    intro: "One person owns it from here: they choose how it's built and own the result.",
    nextNamed: (name: string) =>
      `Next: ${name} chooses how it's built. You can change the leader later.`,
    suggested: (name: string, why: string | null) =>
      why ? `Suggested: ${name}, who ${why}.` : `Suggested: ${name}.`,
    suggestedFrom: "Suggested from who raised it and who answered",
    others: "Everyone else with the Product Hub",
    next: "The leader chooses how it's built and owns the result. They'll be told.",
    led: (name: string) => `Led by ${name}`,
    chosenBy: (name: string, date: string | null) =>
      date ? `Chosen by ${name} on ${date}` : `Chosen by ${name}`,
    change: "Change leader",
    changeShort: "Change",
    cancel: "Cancel",
    waiting: (name: string | null) =>
      name
        ? `Waiting for ${name} to choose its leader.`
        : "Waiting for someone to choose its leader.",
    why: {
      idea_owner: "You're choosing because it's your idea.",
      product_owner: "You're choosing because you're the product owner.",
      person: "You're choosing because Settings names you for this decision.",
    } as Record<string, string>,
    done: (name: string) => `${name} leads it now`,
    failed: "The leader wasn't saved.",
    loading: "Loading people…",
    nobody: "Nobody else can see the Product Hub yet, so there's no one to choose.",
  },
  /** The one PRD document: the interviewed pieces are its sections. */
  prd: {
    title: "PRD",
    sections: (locked: number, n: number) =>
      n === 0
        ? ""
        : locked === n
          ? n === 1
            ? "1 section, agreed"
            : `all ${n} sections agreed`
          : `${locked} of ${n} sections agreed`,
    row: (met: number, total: number, date: string | null) =>
      date ? `${met} of ${total} · agreed ${date}` : `${met} of ${total} · still open`,
    show: "Read the PRD",
    hide: "Hide the PRD",
    openFull: "Open full page",
    loading: "Loading the PRD…",
    failed: "The PRD didn't load.",
    none: "Nothing written yet.",
    adding: "Adding…",
    added: (label: string) => `${label} added. Its interview starts on the idea page.`,
    addedNotStarted: (label: string) => `${label} added. Start its interview from the idea page.`,
    addFailed: "That section wasn't added. Try again.",
    addHint:
      "Optional for this type of idea. Adding it starts an interview on it; the idea stays a PRD on the Roadmap.",
    optional: "optional",
  },
  documents: {
    title: "Documents",
    hint: (n: number) =>
      n === 1
        ? "agreed, read only if you need the detail"
        : `all ${n} agreed, read only if you need the detail`,
    hintSome: (locked: number, n: number) => `${locked} of ${n} agreed`,
    row: (met: number, total: number, date: string | null) =>
      date ? `${met} of ${total} · agreed ${date}` : `${met} of ${total} · still open`,
  },
  decisions: {
    title: "Latest decisions",
    log: "Decision log",
    all: (n: number) => `All ${n} answers`,
    fewer: "Show fewer",
    none: "No answers recorded yet.",
  },
  history: {
    generated: "Became a PRD",
    moved_back: "A section was reopened; back in interview",
    returned: "Agreed again; a PRD again",
    leader_chosen: "Leader chosen",
    leader_changed: "Leader changed",
    stage_set: "Stage changed",
    released: "Marked released",
    not_pursuing: "Not pursuing",
    reopened: "Reopened",
    archived: "Archived",
    unarchived: "Un-archived",
    details_edited: "Details edited",
    leader_removed: "Leader removed",
    handed_over: "Handed over",
  } as Record<string, string>,
  notFound: "This PRD isn't on the Roadmap.",
  notFoundCode: (code: string) => `We couldn't find ${code} on the Roadmap.`,
  loadFailed: "Couldn't load this PRD.",
  doc: {
    download: "Download",
    copyForClaude: "Copy for Claude Code",
    copied: "Copied. Paste it into Claude Code.",
    downloaded: (file: string) => `Downloaded ${file}.`,
    copyFailed: "Couldn't copy. Download it instead.",
    reopen: "Reopen…",
    onThisPage: "On this page",
    checks: "Checks",
    howWritten: "How it was written",
    howWrittenBody: (met: number, total: number, version: number) =>
      `Written from answers and sources in the interview. ${met} of ${total} checks met, against version ${version} of this section's checks.`,
    optional: "optional",
    nothing: "Nothing recorded yet.",
    backedBy: (sources: string[]) => `Backed by: ${sources.join("; ")}`,
    evidenceToGather: (plan: string) => `Evidence to gather: ${plan}`,
    lockedOn: (date: string | null) => (date ? `Agreed ${date}` : "Agreed"),
    stillOpen: "Still open",
    metaShort: (met: number, total: number, version: number) =>
      `${met} of ${total} checks met · version ${version} of its checks`,
    compare: "Compare versions",
    reopenNote:
      "Reopening a section moves the PRD back into interview until every section is agreed again.",
    loading: "Loading the document…",
    failed: "The document didn't load.",
    claudePromptPrd: (code: string, title: string, markdown: string) =>
      `This is the PRD for ${code} "${title}" from Ally's Product Hub. Read it before you plan the work; don't copy it into the repository. Put ${code} in the title of every pull request for it, so the Product Hub can tell when it has merged.\n\n${markdown}`,
    claudePrompt: (code: string, title: string, piece: string, markdown: string) =>
      `This is the ${piece} for ${code} "${title}" from Ally's Product Hub. Read it before you plan the work; don't copy it into the repository.\n\n${markdown}`,
  },
  verdict: { met: "Met", partly_met: "Partly met", missing: "Missing" } as Record<string, string>,
};

/** The left panel's one list under "Roadmap": a view-and-search field, then rows of one style. */
/** Chunk 10d: the Hub's five stages. */
export const stageLabel: Record<string, string> = {
  to_build: "PRD",
  accepted: "Approved",
  building: "Building",
  released: "Released",
  not_pursuing: "Not pursuing",
  archived: "Archived",
};

/** Chunk 10d: the Opportunity page's Stage, Details and Build & ship cards, menu and comments. */
export const parityCopy = {
  stage: {
    title: "Stage",
    steps: ["PRD", "Approved", "Building", "Released"],
    change: "Change",
    markReleased: "Mark released",
    confirmRelease: "Click again to mark it released",
    released: (date: string | null) => (date ? `Released ${date}.` : "Released."),
    setByHand: (name: string | null, date: string | null) =>
      `Set by hand${name ? ` by ${name}` : ""}${date ? ` on ${date}` : ""}.`,
    worked: "Worked out from the work. Change it by hand if that's wrong.",
    notPursuing: (reason: string) => `Not pursuing: ${reason}`,
    archived: (date: string | null) => (date ? `Archived ${date}.` : "Archived."),
    pick: "Move it to",
    saved: (label: string) => `Moved to ${label}.`,
    failed: "Couldn't change the stage. Try again.",
  },
  details: {
    title: "Details",
    leader: "Leader",
    ledBy: (name: string | null) => `Led by ${name ?? "someone"}`,
    fromOldOwner: "the old Roadmap's owner",
    noLeader: "No leader",
    notNeeded: "No leader needed",
    change: "Change",
    handOver: "Hand over…",
    remove: "Remove",
    goal: "Goal",
    noGoal: "No goal",
    month: "Planned month",
    noMonth: "Not planned",
    size: "Size",
    noSize: "Not sized",
    raisedBy: "Raised by",
    idea: "(idea)",
    failed: "Couldn't save that. Try again.",
  },
  build: {
    title: "Build & ship",
    agent: "Builder agent",
    buildHere: "Build here",
    openInClaude: "Open in Claude Code",
    hubBornNote:
      "Pull requests, releases and the Builder arrive when the old Roadmap moves into the Hub. Until then, open the PRD in Claude Code.",
    noPrs: "No pull requests yet.",
    pr: (n: number, title: string | null, state: string) =>
      [`PR #${n}`, title, state].filter(Boolean).join(" · "),
    release: (service: string, tag: string | null, state: string, date: string | null) =>
      [service, tag, state === "live" ? `live${date ? ` ${date}` : ""}` : state]
        .filter(Boolean)
        .join(" · "),
    liveNotMarked: "Live in production. Waiting to be marked released.",
    notThisIdea: "Not this idea's work",
  },
  menu: {
    label: "More actions",
    copyLink: "Copy link",
    copied: "Link copied.",
    handOver: "Hand over…",
    notPursuing: "Not pursuing…",
    reopen: "Reopen",
    archive: "Archive",
    unarchive: "Un-archive",
    editTitle: "Edit the title",
  },
  /** 12-15: an accepted Opportunity goes to Builder. */
  newOpportunity: {
    open: "Add to Roadmap",
    title: "Add a PRD to the Roadmap",
    intro:
      "For work that's already decided: it skips the interview and starts as a PRD. Its page opens next, to choose who leads it and accept it.",
    titleLabel: "Title",
    problem: "The problem, and for whom",
    problemHint: "Programme managers rebuild quiz results by hand every month…",
    scope: "What's in scope (optional)",
    scopeHint: "A CSV export from the track page. Not a scheduled email.",
    create: "Create",
    cancel: "Cancel",
    created: (code: string) => `${code} created.`,
    failed: "Couldn't create it. Try again.",
  },
  toBuilder: {
    send: "Send to Builder",
    title: "Send to Builder",
    intro:
      "Builder plans and designs from this PRD. A person approves the design before anything is built, and a person merges every pull request.",
    repos: "Repos to build in",
    proposed: "Ticked from what the PRD mentions. Change them if that's wrong.",
    none: "Pick at least one repo.",
    confirm: "Send and open Builder",
    cancel: "Cancel",
    noAccess:
      "Sending needs Builder: the Builder feature toggle and the Builder edit permission. Ask an admin to turn it on.",
    loading: "Loading Builder's repos…",
    failed: "Couldn't send it to Builder. Try again.",
    sent: "Sent to Builder.",
  },
  /** 12-15: the Build card, once it is in Builder. */
  buildCard: {
    title: "Build",
    open: "Open in Builder",
    status: (status: string, prs: number): string => {
      switch (status) {
        case "INTERVIEWING":
          return "Builder is planning it from the PRD.";
        case "PRD_READY":
          return "The plan is ready. Approve its design in Builder to start the build.";
        case "BUILDING":
          return "Building.";
        case "WAITING_FOR_INPUT":
          return "Builder is waiting for an answer.";
        case "COMPLETED":
          return prs
            ? "Built. Its pull requests are below."
            : "Builder finished without a pull request.";
        case "FAILED":
          return "The build stopped. Open Builder to see why and retry.";
        case "CANCELLED":
          return "Stopped in Builder.";
        default:
          return "In Builder.";
      }
    },
    pr: (repo: string, n: number) => `${repo} #${n}`,
    prState: (merged: boolean, state: string | null) =>
      merged ? "merged" : state === "closed" ? "closed" : "open",
    releaseReady: "Its pull requests have merged. Mark it released once it's live.",
    /** 12-23: only its leader marks it released; everyone else reads who that is. */
    releaseWaits: (leader: string | null, merged: boolean) =>
      leader
        ? merged
          ? `Its pull requests have merged. Waiting for ${leader} to mark it released.`
          : `Only its leader, ${leader}, can mark it released.`
        : `${merged ? "Its pull requests have merged. " : ""}Choose a leader, who can then mark it released.`,
    chip: (prs: number, merged: boolean) =>
      merged ? "PRs merged" : prs ? `In Builder · ${prs} PR${prs === 1 ? "" : "s"}` : "In Builder",
  },
  notPursuing: {
    title: "Not pursuing",
    intro: "Say why. The idea's owner is told, and everyone who opens it sees the reason.",
    reason: "Reason",
    templates: [
      "Overlaps with another PRD.",
      "Not enough evidence that people need it.",
      "Doesn't serve this year's goals.",
      "Too small to plan; fix it directly.",
    ],
    confirm: "Not pursuing",
    open: "Not pursuing…",
    cancel: "Cancel",
    done: "Marked Not pursuing.",
    reopened: "Reopened.",
    archived: "Archived.",
    unarchived: "Un-archived.",
  },
  handOver: {
    title: "Hand over",
    intro: "They lead it from now on and are told.",
    pick: "Who leads it now",
    confirm: (name: string) => `Hand over to ${name}`,
    cancel: "Cancel",
    done: (name: string) => `${name} leads it now.`,
    removed: "Leader removed.",
  },
  title: {
    save: "Save",
    cancel: "Cancel",
    label: "Title",
  },
  comments: {
    title: "Comments",
    placeholder: "Comment, or @mention someone",
    send: "Comment",
    none: "No comments yet.",
    failed: "Couldn't send. Your comment is still here.",
    openConversation: "Start the conversation",
  },
  imported: {
    readOnly:
      "From the old Roadmap. You can read it here; changing it needs a role on the old Roadmap.",
  },
};

/** Revamp R4a (canvas "Roadmap", "Roadmap · list", "Roadmap · card"): the board, the list, the panel. */
export const boardCopy = {
  viewLabel: "Show as",
  view: { board: "Board", list: "List" },
  leader: "Leader",
  anyone: "Anyone",
  you: "You",
  noLeader: "No leader yet",
  someone: "Someone",
  showClosed: "Show closed",
  goal: "Product goal",
  allGoals: "All goals",
  amber: "Amber = over 7 days in its column",
  interview: "Interview",
  /** 12-15: the board's columns as tabs on a phone. */
  columnsLabel: "Board columns",
  /** 12-18: a phone's column picker, and the button its filters fold under. */
  columnLabel: "Column",
  filters: "Filters",
  days: (n: number) => `${n}d`,
  empty: "No PRDs yet. An idea becomes one once it's accepted.",
  column: {
    to_build: { name: "PRD", about: "Moved back, not being built yet" },
    accepted: { name: "Approved", about: "Leader picked who builds it" },
    building: { name: "Building", about: "Being built now" },
    released: { name: "Released", about: "Live, newest first" },
    closed: { name: "Closed", about: "Not pursuing or archived" },
  },
  step: {
    to_build: "PRD",
    accepted: "Approved",
    building: "Building",
    released: "Released",
  },
  more: (n: number) => `+ ${n} more`,
  fewer: "Show fewer",
  cols: {
    order: "Order",
    title: "Title",
    code: "Code",
    stage: "Stage",
    days: "Days in stage",
    leader: "Leader",
  },
  /** 12-23: what comes first, over everything open or for the leader picked. */
  order: {
    label: "Order",
    place: (n: number) => `Number ${n} in order`,
    ofOpen: (all: number) => `of ${all} open`,
    byAgent: (why: string) => `Placed by the Hub agent: ${why}`,
    byPerson: (who: string) =>
      who === "You" ? "You put it here, so it stays" : `${who} put it here, so it stays`,
    notYet: "Waiting for the Hub agent to place it.",
    release: "Let the Hub agent place it",
    moved: "Moved. It stays there.",
    released: "The Hub agent places it at its next look.",
    failed: "Couldn't move it. Try again.",
  },
  listCount: (shown: number, all: number, closedShown: boolean) =>
    `${shown} of ${all}${closedShown ? "" : " · Closed hidden"}`,
  close: "Close",
  stageLabel: "Stage",
  answers: (n: number) => `${n} ${n === 1 ? "answer" : "answers"}`,
  panel: {
    leader: "Leader",
    raisedBy: "Raised by",
    goal: "Fits the goal",
    next: "Next step",
    choosesLeader: (who: string) => `${who} chooses its leader`,
    accepts: (who: string) =>
      who === "You" ? "You accept it for building" : `${who} accepts it for building`,
    accept: "Accept for building",
    accepted: "Moved to Approved.",
    acceptFailed: "Couldn't accept it for building. Try again.",
    case: "The case",
    shapedBy: "Shaped by",
    readPrd: "Read the PRD",
  },
};

/** Revamp R5 (canvas "Draft", "Draft · Make it an Opportunity"): an idea as its draft PRD. */
export const draftCopy = {
  title: "PRD",
  settled: (n: number, of: number) => `${n} of ${of} settled`,
  questions: (n: number) => `${n} ${n === 1 ? "question" : "questions"} ↓`,
  openChat: "Open in chat",
  openDraft: "PRD",
  make: "Make it a PRD",
  making: "Making it a PRD…",
  makeWaits: "Every section has to be settled first.",
  notYet: "Not yet",
  makeWhat: "It gets a number and moves to PRD on the Roadmap. You can still edit it.",
  hubChecked: "Hub checked",
  allSettled: (n: number) => `All ${n} PRD ${n === 1 ? "section" : "sections"} settled`,
  made: (code: string) => `It's a PRD now: ${code}.`,
  makeFailed: "Couldn't make it a PRD. Try again.",
  changed: "A section changed meanwhile. Have a look, then try again.",
  state: {
    settled: "Settled",
    confirm: "Proposed · confirm or edit",
    needs_you: "Needs you",
    open: "Open",
  },
  toConfirm: "Proposed · confirm or edit",
  stillOpen: (label: string) => `Still open: ${label.charAt(0).toLowerCase()}${label.slice(1)}.`,
  ownersDraft: (name: string | null) =>
    name ? `${name}’s PRD · you can comment or ask the Hub` : "You can comment or ask the Hub",
  askedOwner: (q: string) => `Asked the owner: ${q}`,
  margin: {
    label: "Comments",
    selection: "Selection",
    askHub: "Ask the Hub",
    comment: "Comment",
    askLabel: "Ask the Hub about this",
    commentLabel: "Comment on this",
    replyLabel: "Reply",
    toHub: "To the Hub",
    forPeople: "Comment for people · the Hub doesn’t reply",
    ask: "Ask",
    reply: "Reply",
    resolve: "Resolve",
    cancel: "Cancel",
    you: "You",
    someone: "Someone",
    hub: "Hub",
    hubWorking: "The Hub is looking…",
    hubFailed: "The Hub couldn’t answer that. Ask again.",
    failed: "Couldn’t save that. Try again.",
    resolved: (n: number) => `${n} resolved`,
    hideResolved: "Hide resolved",
    hint: "Select any text to ask the Hub or comment.",
  },
  research: "What the Hub looked at",
  researched: (n: number) => `✓ Hub · looked at ${n} ${n === 1 ? "source" : "sources"}`,
  /**
   * 12-14: each check as a reader names it: a heading over what settled it, and the question it
   * still asks when open. The check's own label ("Names a real pain or a real gain") is how the
   * Hub grades a draft, not how a person reads one.
   */
  checks: {
    who_it_affects: { heading: "Who it's for", ask: "Who is this for?" },
    pain_or_gain: {
      heading: "The problem",
      ask: "What pain does it take away, or what does it make possible?",
    },
    clear_why: { heading: "Why it matters", ask: "Why does it matter, and why now?" },
    goal_before_solution: {
      heading: "The goal",
      ask: "What should change for people, before we pick a solution?",
    },
    outcome: { heading: "What changes for them", ask: "What will be different for them?" },
    strategic_fit: {
      heading: "Ally goal it serves",
      ask: "Which Ally goal or bet does it serve?",
    },
    names_bet: {
      heading: "Strategy bet",
      ask: "Which strategy bet is it, or why is it worth doing outside them?",
    },
    wont_do_check: {
      heading: "Checked against what Ally won't do",
      ask: "Does it clash with anything Ally has decided not to do?",
    },
    success_signal: { heading: "How we'd know it worked", ask: "How would we know it worked?" },
    success_measure: {
      heading: "How success is measured",
      ask: "Which number tells us it worked?",
    },
    scope_boundary: { heading: "Scope", ask: "Where does the scope stop?" },
    non_goals: { heading: "Not part of this", ask: "What is it not going to do?" },
    independent_evidence: {
      heading: "Evidence",
      ask: "What backs this up, or how would we find out?",
    },
    user_story: { heading: "User story", ask: "Who does what, and to get what?" },
    acceptance_criteria: {
      heading: "How we test it's done",
      ask: "How do we test that it's done?",
    },
    before_after: { heading: "Before and after", ask: "What does it look like before and after?" },
    options_considered: {
      heading: "Options considered",
      ask: "What else did we consider, and why not that?",
    },
    effort: { heading: "Effort", ask: "Roughly how big is it?" },
    held_paths: {
      heading: "What must not change",
      ask: "What must keep working exactly as it does?",
    },
    migrations_rollout: {
      heading: "Rollout",
      ask: "How does it roll out, and is there data to move?",
    },
    screen_states: {
      heading: "Screen states",
      ask: "What does each screen show when empty, loading, failed, partial and full?",
    },
    copy_checked: { heading: "Wording", ask: "Do the words match what people see in Ally?" },
  } as Record<string, { heading: string; ask: string }>,
  stillNeeded: (ask: string) => `Still needed: ${ask}`,
  /** 12-14: the draft beside the chat. */
  panel: {
    title: "PRD",
    button: "PRD",
    buttonProgress: (n: number, of: number) => `${n} of ${of}`,
    close: "Close the PRD",
    pageView: "PRD",
    allSettled: "Every section settled",
    readyLead: "Every section is settled. Read it through, then make it a PRD.",
    settledLead: "Every section is settled.",
    openLead: "What the Hub has written so far. It fills in as you answer in the chat.",
    answerInChat: (q: string) => `Waiting on you in the chat: ${q}`,
    review: "Review the PRD",
  },
};

export const listCopy = {
  fromInterview: "From the interview ›",
};

/** The activity log (chunk 10c): what happened to an idea or Opportunity, newest first. */
export const activityCopy = {
  title: "Activity",
  hide: "Hide activity",
  loading: "Loading activity…",
  failed: "Couldn't load the activity. Try again.",
  retry: "Try again",
  empty: "Nothing has happened here yet.",
  hub: "The Hub",
  hubAgent: "The Hub, for you",
};

/** The top-bar search (chunk 10c): ideas and Opportunities the person may see. */
export const searchCopy = {
  label: "Search the Hub",
  placeholder: "Search ideas or OPP-…",
  searching: "Searching…",
  none: "Nothing you can see matches.",
  failed: "Couldn't search just now.",
  opportunity: "PRD",
  idea: "Idea",
  bug: "Bug",
  /** A bug report's row for someone who can't open Bugs: it is listed, with no link. */
  bugNotOpen: "You can't open Bugs in the Hub.",
};

/** Loading and status lines shared across the Hub (audit 12-10). */
export const liveCopy = {
  loading: "Loading…",
  failed: "Couldn't load this.",
  retry: "Retry",
  saving: "Saving…",
  saved: "Saved",
  needsYouFailed: "Couldn't load what needs you.",
  conversationFailed: "Couldn't load the conversation.",
  caseFailed: "Couldn't load its checks.",
  /** Home, while a new idea's pieces are set up and its first pass starts. */
  settingUp: "Setting it up and looking into it…",
  /** A PRD section whose interview is running. */
  interviewing: "Interviewing…",
  peopleLoading: "Loading people…",
  peopleFailed: "Couldn't load the people you can pick.",
  commentsFailed: "Couldn't load the comments.",
  opportunityFailed: "Couldn't load this PRD.",
  /** The ⋯ menu while its choice saves. */
  doing: {
    archive: "Archiving…",
    unarchive: "Un-archiving…",
    reopen: "Reopening…",
  },
};

/** Chunk 10p: the PRD as a written document (board "Opportunity PRD · document view"). */
export const prdDocCopy = {
  title: "PRD",
  version: "Version",
  /** "3 · 10 Dec, Asha Rao: Shorter summary"; "2 · 10 Dec, the Hub: all sections locked". */
  versionOption: (
    n: number,
    date: string | null,
    label: string,
    author?: { kind: "hub" | "person"; name: string | null },
    summary?: string | null,
  ) =>
    [
      `${n} · ${date ?? ""}`.trim(),
      author
        ? `${author.kind === "hub" ? "the Hub" : (author.name ?? "Someone")}: ${summary || label}`
        : label,
    ]
      .filter(Boolean)
      .join(", "),
  versionShort: (n: number, date: string | null) => `Version ${n}${date ? ` · ${date}` : ""}`,
  sectionsNav: "PRD sections",
  /** 12-15: the header's ⋯, and its short "Updating…" (the full line is its tooltip). */
  more: "More: download, how it was decided",
  updatingShort: (pieces: string[]) => `Updating ${pieces.join(", ")}…`,
  writingShort: "Writing the next version…",
  /** Each section's link: its full name, and the short one a phone shows. */
  nav: {
    summary: ["Summary", "Summary"],
    problem: ["Problem", "Problem"],
    goal: ["Goal and strategy fit", "Goal"],
    scope: ["Scope", "Scope"],
    userStory: ["User story", "User story"],
    acceptance: ["Acceptance criteria", "Criteria"],
    success: ["How we'll know", "How we'll know"],
    evidence: ["Evidence", "Evidence"],
    openQuestions: ["Open questions", "Questions"],
    // Chunk 10t.
    users: ["Users and context", "Users"],
    existing: ["What already exists", "What exists"],
    requirements: ["Requirements", "Requirements"],
    assumptions: ["Assumptions", "Assumptions"],
    // 12-15: the build half.
    configuration: ["Settings and toggles", "Settings"],
    dependsOn: ["Depends on", "Depends on"],
    alternatives: ["Alternatives we dropped", "Alternatives"],
    reach: ["Reach", "Reach"],
  } as Record<string, [string, string]>,
  who: "Who is affected",
  pain: "The pain",
  whyNow: "Why it matters now",
  /** Chunk 10t: Users and context, What already exists, Requirements, Assumptions. */
  situation: "Their situation",
  searched: "What the Hub searched",
  foundNothing:
    "Research found nothing about this in the places it searched (ⓘ). That is not proof nothing is there: check before building.",
  notSearched:
    "The Hub hasn't searched the code, the wiki, the catalogue or the Product Manual for this yet.",
  requirementN: (n: number) => `Requirement ${n}`,
  criteria: "Acceptance criteria",
  howToCheck: "How to check:",
  /** 12-15: under a section the Hub drafted for the build half, until a person edits it. */
  /** 12-24: under a section too few people or sources back, until a person edits it. */
  needsEvidence: "Needs evidence: fewer than 2 people or sources back this so far.",
  proposed: "Proposed by the Hub from the PRD and what research found. Check it before building.",
  inScope: "In scope",
  outOfScope: "Out of scope",
  sources: "Sources",
  writing: "Writing the PRD…",
  writingNext: (n: number) => `Writing version ${n}…`,
  failed: "Couldn't write the PRD",
  loading: "Loading the PRD…",
  loadFailed: "Couldn't load the PRD.",
  nothingYet: (piece: string) => `Nothing is settled yet. ${piece} is still being asked.`,
  nothingLocked: "Nothing is settled yet. Its interview is still asking.",
  /** A section whose pieces have locked, but whose answers say nothing for it. */
  nothingFor: "Nothing in the answers covers this yet.",
  notSettled: (piece: string) => `Not settled yet. ${piece} is still being asked.`,
  notAdded: (piece: string) => `Not part of this PRD: ${piece} hasn't been added.`,
  toInterview: "Go to the interview ›",
  beingUpdated: (pieces: string[], n: number) =>
    `Being updated: ${pieces.join(", ")}. Version ${n} stays the current PRD until it is agreed again.`,
  footer: (checks: number, pieces: number, n: number, date: string | null) =>
    `${checks ? `Written from ${checks} ${checks === 1 ? "check" : "checks"} across ${pieces} ${pieces === 1 ? "section" : "sections"}. ` : ""}Version ${n}${date ? `, ${date}` : ""}.`,
  evidenceToGather: (plan: string) => `Evidence to gather: ${plan}`,
  betLine: (name: string, bet: string | null, date: string | null) =>
    bet
      ? `${name} accepted this as serving the “${bet}” bet${date ? `, ${date}` : ""}.`
      : `${name} accepted this as worth doing outside the strategy bets${date ? `, ${date}` : ""}.`,
  whereItStarts: (label: string) => `Where it starts: ${label}`,
  sideTitle: "PRD sections",
  lockedOn: (date: string | null) => (date ? `agreed ${date}` : "agreed"),
  stillOpen: (met: number, total: number) => `${met} of ${total} · still open`,
  /** 12-10: a person edits a section as Markdown; the Hub never writes over it. */
  edit: "Edit",
  editLabel: (heading: string) => `Edit ${heading}`,
  markdownLabel: (heading: string) => `${heading}, as Markdown`,
  whatChanged: "What changed (optional)",
  whatChangedHint: "One line, shown in the Version menu",
  save: "Save",
  cancel: "Cancel",
  saving: "Saving…",
  saved: (n: number) => `Saved as version ${n}.`,
  saveFailed: "Couldn't save the section.",
  emptyEdit: "Write the section first.",
  editedBy: (name: string | null, date: string | null) =>
    // A section the old Roadmap copy brought: nobody edited it here.
    `${name === "the old Roadmap" ? "From" : "Edited by"} ${name ?? "someone"}${date ? `, ${date}` : ""}`,
  hubHasNew: "the Hub has new material",
  review: "Review",
  hideReview: "Hide",
  reviewIntro:
    "The Hub wrote this from the interview after your edit. Your text stays until you choose.",
  useHub: "Use the Hub's text",
  keepMine: "Keep mine",
  reviewFailed: "Couldn't save your choice.",
  checkView: {
    sameAs: (label: string) => `Same answer as under “${label}”.`,
  },
};

// ---------------------------------------------------------------------------------------------
// One shared decision card (10 Dec boards A–D, F §4): every "something waits on you" moment.
// ---------------------------------------------------------------------------------------------

/** The shared decision card and the places that use it (boards A, B, C, D, F §4). */
export const decisionCardCopy = {
  kind: {
    question: "Question",
    confirm: "Confirm",
    decision: "Decision",
    review: "Review",
    pass: "Pass to",
  },
  recommended: "Recommended",
  somethingElse: "Something else, or correct it",
  correctIt: "Correct it in your own words",
  confirm: "Confirm",
  confirmN: (n: number) => (n === 1 ? "Confirm 1 answer" : `Confirm ${n} answers`),
  send: "Send",
  passTo: "Pass to…",
  passOn: "Pass on…",
  passToNamed: (name: string) => `Pass to ${name}`,
  sendBack: (name: string) => `Send back to ${name}`,
  notSure: "Not sure",
  skip: "Skip",
  cancel: "Cancel",
  answered: "Answered:",
  undo: "Undo",
  context: "Context ›",
  hideContext: "Context ‹",
  /** A confirm reads like every other card: one option picked, the rest listed. */
  confirmHint: "I think this is it. One tap settles the check; pick another or correct it below.",
  pickAll: "Pick all that fit",
  pickOne: "Pick one",
  freeText: "Nothing to propose",
  freePlaceholder: "In your own words",
  quoteFrom: (name: string, words: string) => `${name}: “${words}”`,
  firstName: (name: string | null | undefined) => (name ?? "Someone").split(/\s+/)[0],
  /** "Not quite" on a worked-out line (board A, table row 4). */
  notQuite: {
    context: (piece: string) => `Worked out · ${piece}`,
    question: "Is this right?",
    hint: "Keep it, or say what's wrong. Sending it back asks this check again.",
    keep: "Yes, keep it",
    keepWhat: "It stays settled",
    askAgain: "No, ask me again",
    askAgainWhat: "The check opens and the interview asks it again",
    box: "Say what's wrong, or correct it",
  },
  /** People as options: Pass to… itself (board A, last table row). */
  pass: {
    // An action on the card above, not a question to answer (owner, 12-11: it read like one).
    context: "They'll find it in Needs you and answer it there.",
    question: "Pick who gets it",
    reason: (tags: string[], counts: string) =>
      [tags.length ? `Answers questions about the ${tags.join(", ")}` : null, counts]
        .filter(Boolean)
        .join(" · "),
    suggestedReason: "Settings lists them for this.",
    box: "Why them, or what to look at (optional)",
  },
  /** Pick a leader (boards A, B, D). */
  leader: {
    contextRest: (title: string) => `· ${title}`,
    openPrd: "Open PRD",
    back: "Back to Decisions",
    question: (code: string) => `Who leads ${code}?`,
    hint: "They choose how it's built and own the result. You can change the leader later.",
    changeHint: "The new leader chooses how it's built from here. They'll be told.",
    suggestedReason: "Suggested from who raised it and who answered.",
    someoneElse: "Someone else: type a name",
    noMatch: (q: string) => `Nobody with the Product Hub matches “${q}”.`,
    pickSomeone: "Pick someone",
    answered: (name: string, code: string) => `${name} leads ${code}`,
  },
  /** Outside the strategy bets (boards A, B). */
  bet: {
    context: (owner: string) => `Outside the strategy bets · ${owner}'s idea`,
    hint: "Your call as product owner, so nothing is recommended.",
    acceptWhat: "The interview carries on",
    declineWhat: "The owner is asked to name one",
    box: "Why (optional): which bet it might serve, or what's missing",
  },
  /** A passed or sent-back question in Needs you (board B). */
  held: {
    passedBy: (name: string) => `${name} passed you a question`,
    sentBackBy: (name: string) => `${name} sent back the question you passed them`,
    chain: (names: string) => `${names} → you`,
    willSee: (owner: string, credit: string) => `${owner} will see: “${credit}”`,
    whyYou: (why: string) => `Why you: ${why}`,
    found: (note: string) => `Looked it up first: ${note}`,
    sentBackNamed: (name: string) => `Sent back to ${name}`,
  },
  /** A Pieces review: reopen a locked piece (board A). */
  review: {
    context: (by: string) => `${by} proposes reopening an agreed section`,
    question: (piece: string) => `Reopen “${piece}”?`,
    keep: "Keep it agreed",
    keepWhat: "The PRD stays as written",
    reopen: "Reopen it",
    reopenWhat: "Its checks are asked again; the PRD section waits",
    kept: "Kept agreed.",
  },
  /** The PRD's "the Hub has new material", inline (board D). */
  prd: {
    context: (who: string, date: string | null) =>
      `${who}${date ? `, ${date}` : ""} · a later pass wrote new text from the interview`,
    edit: (name: string | null) => `${name ?? "Someone"}'s edit`,
    question: "Keep your text, or use the Hub's?",
    keepWhat: "Your edit stays; the Hub's text is dropped",
    keepReason: "People's words win unless you choose the Hub's.",
    hubWhat: "The section takes the Hub's text and its sources",
    showHub: "Show the Hub's text ›",
    hideHub: "Hide the Hub's text",
    version: (n: number) => `Version ${n}`,
  },
  /** Needs you with inline cards (boards B, C). */
  needs: {
    sub: (n: number) =>
      n === 0 ? "Nothing is waiting on you" : `${n} waiting on you · answer here, nothing to open`,
    updatesTitle: (n: number) => `Updates · ${n}`,
    markAllRead: "Mark all read",
    markRead: "Mark as read",
    betTitle: "Accept outside the bets?",
  },
  /** The Opportunity's right column (board F §4). */
  /** "Researched before asking anything", as one line (board F §3, Proposed). */
  research: {
    lookedAt: (n: number) => (n === 1 ? "Looked at 1 source" : `Looked at ${n} sources`),
    see: "See",
    hide: "Hide",
  },
  opportunity: {
    details: "Details",
    notPlanned: "not planned",
    notSized: "not sized",
    howDecided: "How it was decided ›",
    howDecidedOpen: "How it was decided ‹",
    howDecidedWhat: "Each check with its answers and sources, and the decision log",
    openInterview: "Open the interview ›",
    buildLater: "Build & ship shows here once it has a pull request or a release.",
    buildShow: "Build & ship ›",
    buildHide: "Build & ship ‹",
    buildNone: "No pull request or release yet",
  },
};

/**
 * The Hub's shell, decluttered (boards E and F, 10 Dec): the collapsible panel and its rail, the
 * update toast, Home's waiting line, the idea page's checks chip, the Old Roadmap tools
 * group, and hints shown only the first times.
 */
export const shellCopy = {
  /** 12-15: Recent chats as the Hub's right rail. */
  recent: {
    show: "Show recent chats",
    hide: "Hide recent chats",
    none: "Your ideas show here once you share one.",
  },
  rail: {
    openMenu: "Open the menu",
    collapse: "Collapse the menu",
    roadmap: "Roadmap",
    roadmapTip: "Roadmap · opens the list",
  },
  /** The open panel's right edge (board H §2). */
  resize: {
    label: "Resize the panel",
    tip: "Drag to resize · double-click to reset",
  },
  /** The unread updates at the bottom of Home (12-23). */
  toast: {
    view: "View",
    dismiss: "Dismiss",
    justNow: "just now",
    more: (n: number) => (n === 1 ? "and 1 more" : `and ${n} more`),
  },
  waiting: {
    line: (n: number) => (n === 1 ? "1 waiting on you" : `${n} waiting on you`),
    answer: "Answer now ›",
  },
  checks: {
    chipLabel: (settled: number, total: number) =>
      `Checks: ${settled} of ${total} settled. Show the list`,
  },
  hints: {
    /** What the reply box says once its hint has been shown twice (board F §5). */
    replyPlaceholder: "Reply, or tell the Hub something new",
  },
};

/** Board I, research you can watch: the live box while a run works (home/ResearchLive.tsx). */
/** Revamp R9: an Opportunity's chat, reopened (canvas "Revamp · act first", ChatReopened). */
export const oppChatCopy = {
  chip: (code: string) => `${code} · PRD`,
  openPrd: "Open the PRD",
  summary: (when: string, researched: boolean, answered: number, code: string) =>
    [
      when,
      [
        researched ? "researched" : null,
        answered > 0 ? `${answered} question${answered === 1 ? "" : "s"} answered` : null,
        `made ${code}`,
      ]
        .filter(Boolean)
        .join(", "),
    ]
      .filter(Boolean)
      .join(" · "),
  showEarlier: "Show earlier messages",
  hideEarlier: "Hide earlier messages",
  label: "Message the Hub about this PRD",
  placeholder: "Ask, or say what changed",
  sending: "Sending…",
  sendFailed: "Couldn't send it. Your words are still in the box.",
  working: "Looking into it…",
  failed: "The Hub couldn't answer that. Ask again in a moment.",
  you: "You",
  suggested: (heading: string) => `Suggested edit · ${heading}`,
  fromChat: (by: string | null) =>
    by
      ? `Suggested edit · from ${by === "You" ? "your" : `${by}'s`} message in the chat`
      : "Suggested edit · from the chat",
  accept: "Accept edit",
  reject: "Reject",
  review: "Review in the PRD",
  accepted: "Accepted. The PRD has this edit now.",
  rejected: "Rejected. The PRD stays as it was.",
  closed: "No longer waiting: it was decided in the PRD, or the PRD changed since.",
  acceptFailed: "Couldn't take the edit. Refresh and try again.",
  rejectFailed: "Couldn't reject the edit. Refresh and try again.",
  waitingForEditor: "Waiting for the idea's owner or the PRD's leader.",
  /** 12-15: the chat points at the edit; it waits highlighted in the PRD beside it. */
  pointer: (heading: string) => `I suggested an edit to ${heading}. It's highlighted in the PRD.`,
  pointerDone: (heading: string) => `I suggested an edit to ${heading}.`,
  showInPrd: "Show it",
  suggestedTag: "suggested edit",
  /** The PRD's header line on the chat-and-PRD page. */
  leaderLine: (name: string | null) => (name ? `Leader ${name}` : "No leader yet"),
  buildLine: (status: string | null) => `Build: ${status ?? "not sent"}`,
  buildShort: (status: string): string => {
    switch (status) {
      case "INTERVIEWING":
        return "planning";
      case "PRD_READY":
        return "plan ready";
      case "BUILDING":
        return "building";
      case "WAITING_FOR_INPUT":
        return "waiting for an answer";
      case "COMPLETED":
        return "built";
      case "FAILED":
        return "stopped";
      case "CANCELLED":
        return "cancelled";
      default:
        return "in Builder";
    }
  },
  chatTitle: "Chat",
  /** 12-15: the Chat | PRD switch on a phone. */
  paneLabel: "Show",
};

export const researchLiveCopy = {
  title: "Researching your idea",
  /** Revamp R9 (Chat board): right after the words were read as an idea. */
  freshTitle: "This sounds like an idea. Researching it first.",
  freshAbout:
    "I'll write a PRD from what I find and only ask what I can't look up. Keep chatting, or leave: it carries on.",
  aboutAMinute: "about a minute",
  notAnIdea: "Not an idea, just chat",
  starting: "Getting started",
  then: "Then: writing the questions only you can answer",
  drafting: "Writing the questions only you can answer",
  /** Revamp R9: the last step, now that research ends in a draft PRD. */
  writing: "Writing the PRD",
  longRun:
    "Still working — you can leave; it carries on and Ideas will show the questions when you're back.",
};

/** 12-14: a check as a reader names it ("The problem"), wherever a check heads a section. */
export const checkHeading = (key: string, label: string): string =>
  (draftCopy.checks as Record<string, { heading: string } | undefined>)[key]?.heading ?? label;

/**
 * 12-15 (plan.md HP11): a manual Opportunity ends in the product owner's decision. The creator's
 * chat says where it stands; the owner decides on its own page; Decisions lists everything that
 * waits on me, each row naming its kind. Canvas "Product Hub · Product owner decisions".
 */
export const ownerDecisionCopy = {
  draft: {
    title: "PRD",
    sub: "Written from research · updates with each answer",
    empty: "The PRD appears here once research has something to say.",
    coming: "Your PRD will appear here once the first answers are in.",
    writing: "Writing the PRD…",
    show: "PRD",
    hide: "Chat",
  },
  chat: {
    intro: "A few things only you can settle — one at a time.",
    sending: "Everything is settled. Sending it to the product owner…",
    sent: "Everything is settled. It's gone to the product owner.",
    sentWho: (names: string) =>
      `${names} will accept it and assign it, or send it back with feedback. You'll hear back here and in your updates.`,
    keepRefining: "You can keep refining the PRD while it waits; they see the latest version.",
    waitingOthers: "Everything this idea needs is agreed. It's with the product owner.",
    accepted: "PRD created:",
    acceptedPerson: (by: string, who: string) =>
      `${by} accepted it and assigned it to ${who}. It's in Approved on the Roadmap.`,
    acceptedBuilder: (by: string) => `${by} accepted it and sent it to Builder.`,
    closedHere: "This chat is closed. Changes now happen on the PRD.",
    rejected: (by: string) => `${by} didn't take this on. Their feedback:`,
    rejectedNext: "It's closed. You can reopen it, change it and send it again.",
    reopen: "Reopen and refine",
    sendAgain: "Send it again",
    sendingAgain: "Sending…",
    sentAgain: "Sent to the product owner again.",
    sendAgainAsk:
      "It's settled again. Send it back to the product owner when it's ready; they'll see their earlier feedback beside it.",
    failed: "That didn't go through. Try again.",
    someone: "The product owner",
  },
  /** 12-22: what the person said and what the agent wrote, before it is sent and when it is decided. */
  parts: {
    heading: "What goes to the product owner",
    ask: "Check what the Hub wrote, change anything that is wrong, then send it to the product owner.",
    byAgent: "Written by the agent",
    byYou: "Your words",
    byPerson: (name: string) => `${name}'s words`,
    open: "Open question",
    conflict: "Goes against the strategy",
    remark: "The agent's view",
    conflictNote: "You can still send it. The product owner decides.",
    from: (sources: string[]) => `From ${sources.join(", ")}`,
    change: "Change",
    changeOf: (label: string) => `Change ${label}`,
    answer: "Answer it",
    answerOf: (label: string) => `Answer ${label}`,
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    failed: "We could not save that. Your words are still here. Please try again.",
    send: "Send to the product owner",
  },
  change: {
    placeholder: "Ask for a change in your own words",
    placeholderWaiting: "Keep refining while it waits",
    label: "Ask for a change",
    working: "Changing the PRD…",
    applied: (heading: string) => `Updated ${heading}.`,
    failed: "That didn't change the PRD. Try again.",
  },
  decide: {
    waiting: "Waiting for your decision",
    decided: "Decided",
    from: (name: string, when: string) => `From ${name} · sent ${when}`,
    round: (n: number) => `Sent again (round ${n})`,
    toWeigh: "Before you decide",
    whoWrote: (n: number) => `Who wrote what (${n})`,
    earlier: "Your earlier feedback",
    accept: "Accept…",
    reject: "Reject…",
    acceptTitle: "Accept and assign",
    acceptWho: "Who builds it? Accepting needs one.",
    person: "A person",
    personHint: "It moves to Approved and lands in their Decisions to carry on.",
    personPick: "Person",
    personPlaceholder: "Choose a person",
    builder: "Builder",
    builderHint: "Opens Send to Builder: repos ticked from the PRD, you confirm.",
    acceptGo: "Accept and assign",
    accepting: "Accepting…",
    cancel: "Cancel",
    firstWins:
      "Any product owner can decide; the first decision settles it and the card leaves the others' Decisions. The creator is told either way.",
    rejectTitle: "Reject this PRD",
    rejectBody: (name: string) =>
      `${name} sees your feedback in their chat, and the item moves to Closed. They can reopen it, refine it and send it again.`,
    feedback: "Feedback (required)",
    feedbackNote:
      "Feedback is also kept as raw material for the weekly agent that will suggest PRDs later.",
    rejectGo: "Reject and send feedback",
    rejecting: "Sending…",
    rejected: "Sent back with your feedback.",
    acceptedTo: (code: string) => `Accepted: ${code}`,
    alreadyDecided: (who: string, how: string) => `${who} ${how}.`,
    accepted: "accepted it",
    sentBack: "sent it back",
    notFound: "We couldn't find that decision.",
  },
  decisions: {
    tab: "Decisions",
    title: (n: number) => (n === 1 ? "1 thing waits on you" : `${n} things wait on you`),
    none: "Nothing waits on you.",
    sub: "One list. Each row says what kind of thing it is.",
    show: "Show",
    all: "All kinds",
    footer:
      "Each card leaves the list when it's done; a product owner decision also leaves the other owners' lists once one of you decides.",
    kinds: {
      owner: "Product owner decision",
      assigned: "Assigned to you",
      question: "Question for you",
      decision: "Decision",
      leader: "Choose a leader",
      edit: "Edit to review",
      reply: "Reply or mention",
      ready: "Ready to send again",
      stuck: "Stuck",
      bug: "Bug",
      // Chunk 13g: the Hub agent's drafts.
      draftQuestion: "Question on a PRD from the agent",
      generated: "PRD from the agent",
      // Decisions is the one place: the Hub agent's ideas and suggestions are cards too.
      candidate: "Idea from the Hub agent",
      proposal: "Suggestion from the Hub agent",
    },
    /** 12-22 (Decisions redesign): the tag on each card. */
    tags: {
      owner: "Manual PRD",
      generated: "PRD from the Hub agent",
      draftQuestion: "Question from the Hub agent",
      candidate: "Idea from the Hub agent",
      proposal: "Suggestion from the Hub agent",
      assigned: "Assigned to you",
      question: "Question for you",
      leader: "Choose a leader",
      bet: "Outside our strategy",
      bug: "Bug",
      edit: "Edit to review",
      reply: "Reply or mention",
      ready: "Your idea, ready to send",
      stuck: "PRD that's stuck",
    },
    /** 12-24: decided on the card; Context opens the full page. */
    accept: "Accept",
    reject: "Reject",
    contextButton: "Context",
    actions: {
      decide: "Decide",
      open: "Open",
      answer: "Answer",
      review: "Review",
      reply: "Reply",
      send: "Open",
    },
    fromLine: (name: string, when: string) => `From ${name} · ${when}`,
    sentAgainLine: (name: string) => `From ${name} · sent again after your feedback`,
    acceptedBy: (name: string) => `Accepted by ${name} · Approved`,
  },
  settings: {
    title: "Product owners",
    remove: "Remove",
    add: "Add a product owner",
  },
};

/** 12-28 (canvas "Product Hub · design", page Old ideas): the order of Decisions, and deciding fast. */
export const decisionOrderCopy = {
  strongest: "strongest first",
  why: {
    title: "Why it's here",
    people: (n: number) => (n === 1 ? "One person raised it" : `${n} people raised it`),
    alone: "nothing else points to it yet",
    also: (n: number) =>
      n === 1 ? "one other source points to it" : `${n} other sources point to it`,
    found: (n: number) =>
      n === 1 ? "The Hub agent found it in one source." : `The Hub agent found it in ${n} sources.`,
    newNotes: (n: number) =>
      n === 1
        ? "A new note about it has come in since."
        : `${n} new notes about it have come in since.`,
    lane: (s: string) => `It fits our strategy: “${s}”`,
    like: (t: string, accepted: boolean) =>
      `It's like “${t}”, which was ${accepted ? "accepted" : "turned down"}.`,
  },
  notNow: "Not now",
  putOff: "Put off earlier. Nothing new has come in since.",
  putOffDone: "Moved to the back. It comes back up when something new supports it.",
  undo: "Undo",
  reject: {
    why: "Why?",
    reasons: {
      not_priority: "Not a priority",
      already_have: "We already have this",
      off_strategy: "Doesn't fit our strategy",
      unclear: "Too unclear",
      other: "Other",
    },
    comment: "Add a comment (optional)",
    words: "Say why",
    go: "Reject",
    going: "Rejecting…",
    done: "Rejected. The Hub agent learns from your reason.",
  },
};

/**
 * Chunk 13g: the Hub agent (canvas "Product Hub · design", page Agent-generated opportunities). It
 * proposes Opportunities as draft PRDs with questions; the product owners decide. Plain words only:
 * no run ids, no source refs, no gate.
 */
/** Settings › Agent, "Which models it uses" (12-17). */
export const hubModelsCopy = {
  promptWins:
    "A model set on one of the Hub's prompts in the Skills Store still wins, for that one step.",
  addModels: "Add or turn off models in Providers › Language Models.",
  roles: {
    drafter: {
      label: "Writing and research",
      hint: "Interviews, Ideas, and the PRDs the agent writes.",
    },
    critic: {
      label: "Grading",
      hint: "Decides whether an answer meets a check. It must be a different model from writing.",
    },
    backup: {
      label: "Backup",
      hint: "Tried once when another model fails.",
    },
  },
  defaultOption: (label: string) => `Default: ${label}`,
  sameModel: "Grading must use a different model from writing.",
  /** 12-17: an OpenRouter catalog model, labelled so it reads apart from the same model direct. */
  viaOpenRouter: (label: string) => `${label} · via OpenRouter`,
  backupSameRoute:
    "Writing and Backup both go through OpenRouter, so if OpenRouter is down both fail. Pick a direct model for Backup.",
  noChoices:
    "No models to pick yet. Models need a price and must run in both the AI service and the backend.",
};

/** The bar a Settings page shows while it has edits (12-23). */
export const settingsBarCopy = {
  label: "Changes to save",
  count: (n: number) => (n === 1 ? "1 change to save" : `${n} changes to save`),
  /** "Opportunities a day, at most: 20 now, 10 after". */
  change: (name: string, was: string, now: string) => `${name}: ${was} now, ${now} after`,
  /** In History: "Opportunities a day, at most: 20 to 10". */
  changed: (name: string, was: string, now: string) => `${name}: ${was} to ${now}`,
  emptyNumber: "Fill in every number before saving.",
  leastOverMost: (what: string) => `${what}: the least can't be more than the most.`,
  save: "Save",
  saving: "Saving…",
  discard: "Discard",
  history: "History",
};

/** Settings › Opportunities (12-25; "How things get decided" until then). */
export const decisionRulesCopy = {
  title: "PRDs",
  intro: "What every PRD needs, whoever writes it.",
  loading: "Loading what PRDs need",
  loadFailed: "We couldn't load this page.",
  retry: "Try again",
  edit: "Edit",
  editNamed: (name: string) => `Edit ${name}`,
  definitions: {
    title: "What a good one looks like",
    summary: (points: number, words: number, examples: number) =>
      `${points === 1 ? "1 point" : `${points} points`}, ${words} words defined, ${
        examples === 0 ? "no examples yet" : examples === 1 ? "1 example" : `${examples} examples`
      }`,
    good: "A good PRD",
    editGood: "Edit what makes a good PRD",
    points: "What makes a PRD good",
    pointsHelp: "One point per line, most important first",
    tooBig: "Too big when",
    tooSmall: "Too small when",
    wordsTitle: "What our words mean",
    words: { note: "Note", theme: "Subject", idea: "Idea", opportunity: "PRD", bug: "Bug" },
    is: "What it is",
    isNot: "What it is not",
    examples: "Examples",
    noExamples: "None yet. Real ones you accepted or rejected teach the agent most.",
    addExample: "Add example",
    editExample: "Edit example",
    example: "The PRD, as it was written",
    verdict: "Is it a good one?",
    isGood: "Good",
    isNotGood: "Not good",
    why: "Why",
    removeExample: "Remove example",
  },
  checks: {
    title: "Checks",
    summary: (manual: number, agent: number) =>
      `${manual} for manual PRDs, ${agent} for agent ones`,
    note: "On its own PRDs, the agent tries every check first. If it can't work one out, it asks the people listed for that topic in",
    people: "People",
    requiredUnless: "Every check is required unless it says optional.",
    add: "Add a check",
    check: "Check",
    who: "Who answers",
    manual: "Manual PRDs",
    agent: "Agent PRDs",
    needed: "Needed",
    tick: (list: string, label: string) => `${list}: ${label}`,
    required: "Required",
    optional: "Optional",
    /** Who answers, on a row. */
    owner: "Idea owner",
    worksItOut: "Agent works it out",
    agentShort: "Agent",
    someone: "Someone else",
    /** A row on a phone: who answers, then where the check applies. */
    both: "Manual and agent PRDs",
    nowhere: "Not used",
    line: (who: string, where: string, required: boolean) =>
      [who, where, required ? null : "Optional"].filter(Boolean).join(" · "),
  },
  panel: {
    edit: "Edit check",
    add: "Add a check",
    label: "Check",
    what: "What must be true",
    appliesTo: "Applies to",
    manualAbout: "Someone writes it, and the interview covers this check.",
    agentAbout: "The agent proposes it from notes and its other sources.",
    who: "Who answers",
    worksItOut: "The agent works it out",
    /** What happens when it can't: agent opportunities ask someone, manual ones don't. */
    asks: (topic: string, names: string) =>
      `If it can't, it asks whoever answers about the ${topic}: ${names}.`,
    asksNobody: "If it can't, that stays an open question in the PRD.",
    asksBoth: (topic: string, names: string) =>
      `If it can't, an agent PRD asks whoever answers about the ${topic}: ${names}. On a manual one it stays an open question in the PRD.`,
    owner: "The idea's owner",
    ownerAbout: "They're asked every time.",
    ownerBoth:
      "They're asked every time. An agent PRD has no idea owner, so there the agent works it out.",
    someone: "Someone else",
    someoneAbout: "Choose a role or person, for this check only.",
    someoneAgent:
      "Choose a role or person, for this check only. They're asked if the agent can't work it out.",
    someoneBoth:
      "Choose a role or person, for this check only. They're asked every time on a manual PRD, and if the agent can't work it out on its own.",
    pick: "Role or person",
    change: "Change",
    required: "Required",
    requiredAbout: "It can't go for a decision until this is met.",
    done: "Done",
    cancel: "Cancel",
    close: "Close",
    remove: "Remove check",
    nowhere: "Choose manual PRDs, agent PRDs or both.",
    nobody: "Choose who answers.",
  },
  questions: {
    title: "Questions",
    summary: (most: number) => `Up to ${most} for each PRD`,
    legend: "Questions for each PRD",
    least: "At least",
    most: "At most",
    note: "Past the most, the rest is an open question in the PRD.",
    leastName: "Questions for each PRD, at least",
    mostName: "Questions for each PRD, at most",
  },
  changes: {
    added: (label: string) => `Added: ${label}`,
    removed: (label: string) => `Removed: ${label}`,
    reworded: (label: string) => `Reworded: ${label}`,
    applies: (label: string) => `${label}, applies to`,
    who: (label: string) => `${label}, who answers`,
    needed: (label: string) => label,
    order: "The checks are in a different order",
    word: (word: string) => `Reworded: what ${word} means`,
    good: "What makes a PRD good",
    size: "When one is too big or too small",
    examplesName: "Examples",
    examplesEdited: "An example changed",
    questions: "Questions for each PRD",
  },
  warnings: {
    noneRequired: (list: string) => `${list} need at least one required check.`,
    nowhere: (label: string) => `${label}: tick manual or agent PRDs, or remove the check.`,
    wordMissing: (word: string) => `${word}: say both what it is and what it is not.`,
    noPoints: "Say at least one thing that makes a PRD good.",
    tooManyPoints: (n: number) => `What makes a PRD good: keep to ${n} points or fewer.`,
    longPoint: (n: number) => `What makes a PRD good: keep each point under ${n} letters.`,
    noSize: "Say when a PRD is too big and when it is too small.",
    nobodyAsked:
      "On a manual PRD nobody is asked anything, so the agent works from the first message alone.",
    range: (name: string, lo: number, hi: number) => `${name}: choose from ${lo} to ${hi}.`,
  },
  saved: "Saved. Ideas already being interviewed keep the checks they started with.",
  saveFailed: "We couldn't save this. Try again.",
  history: {
    version: (n: number) => `Version ${n}`,
    inUse: "In use",
    restore: "Restore",
    restoreNote: "Restoring fills the page with that version. Nothing changes until you save.",
    firstVersion: "What the Hub used before this page",
    setUp: "Set up with the first definitions",
    keptDefinitions:
      "That version is from before definitions, so the ones on the page stay as they are.",
    savedBy: (name: string, when: string) => `${name}, ${when}`,
    someone: "Someone",
    failed: "We couldn't load that version. Try again.",
    loadFailed: "We couldn't load the history.",
    none: "No changes yet.",
  },
};

export const hubAgentCopy = {
  written: "Written by the Hub agent",
  from: "From the Hub agent",
  draft: {
    notFound: "We couldn't find that PRD.",
    proposed: (when: string) => `Proposed ${when} · PRD, not yet accepted`,
    /** Piece 12: the one provenance line on a draft that answers the Opportunity case. */
    proposedBy: (when: string, type: string | null) =>
      `Proposed by the Hub agent, ${when}${type ? ` · ${type}` : ""} · not yet accepted`,
    sections: {
      summary: "Summary",
      problem: "Problem",
      users: "Users and context",
      goal: "Goal and strategy fit",
      scope: "Scope",
      success: "How we'll know it worked",
      evidence: "Evidence",
      openQuestions: "Open questions",
    } as Record<string, string>,
    sources: (n: number) => (n === 1 ? "1 source" : `${n} sources`),
    sourcesOf: (n: number, section: string) =>
      `${n === 1 ? "1 source" : `${n} sources`} for ${section}`,
    whereFrom: "Where this came from",
    moreSources: (n: number) => `${n} more`,
    noSource: "No source yet",
    notAnswered: "Not answered yet",
    /** 12-23: what the product owner reads before deciding. */
    stories: "Who will be able to do what",
    noStories: "The agent didn't write this part.",
    existing: "What Ally already has",
    noExisting: "The agent didn't find anything. That doesn't mean there is nothing.",
    existingFrom: "Read in the code and docs",
    notIncluded: "Not included",
    noNotIncluded: "Nothing was ruled out.",
    notMet: (why: string) => `The agent's own check: not met yet.${why ? ` ${why}` : ""}`,
    trying: "Trying something new",
    why: "Why the Hub agent wrote it",
    answers: "Questions the Hub agent asked",
    noWait: "You can accept or reject without waiting for these.",
    answered: "Answered",
    expired: "Not answered in time",
    waitingOn: (names: string) => `Waiting on ${names}`,
    states: {
      candidate: "Idea, not written yet",
      asking: "Asking questions",
      with_owner: "Waiting for a product owner",
      accepted: "Accepted",
      rejected: "Rejected",
      dropped: "Not written",
      waiting: "Waiting for an answer",
      declined: "Turned down",
      later: "Saved for later",
      lapsed: "Set aside",
    } as Record<string, string>,
    sourceKinds: {
      notes: "Note",
      pm_agent: "PM Agent",
      bug_hunter: "Bug",
      ux_signals: "UX signal",
      issue_reports: "Reported issue",
      web: "Web",
      roadmap_ideas: "Roadmap idea",
      feedback: "Earlier feedback",
      opportunity: "PRD",
      strategy_questions: "Strategy question",
      shipped: "Shipped",
      draft_answers: "Answer to a PRD",
      hub_questions: "Asked in the Hub",
      quality_judges: "Quality judges",
      org_usage: "Usage by organisation",
      ai_costs: "AI costs",
      unused_code: "Unused code",
      watch_list: "Watch list",
      analytics: "Analytics",
      codebase: "Code and docs",
      context_library: "Context Library",
    } as Record<string, string>,
    openCode: (code: string) => `Open ${code}`,
    /** "2 notes, 1 web page": how many sources of each kind a draft cites. */
    mix: (kind: string, n: number) => {
      const [one, many] = {
        notes: ["note", "notes"],
        pm_agent: ["PM Agent finding", "PM Agent findings"],
        bug_hunter: ["bug", "bugs"],
        ux_signals: ["UX signal", "UX signals"],
        issue_reports: ["reported issue", "reported issues"],
        web: ["web page", "web pages"],
        roadmap_ideas: ["Roadmap idea", "Roadmap ideas"],
        feedback: ["earlier feedback", "earlier feedback"],
        opportunity: ["PRD", "PRDs"],
        strategy_questions: ["Strategy question", "Strategy questions"],
        shipped: ["shipped change", "shipped changes"],
        draft_answers: ["answer to a PRD", "answers to PRDs"],
        hub_questions: ["question asked in the Hub", "questions asked in the Hub"],
        quality_judges: ["quality figure", "quality figures"],
        org_usage: ["usage change", "usage changes"],
        ai_costs: ["AI cost figure", "AI cost figures"],
        unused_code: ["unused code report", "unused code reports"],
        watch_list: ["change outside Ally", "changes outside Ally"],
        analytics: ["Analytics figure", "Analytics figures"],
        codebase: ["fact from the code or docs", "facts from the code or docs"],
        context_library: ["Context Library item", "Context Library items"],
      }[kind] ?? ["source", "sources"];
      return `${n} ${n === 1 ? one : many}`;
    },
    /** A subject the Hub agent named only by its key: "test-thin" reads "Test thin". */
    subject: (key: string) => {
      const words = key.replace(/[-_]+/g, " ").trim();
      return words ? words[0].toUpperCase() + words.slice(1) : "A subject";
    },
  },
  /** 12-25: an idea held until a person answers, before it is written up or dropped. */
  waiting: {
    unfinished: "Unfinished PRD",
    started: (when: string) => `Started by the Hub agent, ${when} · not proposed yet`,
    unsure: "Not sure yet",
    nothingWritten: "Nothing is written yet. The agent needs an answer first.",
    writtenNext: "Nothing is written yet. The agent writes it up on its next run.",
    understood: "What the agent understood",
    notes: (n: number) => (n === 1 ? "The note it came from" : "The notes it came from"),
    whenAnswered:
      "When every question is answered, the agent carries on writing with the answers. Then a product owner decides.",
    whenAnsweredAsking:
      "When every question is answered, it comes back as one card for the product owners to accept or reject.",
    whenAnsweredWithOwner:
      "The product owners have this PRD and can decide at any time. Your answer shows on it.",
  },
  question: {
    whyAuthor: "You're asked because this PRD quotes your note.",
    whyExpertise: "You're asked because you answer questions about this.",
    whySimilar: "You're asked because you worked on something like it.",
    whyOwner: "You're asked as a product owner.",
    pick: "Pick one, or write your own",
    own: "Add a line (optional)",
    ownOnly: "Your answer",
    send: "Send answer",
    sending: "Sending…",
    sent: "Answer sent.",
    sentToOwners: "Answer sent. Every question is answered, so it's gone to the product owners.",
    sentToAgent: "Answer sent. The agent carries on writing with it.",
    sentWithOwner: "Answer sent. The product owners see it on the PRD.",
    pass: "Pass to…",
    passTitle: "Pass this question",
    passWho: "Who should answer it?",
    passPick: "Choose a person",
    passNote: "A note for them (optional)",
    passGo: "Pass it",
    passed: "Passed on.",
    unsure: "I don't know",
    askedNext: (name: string | null) => `Thanks. ${name ?? "Someone else"} is asked next.`,
    nobodyLeft: "Thanks. Nobody is left to ask, so the agent sets this idea aside.",
    nobodyLeftForThis: "Thanks. Nobody is left to ask this question.",
    nobodyLeftDraft: "Thanks. Nobody is left to ask, so the PRD goes on without this answer.",
    askedBefore: (names: string) => `Asked before: ${names}`,
    cancel: "Cancel",
    nextStep: (days: number) =>
      `When every question is answered, or after ${days} days, the PRD goes to the product owners.`,
    failed: "That didn't go through. Try again.",
  },
  decide: {
    accept: "Accept…",
    reject: "Reject…",
    acceptTitle: "Accept and assign",
    acceptWho: "Who leads it? It moves to Approved and lands in their Decisions.",
    personPick: "Person",
    personPlaceholder: "Choose a person",
    acceptGo: "Accept and assign",
    accepting: "Accepting…",
    rejectTitle: "Reject this PRD",
    rejectBody:
      "It's closed for good. The Hub agent reads your reason before it proposes anything like it again.",
    feedback: "Why not? (required)",
    rejectGo: "Reject",
    rejecting: "Rejecting…",
    rejected: "Rejected.",
    acceptedTo: (code: string) => `Accepted: ${code}`,
    firstWins:
      "Any product owner can decide; the first decision settles it and the card leaves the others' Decisions.",
  },
  /** Pieces 8-9: the weekly candidate cards. */
  candidates: {
    title: (n: number) => (n === 1 ? "1 idea from the Hub agent" : `${n} ideas from the Hub agent`),
    sub: "Say which are worth a PRD. It writes only the ones you like, with questions for the people who know.",
    why: "Why it matters",
    size: "Size",
    evidence: "Evidence",
    showEvidence: "See the evidence",
    hideEvidence: "Hide the evidence",
    up: "Write it",
    down: "Not this",
    /** 12-22: Next leaves the card waiting; there is no Later reaction on the card any more. */
    notSure: "Not sure yet? Next leaves it waiting.",
    downTitle: "Why not?",
    downReason: "Reason",
    downPick: "Pick a reason",
    downNote: "A few words (optional with a reason)",
    downGo: "Send",
    cancel: "Cancel",
    drafting: "Liked. The Hub agent is writing it now; its questions come to you here.",
    queued: "Liked. The Hub agent writes it on its next run.",
    queueFull:
      "Liked. The most PRDs allowed are already waiting on someone, so this one is written once one of those is decided.",
    declined: "Turned down. The Hub agent reads your reason before it proposes anything like it.",
    deferred: "Saved for later. A later run may bring it back.",
    failed: "That didn't go through. Try again.",
    from: (who: string | null) => (who ? `— ${who}` : ""),
  },
  /** Piece 10: what it learned, for a product owner to confirm. */
  proposals: {
    title: "Suggestions from the Hub agent",
    sub: "From what the product owners liked and turned down. Nothing changes until one of you says so.",
    bar: (from: number, to: number, pct: number, all: number) =>
      `Ask for ${to} sources instead of ${from}: ideas with only ${from} were liked ${pct}% of the time, against ${all}% overall.`,
    weight: (source: string, from: number, to: number, pct: number, all: number) =>
      `Count ${source} as ${to} instead of ${from} when ranking: ideas citing it were liked ${pct}% of the time, against ${all}% overall.`,
    themeOut: (theme: string, n: number) =>
      `Stop proposing “${theme}”: it was turned down as off strategy ${n} times and never liked.`,
    strategyTitle: "Could this be a strategy?",
    strategy: (theme: string, accepts: number, kinds: number) =>
      `“${theme}” has ${accepts} accepted PRDs from ${kinds} kinds of evidence, outside every current bet.`,
    choices: {
      apply: "Apply",
      dismiss: "Dismiss",
      make_bet: "Make it a bet",
      not_strategy: "Not strategy",
      not_yet: "Not yet",
    } as Record<string, string>,
    done: {
      applied: "Applied. You can see it in Settings.",
      dismissed: "Dismissed.",
      made_bet: "It counts as a lane now, and the Strategy owner has a card to decide the bet.",
      made_bet_unfiled:
        "It counts as a lane now. The Strategy owner doesn't hold the Hub, so tell them yourself.",
      not_strategy: "Kept out of the strategy.",
      not_yet: "It will ask again in a few weeks.",
    } as Record<string, string>,
    failed: "That didn't go through. Try again.",
  },
  decisions: {
    question: "Question on a PRD from the agent",
    generated: "PRD from the agent",
    questionLine: (title: string) => `On “${title}”`,
    /** 12-22: a draft's card in Decisions. */
    draftQuestionsLine: (n: number) =>
      n === 1 ? "1 question for you on this PRD" : `${n} questions for you on this PRD`,
    generatedLine: (when: string) => `From the Hub agent · ${when}`,
    earlierFeedback: (feedback: string) => `Your feedback last time: “${feedback}”`,
  },
  settings: {
    pageTitle: "Agent",
    pageIntro: "How the agent finds and proposes PRDs.",
    savedAll: "Saved.",
    failedAll: "Something didn't save. What's left is still on the page: try again.",
    isOn: "The agent is on",
    isOff: "The agent is off",
    enabledName: "The agent",
    on: "on",
    off: "off",
    neverRan: "It hasn't run yet.",
    lastRun: (when: string) => `Last run ${when}.`,
    lastRunNote: (when: string, note: string) => `Last run ${when}: ${note}.`,
    todayAt: (time: string) => `today at ${time}`,
    yesterdayAt: (time: string) => `yesterday at ${time}`,
    dayAt: (day: string, time: string) => `on ${day} at ${time}`,
    runningNow: "It's running now.",
    spent: (spent: string, cap: string) => `$${spent} of $${cap} spent this month.`,
    runNow: "Run now",
    starting: "Starting…",
    started: "Started. The result appears under All runs.",
    saveFirst: "Save your changes before running it.",
    runFailed: "We couldn't start a run. Try again.",
    allRuns: "All runs",
    atLeast: "At least",
    atMost: "At most",
    range: (name: string, lo: number, hi: number) => `${name}: choose from ${lo} to ${hi}.`,
    many: {
      title: "How many it proposes",
      summary: (least: number, most: number) => `${least} to ${most} a day`,
      legend: "PRDs a day",
      leastName: "PRDs a day, at least",
      mostName: "PRDs a day, at most",
      note: "If the evidence isn't there, the agent proposes fewer and says why.",
      before: "Before it proposes one",
      sources: "Sources that must agree",
      notes: "Of those, notes by people",
      waiting: "Waiting on a decision, at most",
      asks: "Questions to whoever decides",
      questionsPerDay: "Questions a day, at most",
      asksNote:
        "From every agent and person together, the most useful first. The rest wait for another day. Five questions that help write better PRDs always wait, even over this number. PRDs don't count.",
      notesOverSources: "Notes by people can't be more than the sources that must agree.",
      plans:
        "This is for ideas the agent finds in the data. A note or a saved plan is enough by itself.",
      cards: "Ask product owners to pick from short cards first",
      cardsOff: "Off: the agent picks its strongest ideas and writes them up.",
      cardsOn: "On: it writes up only the ideas they pick.",
      questionsWait: "Days its questions wait before the PRD goes for a decision",
    },
    when: {
      title: "When it runs",
      summary: (hour: string, usd: number) => `Every day at ${hour}, up to $${usd} a month`,
      summaryWeekly: (day: string, hour: string, usd: number) =>
        `${day}s at ${hour}, up to $${usd} a month`,
      legend: "When",
      hour: "Every day at (India time)",
      hourWeekly: "At (India time)",
      day: "Full review on",
      days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      monthlyMost: "This agent alone, a month (USD)",
      together: "All agents together, a month (USD)",
      togetherOn:
        "One budget for writing PRDs, Strategy and the PM Agent. At 80%, background research stops, so the rest goes to PRDs and your answers.",
      togetherOff: "0: each agent keeps its own limit.",
      money: "Money",
      soFar: (hub: string, strategy: string, pm: string) =>
        `This month so far: PRDs and chats $${hub}, Strategy $${strategy}, PM Agent $${pm}.`,
      otherDays: "Other days it runs for new notes, or when the day is short of its least.",
      dailyNotes: "On other days, also run when someone has written a new note",
      home: "On Ideas and in interviews",
      readsEach: "Work out what each message is before acting on it",
      readsEachNote:
        "Off: a message answers the question waiting, or starts a new idea when nothing waits.",
      web: "Search the web during interviews",
      webNote: "For outside facts, such as what a vendor offers. At most 3 searches a time.",
      bugs: "Send something broken typed on Ideas to the Bug Hunter",
      bugsNote: "Off: Ideas asks what it is, and the person can choose to report it as a bug.",
    },
    reads: {
      title: "What it reads",
      summary: (on: number, all: number) => `${on} of ${all} sources`,
      note: "From reported issues, quality judges, usage and analytics it reads only titles and totals: never who reported something, a person or a session. Code and docs show what Ally already has, and don't count as evidence.",
    },
    groups: { people: "People", tools: "Our tools", plans: "Plans and product" },
    pmJobs: {
      tick: "Do the PM Agent's work too",
      note: "The PM Agent stops its daily runs while this agent is on. Its past cards stay, and you can switch it back any time.",
    },
    sources: {
      notes: "Notes people write",
      pm_agent: "PM Agent findings",
      bug_hunter: "Bug Hunter findings",
      ux_signals: "UX signals",
      issue_reports: "Reported issues",
      web: "The web",
      roadmap_ideas: "Roadmap ideas nobody has started",
      strategy_questions: "Open Strategy questions",
      shipped: "What shipped",
      draft_answers: "Answers to the agent's questions",
      hub_questions: "Questions people ask the Hub",
      quality_judges: "Quality judges",
      org_usage: "Usage by organisation",
      ai_costs: "AI costs",
      unused_code: "Unused code",
      watch_list: "Watch list",
      analytics: "Analytics",
      codebase: "Code and docs",
      context_library: "Context Library",
    } as Record<string, string>,
    fine: {
      title: "Models and fine-tuning",
      defaults: "Models on their defaults",
      picked: (n: number) => (n === 1 ? "1 model chosen" : `${n} models chosen`),
      models: "Models",
      modelName: (role: string) => `Model for ${role.toLowerCase()}`,
      defaultModel: "the default",
      mix: "What each run looks for",
      fits: "Fits the strategy (%)",
      supported: "New, well supported (%)",
      unusual: "Unusual on purpose (%)",
      mixSum: (n: number) => `What each run looks for adds up to ${n}. It must add up to 100.`,
      weighs: "Ideas it weighs up, at most",
      tryNew: "Try something new: 1 in",
      tryNewNone: "0 means never.",
      undecidedBets: "Count strategy bets we haven't decided yet",
      newStrategy: "When it suggests a new strategy",
      acceptedFirst: "Accepted first",
      kindsOfSource: "Kinds of source",
      weeksAgain: "Weeks before asking again",
      weeksQuiet: "Quiet weeks before it says so",
      weights: "How much each source counts",
      weightsNote: "From 0 to 3. 1 is normal.",
      weightName: (source: string) => `How much it counts: ${source}`,
      moves: "Subjects you moved",
      movedTo: {
        lane: "Counts as our strategy",
        emerging: "Counts as new",
        out: "Left out",
      } as Record<string, string>,
      notMoved: "not moved",
      undoMove: "Undo",
    },
    retry: "Try again",
    learned: {
      title: "What it has learned",
      summary: (n: number, used: boolean) =>
        n === 0
          ? "Nothing yet"
          : `${n === 1 ? "1 lesson" : `${n} lessons`}${used ? "" : ", not used"}`,
      use: "Use these when it writes proposals",
      note: "When this is on, it reads these lessons and a few accepted proposals before it writes. The checks a proposal must pass stay the same.",
      none: "Nothing yet. Lessons appear here after product owners reject or edit proposals, people answer its questions, or its own checks find something to fix.",
      failed: "Couldn't load what it has learned.",
      from: {
        rejected: "From a rejection",
        declined: "From an idea turned down",
        edited: "From an edit",
        answered: "From an answer",
        check: "From its own checks",
      } as Record<string, string>,
      results: (r: { accepted: number; edited: number; rejected: number; waiting: number }) => {
        const decided = r.accepted + r.edited + r.rejected;
        const all = decided + r.waiting;
        if (!all) return "Not used in a proposal yet";
        const used = `Used in ${all === 1 ? "1 proposal" : `${all} proposals`}`;
        if (!decided) return `${used}, ${all === 1 ? "not" : "none"} decided yet`;
        const parts = [
          r.accepted && `${r.accepted} accepted`,
          r.edited && `${r.edited} edited`,
          r.rejected && `${r.rejected} rejected`,
          r.waiting && `${r.waiting} not decided yet`,
        ];
        return `${used}: ${parts.filter(Boolean).join(", ")}`;
      },
      resultsNote:
        "The counts show how those proposals did, not that the lesson caused it. Edited means accepted, then changed by a person.",
      remove: "Remove",
      removeName: (text: string) => `Remove: ${text}`,
      confirmTitle: "Remove this lesson?",
      confirm: "The agent stops using it and won't learn it again.",
      removed: "Lesson removed.",
      changes: {
        title: "Changed by the agent",
        note: "It checks how its lessons are doing as decisions come in. One you put back is never changed by the agent again.",
        was: "Before",
        now: "Now",
        gone: "Taken off the list",
        undo: "Undo",
        undoName: (text: string) => `Undo the change to: ${text}`,
        undone: "Put back. The agent won't change it again.",
        why: {
          against: (n: number, of: number) => `People went against it on ${n} of ${of} proposals`,
          again: (n: number, of: number) => `The same problem came back on ${n} of ${of} proposals`,
          same: () => "It said the same as another lesson",
          clash: () => "It clashed with another lesson",
          newer: () => "A newer lesson says it",
          full: () => "It made room for a new lesson",
        } as Record<string, (n: number, of: number) => string>,
        more: (n: number) => `Show ${n} more`,
      },
      cancel: "Cancel",
    },
    better: {
      title: "Are proposals getting better?",
      summary: (n: number) =>
        n === 0 ? "No decisions yet" : n === 1 ? "1 decided" : `${n} decided`,
      none: "No decisions yet. This fills in as product owners accept or reject the agent's proposals.",
      failed: "Couldn't load these counts.",
      accepted: "Accepted",
      edited: "Edited",
      rejected: "Rejected",
      axis: "Proposals",
      month: (name: string, r: { accepted: number; edited: number; rejected: number }) =>
        `${name}: ${r.accepted} accepted, ${r.edited} edited, ${r.rejected} rejected.`,
      since: (when: string) => `First proposal written with a lesson: ${when}.`,
      notSince: "No proposal has been written with a lesson yet.",
      note: "By the month of the decision, tests left out. Edited means accepted, then changed by a person. The agent also started asking people questions in December 2026, so a change here isn't from its lessons alone.",
    },
    overruled: {
      title: "Doubts and decisions",
      summary: (n: number) =>
        n === 0 ? "Not enough decisions yet" : n === 1 ? "1 kind of doubt" : `${n} kinds of doubt`,
      intro: "What product owners decided when the agent sent a proposal with a doubt.",
      none: "Not enough decisions yet. A doubt shows here once product owners have decided at least 3 proposals that had it.",
      failed: "Couldn't load these counts.",
      checks: {
        overlap: "May overlap other work",
        non_goal: "May clash with a non-goal",
        not_good: "May not be a good PRD",
        sources: "Sources in doubt",
      } as Record<string, string>,
      counts: (accepted: number, rejected: number) => `Accepted ${accepted}, rejected ${rejected}`,
      note: "Ideas the agent stopped itself never reach a product owner, so they aren't counted. Nothing changes by itself.",
    },
    runs: {
      title: "All runs",
      intro: "Each time the agent ran, what came of it and what it spent.",
      back: "Agent",
      waiting: (open: number, max: number) => `${open} of ${max} waiting on a decision.`,
      none: "No runs yet.",
      failed: "We couldn't load the runs.",
      when: "When",
      by: "Started by",
      result: "Result",
      spend: "Spent",
      weekly: "Full review",
      newNotes: "New notes",
      dailyMin: "Short of the day's least",
      candidate: "An idea someone picked",
      runBy: (name: string) => `Run now by ${name}`,
      skippedNote:
        "A run is skipped when as many as allowed are waiting on a decision, or the month's spend is used up.",
    },
    history: {
      loadFailed: "We couldn't load the history.",
      none: "No changes yet.",
      by: (name: string, when: string) => `${name}, ${when}`,
      someone: "Someone",
      lessonRemoved: (text: string) => `Lesson removed: “${text}”`,
      lessonBack: (text: string) => `Lesson put back: “${text}”`,
    },
  },
  run: {
    back: "All runs",
    title: (kind: string, when: string) => `${kind} · ${when}`,
    weeklyRun: "Weekly run",
    newNotesRun: "New notes run",
    dailyMinRun: "Second look",
    manualRun: "Run now",
    notFound: "We couldn't find that run.",
    figures: {
      notes: "notes read",
      opportunities: "PRDs checked",
      written: "PRDs written",
      spent: (cap: string) => `spent of $${cap}`,
    },
    written: "PRDs written",
    notWritten: "Not written",
    stoppedSame: (code?: string | null) =>
      `Someone answered that it is the same as ${code ?? "work already on the Roadmap"}.`,
    stoppedNotAProblem: "Someone answered that it isn't a problem to solve.",
    watching: "Watching",
    noneWritten: "No PRDs this run.",
    status: {
      running: "Running",
      finished: "Finished",
      failed: "Didn't finish",
      skipped: "Skipped",
    } as Record<string, string>,
    /** Why a run stopped, in plain words. */
    stopReasons: {
      drafts_written: "Finished",
      no_drafts: "Finished: nothing was strong enough to write",
      queue_full: "Skipped: the PRDs waiting are at the limit",
      budget_spent: "Skipped: this month's spend is used up",
      run_going: "Skipped: another run was going",
      nothing_to_read: "Skipped: nothing to read",
      start_failed:
        "Didn't start: the Hub agent turned the run down. Nothing was spent; an engineer needs to look.",
      no_submit: "Didn't finish in time",
      candidates_written: "Finished: short cards are in the product owners' Decisions",
      no_candidates: "Finished: nothing was worth a card",
      nothing_to_draft: "Skipped: the liked ideas were already taken by another run",
    } as Record<string, string>,
    /** Why the Hub's checks didn't write a draft, in plain words. */
    dropped: {
      evidence: "Too little evidence",
      duplicate: (title: string) => `Repeats “${title}”`,
      rejected: (title: string) => `Close to “${title}”, which was rejected, with nothing new`,
      unsupported: "Its claims weren't backed by what it read",
      repeats: "It repeats a PRD",
      strategy: "It doesn't fit a strategy goal",
      sameTheme: "Same subject as another PRD in this run",
      exploration: "Too many PRDs trying something new in one run",
      limit: "Over this run's limit of PRDs",
      checks: "It didn't pass the Hub's checks on its sources",
    },
    result: (written: number) => (written === 1 ? "1 PRD written" : `${written} PRDs written`),
  },
};

// ---------------------------------------------------------------------------------------------
// Decisions as the one inbox: a card any agent posts, one at a time
// (docs/product-hub/decisions-inbox-plan.md).
// ---------------------------------------------------------------------------------------------

/** 12-30: Decisions › PRDs before there is a shelf. */
export const decisionFeedCopy = {
  prdsEmpty: "The next one shows here when it is written.",
};

/** 12-25: why the Hub agent proposed fewer today than Settings asks for, as one line. */
export const todayShortCopy = {
  /** 12-30: the day's questions are used up and more wait. */
  more: (waiting: number, limit: number) =>
    `${waiting} more ${waiting === 1 ? "question waits" : "questions wait"} for another day. You get about ${limit} a day, the most useful first.`,
  count: (sent: number, min: number) =>
    `The agent proposed ${sent || "no"} ${sent === 1 ? "PRD" : "PRDs"} today, fewer than the ${min} it aims for.`,
  waiting_full: "As many as allowed are already waiting for a decision.",
  budget_spent: "This month's spend is used up.",
  failed: "Its second look didn't finish. It tries again tomorrow.",
  nothing: "It looked twice and found nothing else with enough evidence.",
  leftOut: (parts: string) => `What else it found: ${parts}.`,
  asking: (n: number) =>
    n === 1 ? "1 idea waits for someone's answer." : `${n} ideas wait for someone's answer.`,
  stopped: (n: number) =>
    n === 1 ? "1 idea stopped after an answer." : `${n} ideas stopped after an answer.`,
  kinds: {
    shipped: (n: number) => `${n} already shipped`,
    strategy_question: (n: number) => `${n} for Strategy to answer`,
    bug: (n: number) => (n === 1 ? "1 bug" : `${n} bugs`),
    already_proposed: (n: number) => `${n} already proposed`,
    not_good_enough: (n: number) => `${n} not a good PRD yet`,
    too_little_evidence: (n: number) => `${n} with too little evidence`,
    other: (n: number) => `${n} left out for other reasons`,
  } as Record<string, (n: number) => string>,
};

export const decisionStreamCopy = {
  loading: "Loading your next decision…",
  loadFailed: "Couldn't load your decisions.",
  retry: "Try again",
  position: (i: number, n: number) => `Card ${i} of ${n}`,
  kind: (source: string) => `Question from the ${source}`,
  source: {
    strategy: "Strategy Agent",
    pm_agent: "PM Agent",
    bug_hunter: "Bug Hunter",
    hub_agent: "Hub agent",
    hub_bug_question: "Hub agent",
    hub_outcome: "Hub agent",
    hub_prd_question: "Hub agent",
    agents_v2: "Agents v2",
    code_cleanup: "code cleanup routine",
    other: "agent",
  } as Record<string, string>,
  blocking: "An agent is waiting on this",
  /** 12-25: a note that looks like a bug. */
  bugKind: "Looks like a bug",
  /** 12-30: its answer goes into a PRD. */
  prdKind: "Helps write better PRDs",
  prdAbout: "About",
  prdAnswer: "Answer",
  bugNotes: "Notes",
  bugCovers: "Your answer covers all of these notes.",
  /** On a card that came back because the agent could not use the earlier answer. */
  answerNotUsed: "Your earlier answer could not be used, so it is asked again.",
  recommended: (why: string) => `Recommended: ${why}`,
  box: "Add a note, or answer in your own words",
  note: "Add a note (optional)",
  sources: "What it looked at",
  confirm: "Decide",
  skip: "Next",
  skipped: "Moved to the back of the queue.",
  decided: "Decided:",
  failed: "Couldn't record your decision. Try again.",
  skipFailed: "Couldn't move it. Try again.",
  undoFailed: "Couldn't undo that. It may already be on its way.",
  reopened: "Reopened. It is back in your queue.",
  historyTitle: "Decided",
  historyEmpty: "Nothing decided yet.",
  reopen: "Reopen",
  yourNote: "Your note:",
};

/** The card formats beyond picking one: rank, scale, allocate, pick several, and "Not sure". */
export const decisionFormatCopy = {
  notSure: "Not sure",
  notSureSent: "Noted as not sure.",
  rankHelp: "Put them in order, best first.",
  moveUp: (label: string) => `Move ${label} up`,
  moveDown: (label: string) => `Move ${label} down`,
  rankFirst: "First",
  scaleHelp: "Choose one.",
  allocateHelp: "Share 100 points between the options.",
  points: (label: string) => `Points for ${label}`,
  allocateTotal: (n: number) => `${n} of 100 points`,
  pickSeveralHelp: (max?: number) => (max ? `Pick up to ${max}.` : "Pick any that apply."),
  /** The history line: what was decided, in words. */
  ranked: (order: string) => `Ranked: ${order}`,
  scaled: (v: number) => `Scale: ${v}`,
  allocated: (parts: string) => `Points: ${parts}`,
  picked: (labels: string) => `Chose: ${labels}`,
  unsure: "Not sure",
  reopenGone: "Already acted on, so it can't be reopened.",
};

/** Decisions shows what waits on me one at a time, whichever kind it is (owner, 2026-12-19). */
/** 12-24: what I decided, in place of the card. */
export const decidedCopy = {
  back: (n: number) => (n > 0 ? `‹ Back to the ${n} waiting on you` : "‹ Back to Decisions"),
  today: "Today",
  accepted: "Accepted",
  rejected: "Rejected",
  /** ally-be sends "You" for the reader. */
  ledBy: (name: string | null) => (name === "You" ? "led by you" : name ? `led by ${name}` : null),
  toBuilder: "sent to Builder",
  picked: (answer: string) => `You picked: ${answer}`,
  open: (code: string) => `Open ${code}`,
  failed: "Couldn't load everything you decided.",
};

export const needsHeadCopy = {
  /** 12-22: a draft question's suggested answers, shown on its card before Answer. */
  suggested: "Suggested answers (pick one or write your own after Answer)",
  /** 12-22: "Card 2 of 19", moved by Previous and Next. */
  position: (i: number, n: number) => `Card ${i} of ${n}`,
  waiting: "waiting on you",
  previous: "Previous",
  next: "Next",
  /** A draft's card: the draft, and its questions beside it. */
  draftQuestions: "Questions on this PRD",
  forYou: (n: number) => (n === 1 ? "1 for you" : `${n} for you`),
  withOthers: (names: string) => `With ${names}`,
  someoneElse: "someone else",
  fills: (section: string) => `Fills: ${section}`,
  yourQuestionFills: "Your question fills this",
  readDraft: (n: number) => (n === 1 ? "Read the PRD (1 section)" : `Read the PRD (${n} sections)`),
  hideDraft: "Hide the PRD",
  openDraft: "Open the full PRD",
  draftLoading: "Loading the PRD…",
  draftFailed: "Couldn't load this PRD.",
};

/** Decisions' full screen. */
export const focusModeCopy = {
  enter: "Full screen",
  exit: "Exit full screen",
  exitHint: "Or press Esc",
};
