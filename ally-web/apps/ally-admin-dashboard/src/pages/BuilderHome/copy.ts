/**
 * The builder's home (stage 2): the assistants to open, and a Create button in the header. All new wording. // COPY: needs approval
 */
export const BUILDER_HOME = {
  // Good Bots: the product's name for what it makes. // COPY: approved (Good Bots, 7 Dec)
  title: "Good Bots",
  headline: { before: "Your good bots,", em: "at work." },
  subline:
    "Bots that do good: answer people, welcome volunteers and handle the paperwork, so your team can focus on the mission.",
  create: {
    button: "Make a bot",
    /** On a phone: plainly not the main action, and says where it works. */
    buttonNarrow: "Make a bot · on a computer",
    openLink: "Back to your good bots",
  },
  tabs: {
    label: "Show good bots",
    all: "All",
    active: "On shift",
    archived: "Archived",
  },
  open: {
    emptyTitle: "You don't have any good bots yet.",
    emptyMember: "Ask your Ally contact to let you make good bots.",
    emptyCreate: "A good bot answers people's questions from your own documents and website.",
    emptyAction: "Make your first good bot",
    loadFailed: "Could not load your good bots.",
  },
  archivedLoadFailed: "Could not load the archived good bots.",
  /** The card badge on an assistant whose interview or setup is not finished: kept until deleted. */
  unfinished: "Unfinished",
  waiting: "{count} waiting for a person",
  narrow: {
    title: "Making a good bot needs a computer",
    body: "Open Ally on a laptop or desktop to make one. Everything else works here, on your phone.",
  },
} as const;

/** Create needs room for the build screen: below this width it is not offered. */
export const CREATE_MIN_WIDTH = 1280;
