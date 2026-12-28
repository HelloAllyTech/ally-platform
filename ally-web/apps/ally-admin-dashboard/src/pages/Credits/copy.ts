/**
 * Credits (stage 6): the builder's Credits page, a chatbot's Budget and sharing, and Ally admin ->
 * Credits. New strings only, never inside `COPY`.
 * Every line below is new wording. // COPY: needs approval
 */
export const CREDITS_COPY = {
  title: "Credits",
  // CR4 B2 (approved).
  intro:
    "Your free balance pays for building and testing. Each good bot has its own budget, which pays for people's conversations with it.",
  loading: "Loading…",
  loadFailed: "Couldn't load your credits. Refresh to try again.",
  // COPY: needs approval (FX2 D2, TEXTS-FX2 T5): someone who doesn't pay, opening this page.
  notAPayer: "Credits are for the person who pays for these good bots.",
  noAccount: "You don't have any credits yet.",
  totals: {
    granted: "Granted",
    used: "Used",
    free: "Free balance",
    freeHint: "Pays for building and testing. Never touches what is set aside for customers.",
    setAside: "Set aside for good bots",
    setAsideHint: "Kept for people's conversations, good bot by good bot.",
    /** UX3 (U21): money held for work still running, so the figures add up. */
    held: "Held for work in progress",
    heldHint: "Comes back to your free balance if the work doesn't need it.",
    usedHint:
      "{builder} building and testing · {customer} conversations, paid from what is set aside.",
    sum: "{granted} granted − {setAside} set aside − {builder} building and testing − {held} held = {free} free balance.",
  },
  low: {
    title: "Your free balance is low",
    body: "When it reaches zero you can't build or test until you have more credits. Good Bots that are live keep answering from what is set aside for them.",
    empty:
      "Your free balance is used up. You can't build or test right now. Good Bots that are live keep answering from what is set aside for them.",
  },
  more: {
    title: "Need more credits?",
    body: "Contact Ally for more credits. Tell us how many you need and which good bot they are for.",
    action: "Request credits",
    /** Shown when the button is pressed: we give no address, they have their own contact. */
    reply:
      "Please reach out to your contact at Ally. Tell them how many credits you need and which good bot they are for.",
  },
  request: {
    label: "How many credits, and for which good bot?",
    placeholder: "For example: 500 credits, for our helpline bot",
    send: "Send request",
    cancel: "Cancel",
    sending: "Sending…",
    sent: "Thanks. Ally has your request and will be in touch.",
    failed: "We could not send your request. Please try again.",
  },
  paused: {
    title: "Some work is waiting for credits",
    body: "These jobs stopped because your free balance ran out. They carry on by themselves once you have more credits; nothing is lost.",
    jobs: {
      site_reading: "Reading your website",
      indexing: "Indexing your knowledge",
      checkup: "Check-up",
      setup: "Setting up",
    } as Record<string, string>,
    since: (day: string) => `waiting since ${day}`,
  },
  spend: {
    title: "Where credits went (last 90 days)",
    // SV3-33 (E-33): the page did not explain why it shows less than the bots' model calls.
    // COPY: needs approval (SV3-33)
    allyPays:
      "Ally pays for its own safety checks, such as checking each message for a crisis. They are not taken from your credits, so they are not counted here.",
    byTask: "By kind of work",
    /** UX3 (U21): the chart's plain names, by what the work was for. */
    kinds: {
      testing: "Testing",
      setup: "Setting up",
      conversations: "Conversations",
      safety: "Safety replies",
      other: "Other",
    },
    byChatbot: "By good bot",
    byDay: "By day",
    empty: "Nothing used yet.",
    axis: "Credits used ($)",
    other: "Other",
    deleted: "Removed good bot",
    tasks: {
      customer_reply: "Replies to customers",
      crisis_check: "Safety checks",
      crisis_check_blocked: "Safety checks",
      memory_check: "Memory",
      summary: "Summaries",
      setup: "Setting up",
      site_reading: "Reading your website",
      document_reading: "Reading your documents",
      voice_note: "Voice notes",
      indexing: "Indexing knowledge",
      checkup: "Check-up",
      judge: "Judging answers",
      change_by_chat: "Changes by chat",
      try_it: "Try it",
      instructions: "Instruction checks",
      whatsapp: "WhatsApp",
      other: "Other",
    } as Record<string, string>,
  },
  budgets: {
    title: "Set aside for each good bot",
    columns: { chatbot: "Good bot", setAside: "Set aside", used: "Used", left: "Left" },
    none: "Nothing is set aside yet. Open a good bot's Settings, then Budget and sharing.",
    open: "Open",
    archived: "archived",
    /** CR4 B3 (approved): how each budget is split, under its amounts. */
    shared: "{n} invited people share {invitedPart}; {poolPart} is kept for everyone else.",
    /** B3 with one person (the approved sentence, made singular). */
    sharedOne: "1 invited person has {invitedPart}; {poolPart} is kept for everyone else.",
    nobodyInvited: "Everyone who messages it draws from the whole budget.",
  },
  grants: {
    title: "Credits you were given",
    columns: { when: "When", kind: "Kind", amount: "Amount", note: "Note", by: "By" },
    none: "No credits granted yet.",
    kinds: {
      grant: "Grant",
      adjustment: "Adjustment",
      cutover: "Starting credits",
      // COPY: needs approval (FX2 D3)
      reversal: "Reversed",
      renewal: "Monthly top-up",
    } as Record<string, string>,
    ally: "Ally",
  },
} as const;

/** A chatbot's Settings -> Budget and sharing (CR4 B4-B18, approved). */
export const BUDGET_COPY = {
  title: "Budget and sharing",
  // COPY: needs approval (FX2 D4, TEXTS-FX2 T18-T20): an owner who isn't the creator. No amounts.
  status: {
    hint: "What is set aside pays for people's conversations with this good bot.",
    enough: "Enough",
    running_low: "Running low",
    used_up: "Used up",
    /** Read out after the status word. */
    explain: {
      enough: "There's enough set aside for people's conversations.",
      running_low: "Less than a fifth of what was set aside is left.",
      used_up: "Nothing is left. People who message it see a fixed notice with crisis information.",
    },
  },
  hint: "The budget pays for people's conversations with this good bot. It's shared equally among the people you invited, and the pool is kept for everyone else. Building and testing use your free balance instead.",
  loadFailed: "Couldn't load the budget. Refresh to try again.",
  current: {
    setAside: "Set aside",
    used: "Used",
    left: "Left",
    // COPY: needs approval (TF1 round 2)
    /** N-12: what replies still running hold, so Set aside − Used − Held = Left adds up. */
    held: "Held for replies in progress",
    free: "Your free balance",
  },
  noBudget: {
    title: "No budget yet",
    body: "Until you set something aside, people who message this good bot see a fixed notification with crisis information instead of an answer. Set aside some credits to let it answer.",
  },
  out: {
    title: "Out of credits",
    body: "This good bot has used what was set aside, so people see the fixed notification with crisis information instead of an answer. Add credits to let it answer again.",
  },
  topUp: {
    label: "Add from your free balance",
    placeholder: "Amount in dollars",
    action: "Add credits",
    invalid: "Enter an amount above $0.",
    over: (free: string) =>
      `You only have ${free} free. Add less, or contact Ally for more credits.`,
  },
  setAside: {
    label: "Set the total set aside",
    action: "Save amount",
    hint: "Lowering it gives back what is unspent. It can't go below what is already used.",
    invalid: "Enter $0 or more.",
  },
  warn: (reserve: string, left: string) =>
    `This would leave ${left} in your free balance, under ${reserve}. You'd have little to build and test with.`,
  clamped: "It can't go below what is already used, so it was set to that.",
  saved: "Saved.",
  failed: "Couldn't save. Try again.",
  /** CR4: the pool, each invited person's share and the per-visitor cap. Creator only. */
  sharing: {
    pool: "Kept for everyone else (pool)",
    poolHint:
      "Public chat page visitors, WhatsApp numbers that aren't on your list, and people who come in through an organisation draw from the pool. The people you invited never do.",
    nobodyInvited: "Nobody is invited by name, so everyone draws from the whole budget.",
    listOnly:
      "Only the people you invited can reach this good bot, so nothing needs to be kept for anyone else.",
    share:
      "Each invited person's share: {share} ({n} people). It changes as soon as you add or remove someone.",
    cap: "Limit per visitor (optional)",
    capHint: "The most one visitor can use from the pool. Leave it empty for no limit.",
    capPeriod: "Per",
    periods: { day: "a day", month: "a month" },
    action: "Save sharing",
    saved: "Saved.",
    invalidPool: "Enter a percentage from 0 to 100.",
    invalidCap: "Enter $0 or more, or leave it empty for no limit.",
  },
  used: {
    title: "Who has used how much",
    person: "Person",
    shareUsed: "Share used",
    pct: "{pct}% used",
    usedUp: "Used up",
    pool: "Everyone else (pool): {used} of {pool}",
    total: "Total used: {used} of {setAside}",
    nobody: "Nobody has used it yet.",
    removed:
      "When someone is taken off the list, what they didn't use is shared among the people still on it.",
  },
} as const;

/** Ally admin -> Credits (staff, `manage_costs`). // COPY: needs approval */
export const STAFF_CREDITS_COPY = {
  title: "Credits",
  intro:
    "Every builder's credits. Grant or adjust them, move a good bot's budget, and run the cutover.",
  loadFailed: "Couldn't load credits.",
  accounts: {
    title: "Builder accounts",
    search: "Search by name or email",
    columns: {
      builder: "Builder",
      status: "Status",
      granted: "Granted",
      setAside: "Set aside",
      used: "Used for building",
      free: "Free balance",
    },
    none: "No accounts match.",
    open: "Open ledger",
  },
  ledger: {
    back: "All accounts",
    title: "Ledger",
    spendTitle: "Spend by kind of work (90 days)",
    budgets: "Budgets",
    grants: "Grants and adjustments",
    none: "Nothing here yet.",
    /**
     * FX21 TA-28: labels for the account's figures, which showed as four bare amounts. Granted −
     * set aside − used for building − held = free balance, as on the builder's own Credits page.
     */
    // COPY: TEXTS-FX21 F-1, needs approval
    figures: {
      granted: "Granted",
      setAside: "Set aside",
      builder: "Used for building",
      held: "Held",
      free: "Free balance",
    },
    // COPY: TEXTS-FX21 F-2, needs approval
    budgetColumns: { chatbot: "Good bot", setAside: "Set aside", used: "Used", left: "Left" },
  },
  grant: {
    title: "Grant or adjust credits",
    kind: "Kind",
    grant: "Grant (add credits)",
    adjustment: "Adjustment (add or take away)",
    amount: "Amount in dollars",
    amountHint:
      "Negative only for an adjustment. An adjustment can't take the account below what it has spent and set aside.",
    note: "Note (required)",
    action: "Save",
    needNote: "A note is required.",
    needAmount: "Enter an amount.",
    negativeGrant: "A grant is above $0. Use an adjustment to take credits away.",
    done: "Saved.",
    failed: "Couldn't save. Check the amount and try again.",
  },
  newPerson: {
    title: "Grant credits to someone not listed",
    intro:
      "People appear in Builder accounts once they build a good bot or get credits. To give credits to someone before that, enter the email they sign in with.",
    email: "Their sign-in email",
    amount: "Amount in dollars",
    note: "Note (required)",
    action: "Grant credits",
    needEmail: "Enter the email they sign in with.",
    needAmount: "Enter an amount above $0.",
    needNote: "A note is required.",
    failed: "Couldn't grant. Check the email and try again.",
  },
  transfer: {
    title: "Move a good bot's budget",
    chatbot: "Good bot",
    toUser: "To builder (user id)",
    action: "Move budget",
    done: "Moved.",
    failed: "Couldn't move it.",
    needUser: "Enter the user id of the builder who receives it.",
    none: "This account has no budgets to move.",
  },
  cutover: {
    title: "Cutover grant",
    body: "Gives every current builder the starting credits and every live good bot its starting budget. Run the dry run first; it changes nothing.",
    dry: "Dry run",
    run: "Run the cutover",
    confirm: "Run it for real? This grants credits to every builder and can't be undone from here.",
    failed: "The cutover failed.",
    report: {
      dryTitle: "Dry run (nothing changed)",
      doneTitle: "Cutover done",
      credits: "Starting credits",
      budget: "Starting budget",
      builders: "Builders granted",
      budgets: "Budgets set",
      skipped: "Skipped",
      total: "Total granted",
    },
  },
} as const;

/** Channels -> Who may chat. // COPY: needs approval */
export const ACCESS_COPY = {
  // UX2 (§6): "Who can use it", emails only for now; phone numbers come back with WhatsApp sign-in.
  title: "Who can use it",
  hint: "Only the people you add here can chat with this good bot. Removing someone takes effect at once.",
  /** UX2: the pointer to the other list of people (P17). */
  teamPointer:
    "To let someone help run this good bot, go to Settings → People who help run this good bot.",
  /** CR4 B19 (approved), under the invite box. Replaces the seat lines and the "no seat" badge. */
  shareNote: "Each person you invite gets an equal share of this good bot's budget.",
  mode: {
    label: "Who can chat",
    listed: "Only people I add",
    listedHint: "Only people on this list.",
    note: "Only people you add can chat for now.",
  },
  add: {
    label: "Add their email",
    placeholder: "name@example.com, one per line or separated by commas",
    hint: "They sign in on the chat page with this email.",
    action: "Add",
    nothing: "Type at least one email.",
    invalid: (value: string) => `"${value}" doesn't look like an email.`,
    phone: "For now, add their email. Inviting by phone number is coming soon.",
    added: (n: number, skipped: number) =>
      `Added ${n}${skipped > 0 ? `, ${skipped} already on the list` : ""}. Send them the link.`,
    // COPY: needs approval (RX1 K29) — one person added: who, and how many can use it now, so a
    // second invite never reads as "Added 1" (a total).
    addedOne: (who: string, total: number) =>
      `Added ${who}. ${total} ${total === 1 ? "person" : "people"} can use it now.`,
    failed: "Couldn't add them. Try again.",
  },
  share: {
    copy: "Copy link",
    copied: "Link copied",
    whatsapp: "Share on WhatsApp",
    /** The message the owner's own WhatsApp opens with. */
    message: (name: string, link: string) => `Hi, you can now chat with ${name}: ${link}`,
  },
  whatsappNote:
    "People added by phone number only can reach you on WhatsApp, and only through this good bot's own WhatsApp number.",
  list: {
    empty: "Nobody is on the list yet. Until you add someone, nobody can chat.",
    columns: { who: "Who", kind: "How they sign in", status: "Status" },
    kinds: {
      phone: "Phone · WhatsApp only",
      email: "Email",
      user: "Ally user",
      organisation: "Organisation",
    },
    // Signed in: they proved this email or number to the assistant. Can chat: on the list, not seen yet.
    matched: "Signed in",
    never: "Can chat · send them the link",
    // COPY: approved (FX1 Stop 2). Organisation only, and this email is outside it.
    outside: "Can't chat · not in your organisation",
    removeConfirm: (who: string) => `Remove ${who}? They can't chat any more.`,
    removeYes: "Remove",
    removeCancel: "Cancel",
    remove: (who: string) => `Remove ${who}`,
    removeFailed: "Couldn't remove them. Try again.",
    loadFailed: "Couldn't load the list. Refresh to try again.",
  },
} as const;

// COPY: needs approval (FX2 D3, TEXTS-FX2 T21-T40): Ally admins' credit tools.
export const CREDIT_TOOLS_COPY = {
  note: "Note (why; Ally only)",
  ownerNote: "Reason the builder sees (optional)",
  ownerNoteHint:
    "Builders never see the note above. Without a reason here, their history says it was added by Ally.",
  needNote: "Add a note saying why.",
  failed: "That didn't work. Try again.",
  cancel: "Cancel",
  status: {
    title: "Account",
    isActive: "Active: this builder can build, test, and their good bots can answer.",
    isSuspended:
      "Suspended: nothing is spent. Their good bots show a notice with crisis information instead of answering.",
    suspend: "Suspend account",
    resume: "Resume account",
    confirmSuspend:
      "Suspend this account? Building, testing and every good bot's replies stop until you resume it. Crisis replies still go out.",
    confirmResume: "Resume this account? Its good bots answer again.",
    suspended: "Suspended.",
    resumed: "Resumed.",
  },
  renewal: {
    title: "Monthly top-up",
    none: "No monthly top-up.",
    running: (amount: string, day: number, next: string) =>
      `Tops the free balance back up to ${amount} on day ${day} each month. Next: ${next}.`,
    amount: "Top the free balance up to ($)",
    amountHint: "What is set aside for good bots is not touched.",
    day: "Day of the month",
    dayHint: "1 to 31. In shorter months it tops up on the last day.",
    needAmount: "Enter an amount above $0.",
    needDay: "Choose a day from 1 to 31.",
    start: "Start monthly top-up",
    update: "Save changes",
    stop: "Stop monthly top-up",
    confirm: (amount: string, day: number) =>
      `Top this builder's free balance back up to ${amount} on day ${day} each month?`,
    confirmStop: "Stop the monthly top-up? Nothing more is added.",
    saved: (next: string) => `Saved. Next top-up: ${next}.`,
    stopped: "Stopped.",
  },
  reverse: {
    action: "Reverse",
    checking: "Checking what is unused…",
    quote: (reversible: string, left: string, free: string) =>
      `Takes back ${reversible}: the unused part (${left} of this grant left, ${free} free balance).`,
    nothing: "Nothing of this grant is unused.",
    confirm: (amount: string) => `Take back ${amount} from this builder?`,
    submit: "Reverse",
    done: (amount: string) => `Reversed ${amount}.`,
  },
} as const;

/**
 * FX2 (Stop 3, answer 3): the creator's banner on their good bots list when a good bot's budget
 * is running low or used up. Dollars: the creator is the only one who sees it.
 */
export const LOW_BUDGET_COPY = {
  unnamed: "Your good bot",
  runningLow: (name: string, left: string, setAside: string) =>
    `${name} is running low: ${left} left of ${setAside}.`,
  usedUp: (name: string) =>
    `${name} has used its budget, so people who message it get a short notice instead of an answer.`,
  fromFree: (free: string) => `You have ${free} free to move to it.`,
  askAlly: "Ask Ally for more credits.",
  topUp: "Top it up",
} as const;
