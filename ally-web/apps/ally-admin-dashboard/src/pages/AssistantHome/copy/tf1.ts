/**
 * TF1's new owner-facing wording, in one place (docs/agents-v2/TEXTS-TF1.md holds the same lines
 * for one approval).
 */
// COPY: needs approval. Every line below is new wording.
export const TF1_COPY = {
  overview: {
    /** S1: a never-published assistant goes live from Build, where the checklist is. */
    finishToGoLive: "Finish setup and go live",
    turnOnFailed: "Couldn't turn it on. {reason}",
    turnOnFailedNoReason: "Couldn't turn it on. Try again.",
  },
  goLive: {
    /** S2: replies are paid from the assistant's budget; going live sets aside a starting one. */
    // UX2: no dollar amounts to owners; the budget stays in Settings for those who look.
    budgetAdded: "Uses your free credits. You won't be charged.",
    budgetNone:
      "It can't answer anyone yet: no free credits are set aside for it. Ask your Ally contact for more.",
  },
  helpline: {
    /** S4: a template-written helpline number waits for the owner's confirmation. */
    waiting:
      "Your helpline number ({numbers}) isn't in crisis replies yet. Check it's right, then confirm it.",
    /** TF1 round 2, S-1: the owner sees and edits exactly what crisis replies will give. COPY: needs approval. */
    field: "Number crisis replies give",
    preview: "Crisis replies will add: “You can also call {numbers}.”",
    confirm: "Use it in crisis replies",
    confirmed: "Crisis replies now give {numbers} beside the national numbers.",
    failed: "Couldn't confirm it. Try again.",
  },
  create: {
    /** S6: Create's Pick a template shows the use-case templates; the older starting points below. */
    moreStartingPoints: "More starting points",
  },
  inbox: {
    /** S5: one row per person. */
    chats: "{n} chats",
    otherChats: "Their other chats",
    newerChat: "They've started a newer chat. Reply there so they see it.",
    openNewer: "Open their latest chat",
    /** A chat the crisis check flagged showed "Needs a person · undefined". */
    crisisReason: "May be at risk",
  },
  sources: {
    /** F4: a file held for personal details, where it was added (was a raw "needs_review"). */
    held: "Check before use: see below",
  },
  list: {
    /** F5: a card for an assistant still in setup also opens its home. */
    openHome: "Open",
  },
  access: {
    /** B2: who can chat, in one plain line, in Channels (the cover says the same to visitors). */
    invite: "Who can chat: only the people on this list. Share the link with them yourself.",
    organisation: "Who can chat: people in your organisation, after they confirm their work email.",
    public: "Who can chat: anyone with the link.",
    /** Public shown as a choice, switched off for now (25 Nov). */
    publicChoice: "Public",
    publicChoiceLabel: "Public (off for now)",
    publicChoiceHint: "Anyone with the link can chat, with no sign-in. Off for now.",
    /** A page that is public already (set before this choice existed). */
    publicNow:
      "This page is public now. Choose Invite only to let only the people on this list chat.",
    emptyWhilePublic:
      "Nobody is on the list. While the page is public, the list isn't used: anyone with the link can chat.",
    sitesHintPublic:
      "The chat bubble can go on any website. These are the sites it has appeared on. While your page is public, anyone can chat there without signing in.",
    switchFailed: "Couldn't change who can chat. Try again.",
    /** TF1 round 2 (Akshar): an organisation-only page shows its setting as a choice. COPY: needs approval. */
    organisationChoice: "Organisation only",
    organisationChoiceHint: "People in your organisation, after they confirm their work email.",
    /**
     * FX21 TA-4: Public, once the platform allows it, as a choice that works. Asks first: it opens
     * the chat to anyone who has the link.
     */
    // COPY: TEXTS-FX21 C-2, needs approval
    publicOpen: "Anyone with the link",
    // COPY: TEXTS-FX21 C-3, needs approval
    publicOpenHint: "Anyone who has the link can chat, with no sign-in.",
    // COPY: TEXTS-FX21 C-4, needs approval
    publicConfirm: "Let anyone with the link chat? They won't need to sign in.",
    // COPY: TEXTS-FX21 C-5, needs approval
    publicConfirmYes: "Yes, open it",
    // COPY: TEXTS-FX21 C-6, needs approval
    publicConfirmNo: "Cancel",
  },
} as const;
