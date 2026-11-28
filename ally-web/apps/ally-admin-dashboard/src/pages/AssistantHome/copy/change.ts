/** The Change panel (chunk 20d-2, deck §25); part of `HOME`. */

export const CHANGE_CONTROLS = {
  subtitle:
    "Describe a change in your own words. I'll show exactly what will change. Nothing changes until you approve it, and you can undo it.",
  canTitle: "What I can change",
  can: [
    "Welcome message",
    "Tone",
    "Languages",
    "Business details",
    "Your instructions",
    "Topics to avoid",
    "Quick replies",
    "Pages it knows",
  ],
  cantTitle: "What I can't change",
  cant: ["Safety rules: these can only be added to.", "Who can open your page: that's in Share."],
  notThis: "Not this",
  tabs: {
    change: "Change",
    history: "History",
  },
  afterApply: "You changed your assistant. Run a checkup to see the effect.",
  runCheckup: "Run checkup",
  historyEmpty: "Nothing has changed yet. Tell me below what you'd like to change.",
  fromPanel: "From the Change panel",
  byHand: "Edited by hand",
  // COPY: needs approval (TF1 round 2)
  activity: "Done elsewhere",
  // COPY: needs approval (TF1 round 2): a status as the History shows it.
  statuses: { live: "Live", paused: "Paused", draft: "Not live yet" } as Record<string, string>,
  undo: "Undo",
  restore: "Restore",
  undone: "Undone",
  who: "{who} · {when}",
  fields: {
    name: "Business name",
    assistantName: "Your assistant's name",
    introduction: "The introduction",
    tone: "The tone",
    instructions: "Your instructions",
    declineText: "What it says when it doesn't know",
    disclaimer: "The disclaimer",
    crisisText: "What it says when someone may be at risk",
    suggestedQuestions: "Suggested questions",
    avoidTopics: "Topics to avoid",
    prechat: "Questions before the chat",
    pageLimits: "Limits",
    language: "Languages",
    pageStatus: "Your page",
    pageAccess: "Who can open your page",
    handover: "When someone asks for a person",
    widget: "The website bubble",
    whatsappAccess: "Who can message it on WhatsApp",
    busyText: "What it says when someone sends too many messages",
    unknownNumberText: "What it says to a number it doesn't know",
    unsupportedMediaText: "What it says when it can't read a message",
    rules: "Your own rules",
    // COPY: needs approval (TF1 round 2): changes made outside these fields.
    status: "Live or paused",
    audience: "Removed from who may chat",
    helpline: "Helpline numbers confirmed",
  },
} as const;

/**
 * UX2 (§9): the suggestions under "Change your assistant", fitting what the assistant is for.
 * A helpline was offered "Don't discuss prices" and "Add our new branch". Assistants made from an
 * organisation's template get these; businesses keep the deck's (`COPY.change.examples`).
 */
export const CARE_CHANGE_EXAMPLES = [
  "Make it warmer",
  "Add Hindi",
  "Use simpler words",
  "Shorten the greeting",
];
