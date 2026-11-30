/**
 * The builder's home (stage 2): the assistants to open, and a Create button in the header. All new wording. // COPY: needs approval
 */
export const BUILDER_HOME = {
  // UX2 (§1): one word everywhere, "Assistants".
  title: "Assistants",
  create: {
    button: "New assistant",
    /** On a phone: plainly not the main action, and says where it works. */
    buttonNarrow: "New assistant · on a computer",
    openLink: "Back to your assistants",
  },
  tabs: {
    label: "Show assistants",
    all: "All",
    active: "Active",
    archived: "Archived",
  },
  open: {
    emptyTitle: "You don't have any assistants yet.",
    emptyMember: "Ask your Ally contact to let you make assistants.",
    emptyCreate: "An assistant answers people's questions from your own documents and website.",
    emptyAction: "Make your first assistant",
    loadFailed: "Could not load your assistants.",
  },
  archivedLoadFailed: "Could not load the archived assistants.",
  /** The card badge on an assistant whose interview or setup is not finished: kept until deleted. */
  unfinished: "Unfinished",
  waiting: "{count} waiting for a person",
  narrow: {
    title: "Making an assistant needs a computer",
    body: "Open Ally on a laptop or desktop to make one. Everything else works here, on your phone.",
  },
} as const;

/** Create needs room for the build screen: below this width it is not offered. */
export const CREATE_MIN_WIDTH = 1280;
