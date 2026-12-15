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
  /** The page's three tabs. */
  tabs: {
    label: "Good Bots",
    create: "Create new bot",
    bots: "Manage your bots",
    credits: "Credits",
  },
  /** Your bots' sub-tabs: Live is every bot that is not a draft (live or paused). */
  views: {
    label: "Show good bots",
    all: "All",
    // COPY: approved (TE1 UI, 11 Dec): "Live", was "Active".
    active: "Live",
    drafts: "Drafts",
    archived: "Archived",
  },
  creditsLoading: "Loading credits…",
  search: "Search your good bots",
  noMatch: "No good bots match “{query}” here. Try other words, or look in another tab.",
  empty: {
    // COPY: approved (TE1 UI, 11 Dec): follows the Live filter (was "No active good bots yet.").
    active: "No live good bots yet.",
    drafts: "No drafts. A good bot you are still setting up shows here.",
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

/**
 * FIX-14DEC (UI4): a template card's "What you get", before the bot is made.
 * COPY: needs approval (every text below).
 */
export const TEMPLATE_PREVIEW = {
  title: "What you get",
  lead: "**{template}** sets up your good bot like this. Nothing is made until you choose Use this template, and you can change every part after.",
  added: "It adds",
  asks: "Then it asks you",
  asksNone: "Nothing: it's ready to try as it is.",
  use: "Use this template",
  back: "Back to templates",
  loadFailed: "We couldn't load what this template sets up. You can still use it, or try again.",
  retry: "Try again",
};
