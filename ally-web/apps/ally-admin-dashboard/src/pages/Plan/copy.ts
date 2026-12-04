/**
 * The owner's words for plans, seats and limits (CR1 Part C, docs/agents-v2/chunk-cr1.md §C3):
 * Plan and usage, Share → People's seats, and publishing. One amount is in dollars, the monthly
 * usage allowance; **never a price**.
 */
export const PLAN = {
  title: "Plan and seats",
  // FX2 §6/D1: no usage is shown with credits on; credits are on the Credits tab.
  intro:
    "Your plan, how many assistants it can have on, and places for the people you invite. Ally sets plans and places for now.",
  loading: "Loading…",
  loadFailed: "Couldn't load your plan. Refresh to try again.",
  notCreator: "You don't have a plan. Plans belong to the person who creates assistants.",
  menuItem: "Plan and seats",
  upgrade: {
    action: "Ask Ally to upgrade",
    how: "To add places, ask your Ally contact.",
  },
  status: {
    active: "",
    past_due: "Payment is due",
    cancelled: "Cancelled",
  } as Record<string, string>,
  usage: {
    title: "Monthly usage",
    label: "Used this month",
    stops:
      "When this is used up, your assistants stop answering until it resets. Crisis replies still go out. To raise it, ask Ally.",
    stopped:
      'This month\'s usage is used up, so your assistants give a short "not available" reply until it resets. Crisis replies still go out. To raise it, ask Ally.',
  },
  month: {
    title: "This month",
    ownerRuns: "Setup and checkups",
    ownerRunsHint: "Setup steps, site reading, checkups, changes by chat and re-indexing.",
    customers: "Customer conversations",
    resets: (day: string) => `Resets ${day}`,
    unlimited: "Unlimited",
    of: (used: string, limit: string) => `${used} of ${limit}`,
    used: (used: string) => `${used} used`,
  },
  assistants: {
    title: "Assistants",
    none: "No assistants yet.",
    published: "Published",
    draft: "Not published",
    open: "Open Share",
  },
  /**
   * UX2 (P16): a seat is shown to owners as a place for an invited person. Shown only while places
   * are checked (`seatsEnforced`); otherwise one line says they use nothing.
   */
  seats: {
    title: "Places for invited people",
    summary: (used: number, total: number) => `Places for invited people: ${used} of ${total} used`,
    hint: "Each person you add to Who can use it uses one of your places. People chatting on WhatsApp or a public link don't.",
    hintCount: (n: number) =>
      `Each person you add to Who can use it uses one of your ${n} place${n === 1 ? "" : "s"}. People chatting on WhatsApp or a public link don't.`,
    /** The allowance, said once on Plan and usage. */
    allowanceOnce: (messages: string) =>
      `Each place includes ${messages} messages a month for that person.`,
    included: "Included",
    extra: "Extra",
    unassigned: (n: number) => `${n} place${n === 1 ? "" : "s"} not given to anyone`,
    free: "Not given to anyone",
    renews: (day: string) => `Renews on ${day}`,
    since: (day: string) => `Since ${day}`,
    ended: (day: string) => `Ended on ${day}`,
    messages: "Messages this month",
    place: (n: number) => `Place ${n}`,
    /** When places differ, each says its own allowance. */
    placeWith: (n: number, type: string, messages: string) =>
      `Place ${n} · ${type} · ${messages} messages a month`,
    status: {
      active: "",
      expiring: "Renews soon",
      lapsed: "Ended",
      cancelled: "Cancelled",
    } as Record<string, string>,
    noSeats: "No places yet. They're added when the assistant is turned on.",
    notRequired: "People you add to Who can use it don't use anything up on your plan.",
    giveSeat: "Give them a place",
    holder: "Who has it",
    holderLabel: (seat: string) => `Who has place ${seat}`,
    nobody: "Nobody",
    ownerOnly: "Only the assistant's authors can give or move places.",
    saved: "Place updated.",
    failed: "That place didn't change. Try again.",
    noSeatBadge: "Can't chat yet: no place left",
    askForMore: "Ask Ally for more",
    lastPlace: "This uses your last place. To add more, ask your Ally contact.",
    full: "All your places are used. To add more, ask your Ally contact.",
    toAdd: "To add places, ask your Ally contact.",
  },
  alerts: {
    title: "Close to a limit",
    line: (what: string, percent: number) =>
      percent >= 100 ? `${what}: used up` : `${what}: ${percent}% used`,
    more: "See Plan and usage",
  },
  publish: {
    uses: (n: number, max: number) => `This uses ${n} of your ${max} assistants.`,
  },
};
