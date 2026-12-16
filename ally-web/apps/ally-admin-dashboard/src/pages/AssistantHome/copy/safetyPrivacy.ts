/**
 * Wording for the safety and privacy settings, the knowledge review, copying knowledge and
 * duplicating. Kept out of HOME and COPY on purpose: their tests compare every string with the
 * approved copy deck, and none of these is in it yet.
 */
// COPY: needs approval
export const SAFETY_PRIVACY_COPY = {
  title: "Safety and privacy",
  /** UX3 (U8): the safety terms, also on Settings. */
  terms: {
    title: "Safety terms",
    hint: "Read and accept the safety terms. It can't be turned on until you do.",
    agreed: "You've agreed to the safety terms.",
  },
  hint: "Who uses this good bot, how long chats are kept, and how your team hears about someone who may be at risk.",
  saved: "Saved.",
  saveFailed: "That didn't save. Try again.",
  ownerOnly: "Only an author can make this setting less strict.",
  audience: {
    // COPY: needs approval (RX1 C5: was "Who will use it", read as the interview's "Who it serves")
    label: "Age group",
    unstated: "Not said yet",
    adults: "Adults only",
    includes_minors: "People who may be under 18",
  } as Record<string, string>,
  aboutChildren: {
    label: "It is about children",
    hint: "For parents, carers or teachers. In India, the support box on the chat page also gives Childline 1098.",
  },
  contact: {
    label: "How people reach a person",
    hint: "Add at least one: a phone number, an email or a web page.",
    phone: "Phone number",
    // COPY: needs approval (RX1 H3)
    phoneHint: "Crisis replies give this number too, beside the national ones.",
    email: "Email address",
    url: "Web page",
    save: "Save contact",
    // COPY: approved 3 Dec (FX1 N20): "Save contact" with every box empty said "Saved."
    empty: "Add a phone number, an email or a web page first.",
  },
  retention: {
    label: "Keep chats for (days)",
    hint: "From 7 to 365 days. After that they are deleted.",
  },
  noAnswer: {
    label: "When it doesn't know",
    say_unknown_offer_person: "Say it doesn't know and offer a person",
    say_unknown: "Say it doesn't know",
    offer_person: "Offer a person",
  } as Record<string, string>,
  alerts: {
    label: "Alerts when someone may be at risk",
    hint: "These can't be turned off. Choose how fast your team hears.",
    immediate: "Straight away",
    digest: "In a digest",
    recipients: "Extra email addresses to alert, one per line",
    recipientsHint: "Leave empty to alert the authors and responders.",
    save: "Save alerts",
  },
  // RX1 decision 3.
  safeguarding: {
    label: "Safeguarding contact",
    hint: "Emailed when a child may be reporting harm by someone in your organisation. Your team isn't told in that case. If the message names this person, they aren't emailed either.",
    name: "Name",
    email: "Email",
    save: "Save safeguarding contact",
    clear: "Remove",
  },
  wait: {
    label: "Wait before saying no one is available (minutes)",
    hint: "From 2 to 120 minutes.",
  },
  resume: {
    label: "After a chat is flagged",
    never: "Only a person hands it back",
    after_idle: "It can go back to the good bot after a quiet spell",
  } as Record<string, string>,
  timeZone: {
    label: "Time zone",
    hint: "A zone name such as Asia/Kolkata.",
  },
  archived: {
    saving: "Saving…",
    failed: "That didn't save. Try again.",
  },
  quick: {
    locked: "Fixed by Ally. The wording can't be changed.",
    numbers: "Regional numbers to add",
    numbersHint: "One per line. They are sent with this reply.",
    save: "Save numbers",
  },
  duplicate: {
    title: "Duplicate this chatbot",
    hint: "Copies the persona, settings, rules, quick replies and documents into a new draft that you own. People, channels, memory and conversations are not copied.",
    action: "Duplicate chatbot",
    working: "Duplicating…",
    done: "Copied. Open the copy",
    failed: "It didn't copy. Try again.",
  },
  knowledge: {
    // UX2 (P15): show what was found, in its words, and two plain choices.
    reviewTitle: "Check before use",
    reviewHint:
      "These may have private details in them, so your good bot doesn't use them until you check.",
    reviewEmpty: "Nothing to check.",
    found: "Found",
    foundOne: "We found {what}:",
    foundName: "We found what may be a person's name ({sample}).",
    foundKinds: {
      phone: "a phone number",
      email: "an email address",
      id_number: "an ID number",
      name: "a person's name",
    } as Record<string, string>,
    foundMore: "{n} more like this in the same file.",
    foundAsk: "If it's fine for the public to see, use it. Otherwise don't use this file.",
    approve: "It's fine, use it",
    exclude: "Don't use this file",
    ownerApprove: "Only an author can say a file is fine to use.",
    freshTitle: "Keep it fresh",
    freshDays: "Your oldest source was read {n} days ago.",
    freshNone: "No sources to read again yet.",
    readAgain: "Read again",
    reading: "Reading…",
    readChanged: "It changed, so it is being learned again.",
    readSame: "Nothing changed.",
    readFailed: "It didn't read. Try again.",
    copyTitle: "Copy from another good bot",
    copyHint: "Makes private copies of its documents here. Only good bots you can edit are listed.",
    copyPick: "Choose a good bot",
    copyAction: "Copy documents",
    copied: "Copied {n} documents. {skipped} skipped.",
    poolTitle: "Add from Ally's library",
    poolHint: "Documents Ally has prepared. Each one is copied to this good bot.",
    poolEmpty: "Nothing in the library yet.",
    poolAdd: "Add",
    poolAdded: "Added.",
    failed: "That didn't work. Try again.",
  },
  goLive: {
    audienceMissing: "Say who will use it.",
    purpose: "What it is for",
    purposeNote: "Say in a few words what it is for",
    purposes: {
      answer: "Answer questions",
      enquiries: "Take enquiries",
      training: "Train people",
      guide: "Guide people",
      // FX15 N10: a session bot's purpose showed as "session". COPY: approved by Shehbaz 16 Dec (FX15)
      session: "Run a guided session",
      custom: "Something else",
    } as Record<string, string>,
    contactSaved: "Contact saved.",
    mustFinish: "Still needed:",
  },
  access: {
    title: "Who may chat",
  },
} as const;
