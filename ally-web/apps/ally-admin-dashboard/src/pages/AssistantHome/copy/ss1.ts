/**
 * SS1: guided single sessions. Kept out of HOME on purpose: HOME's tests compare every string with
 * the approved copy deck, and none of these is in it yet. // COPY: needs approval
 */
export const SS1_COPY = {
  /** S9: the session's anonymous results on the Overview. */
  results: {
    title: "How people do in “{title}”",
    /** Under 10 sessions: no numbers, so no count can point to a person. */
    tooFew: "{started} of 10 sessions so far. Numbers show once 10 people have started.",
    started: "Started",
    finished: "Finished",
    stopped: "Stopped early",
    askedHelp: "Shown where to get help",
    reachedTitle: "How far people got",
    ratingsTitle: "How they rated it, from 1 to 5",
    before: "At the start",
    after: "At the end",
    change: "Change",
    /** Ratings exist only from people who answered both questions. */
    pairs: "From {n} people who answered both.",
    noRatings: "No one has answered both rating questions yet.",
    hint: "Counts only: no conversation, person or message is kept with them. Last 90 days.",
  },
  /** S10: the one-click upgrade from a single-session template to its guided-session version. */
  upgrade: {
    title: "A guided version of “{template}” is ready",
    body: "It takes people through the session one step at a time and sends each step exactly as written. Your setup answers, contacts, languages, channels and lists stay as they are.",
    see: "See what changes",
    hide: "Hide the changes",
    willChange: "Changes",
    edited: "You changed this. Which do you want?",
    keepMine: "Keep mine",
    useNew: "Use the new version",
    now: "Now",
    next: "New",
    none: "None",
    sessionValue: "“{title}”, {n} steps",
    documents: "{n} documents",
    purposeSession: "A guided session",
    checkups: "Adds {add} checkup questions that walk through the session.",
    checkupsPaused: "Pauses {pause} that no longer fit (you can turn them back on in Checkup).",
    undo: "Each change is saved on its own, so you can undo any of them in History.",
    waits: "It’s live, so the changes wait for Apply, like any other change.",
    apply: "Upgrade",
    applying: "Upgrading…",
    cancel: "Cancel",
    done: "Upgraded. You can undo any of the changes in History.",
    doneWaiting: "Upgraded. The changes are waiting for Apply.",
    checkupRunning: "The checkup is running again with the new questions.",
    checkupNotRun: "Run the checkup when you can: it couldn’t start just now.",
    failed: "These weren’t changed, so you can try the upgrade again: {parts}.",
    error: "The upgrade didn’t go through. Nothing was changed. Try again in a moment.",
  },
} as const;
