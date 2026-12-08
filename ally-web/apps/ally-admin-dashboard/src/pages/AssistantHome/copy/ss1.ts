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
} as const;
