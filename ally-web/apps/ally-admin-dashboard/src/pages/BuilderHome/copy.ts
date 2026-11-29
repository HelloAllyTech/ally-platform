/**
 * The builder's home (stage 2): the assistants to open, and a Create button in the header. All new wording. // COPY: needs approval
 */
export const BUILDER_HOME = {
  title: "Your Ally Assistants",
  create: {
    button: "Create new assistant",
    openLink: "Back to your assistants",
  },
  tabs: {
    label: "Show assistants",
    all: "All",
    active: "Active",
    archived: "Archived",
  },
  open: {
    emptyTitle: "No Ally Assistants here 😮",
    emptyMember: "You haven't been added to an assistant yet. Ask its author to add you.",
    emptyCreate: "Create your first Ally assistant and change the world 🚀",
    loadFailed: "Could not load your assistants.",
  },
  archivedLoadFailed: "Could not load the archived assistants.",
  /** The card badge on an assistant whose interview or setup is not finished: kept until deleted. */
  unfinished: "Unfinished",
  waiting: "{count} waiting for a person",
  narrow: {
    title: "Open this on a laptop to create an assistant",
    body: "Creating an assistant needs a wider screen. Open Ally on a laptop or desktop to create one, then manage it from any device.",
  },
} as const;

/** Create needs room for the build screen: below this width it is not offered. */
export const CREATE_MIN_WIDTH = 1280;
