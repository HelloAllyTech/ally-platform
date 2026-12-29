/**
 * UX3: the home says what's true, the same way everywhere. New wording for causes 4 to 6
 * (TEXTS-UX3.md). Kept out of HOME on purpose: HOME's tests compare every string with the
 * approved copy deck, and none of these is in it yet. // COPY: needs approval
 */
export const UX3_COPY = {
  /** U13: one set of words for where an assistant stands, everywhere. */
  // COPY: approved (TE1 UI, 11 Dec): "Live", was "On shift".
  status: { live: "Live", draft: "Still learning", paused: "Paused" },

  /** U10: the header, once it's on: published, or changes waiting. */
  header: {
    published: "Everything's published",
    pendingOne: "1 change not published yet",
    pending: "{n} changes not published yet",
    publish: "Publish changes",
    publishing: "Publishing…",
    done: "Published. People see your changes now.",
    failed: "Not published. Open Edit to see why.",
    // COPY: needs approval (SV3-4, E-29): the refused change is named, with its reason and Edit.
    refused: "Not published.",
    refusedChange: "{field}: {why}",
    edit: "Edit",
    // COPY: needs approval (RX1 K10) — Publish changes asks first, naming what goes live.
    confirmOne: "Publish 1 change?",
    confirmMany: "Publish {n} changes?",
    confirm: "Publish",
    cancel: "Cancel",
    /** The pending fields the change panel's table doesn't name (RX1 K10). */
    fields: {
      languages: "Languages",
      extraNever: "Things it must never say",
      ownerNotes: "Your notes",
      exactAnswers: "Exact answers",
      packRules: "Safety rules",
      pageLook: "How your chat page looks",
      sources: "What it knows",
      media: "What it can send",
    } as Record<string, string>,
    otherField: "Another setting",
  },

  /** U11: labels that say honestly where a text shows. */
  labels: {
    greetingHint:
      "Shown in Try it and on WhatsApp. Your chat page shows your welcome line instead.",
    disclaimerHint: "Not shown on your chat page. Ally's safety notice is shown instead.",
  },

  /** U18: what people see while it's paused, quoted exactly (ally-be `off-message.ts`). */
  paused: {
    page: "Your page is paused",
    home: "Your good bot is paused. People see: “{message}”, then the crisis numbers.",
    people: "People see: “{message}”, then the crisis numbers.",
    /** ally-be DEFAULT_OFF_MESSAGE.en, used when the owner hasn't written their own. */
    defaultMessage: "This good bot isn't available right now.",
  },

  /** U19: the small-number rule How it's doing uses, said the same way in This week. */
  thisWeek: {
    // COPY: approved 3 Dec (FX1 U19): said under the counts, never above them.
    few: "Fewer than 5 conversations this week, so these counts are all we can say yet.",
  },

  /** U20: before it's on, the empty state's one action is finishing setup, not sharing. */
  notOnYet: {
    empty: "Nobody has chatted yet. Turn it on and add people first.",
    action: "Finish setup",
  },

  /** U23: a row the template added. */
  sample: "Example from the template. Replace it with a real one, or delete it.",

  /** U26: plurals and leftovers. */
  plural: {
    conversationsOne: "1 conversation.",
    learnedPagesOne: "Learned 1 page",
    readToday: "Your oldest source was read today.",
    // COPY: approved 3 Dec (FX1 U26)
    required: "· required",
    chatPage: "Your chat page",
    staffAssistants: "{n} good bots",
  },

  /** U12, U14: the Assistants list card. */
  card: {
    messagesOne: "1 message, last 30 days",
    messages: "{n} messages, last 30 days",
    canUseOne: "1 person can use it",
    canUse: "{n} people can use it",
    nobodyCanUse: "Nobody can use it yet",
    // COPY: needs approval (SV3-15, E-28): a page open to anyone with the link.
    openCanUse: "Anyone with the link can use it",
    progress: "{done} of {total} done",
    open: "Open",
  },

  /** U14: the Home card names the same problem as the checklist. */
  problem: "Needs a look: {problem}",

  /**
   * 2 Dec (Shehbaz: "Turn it on is hidden inside Fine-tune"): turning on from the home's header
   * and its NEXT card, through the same go-live check. // COPY: needs approval
   */
  turnOn: {
    button: "Turn it on",
    turning: "Turning it on…",
    ready: "Ready to turn on. Only people you add can chat.",
    needs: "Before it can be turned on:",
    fix: "Finish these",
    on: "It's on. Only people you add can chat.",
    addPeople: "Add people",
    failed: "It couldn't be turned on: {reason}",
    failedPlain: "It couldn't be turned on. Try again.",
    anyway: "Turn it on anyway",
  },
} as const;

/** U18: the line people get while it's paused: the owner's own words, or Ally's default. */
export const awayMessage = (own: unknown): string =>
  typeof own === "string" && own.trim() ? own.trim() : UX3_COPY.paused.defaultMessage;
