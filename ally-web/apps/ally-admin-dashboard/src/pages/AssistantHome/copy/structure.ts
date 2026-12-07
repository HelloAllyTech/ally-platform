/**
 * Stage 2 (six sections, two-option home, corner menu). New strings live here, not in `HOME`,
 * which `copy.test.ts` holds word for word to the onboarding deck.
 * Every line below is new wording. // COPY: needs approval
 */
export const STRUCTURE = {
  sections: {
    // UX2: the glossary's words (`UX-REVIEW-CREATE.md` §4); the tab and the page are both "Inbox".
    overview: "Home",
    build: "Edit",
    conversations: "Inbox",
    channels: "Share",
    knowledge: "What it knows",
    settings: "Settings",
  },
  subtitles: {
    build: "How your assistant introduces itself and answers, and a test that it answers well.",
    channels: "Where people reach your assistant, and who can use it.",
    // MM1 (TEXTS-MM1 §1a).
    knowledge:
      "What your assistant learned, where it came from, your own lists, and what it can send.",
    settings: "Safety, quick replies, hand over, memory, your team and removing the assistant.",
  },
  parts: {
    personality: "How it answers",
    tune: "Fine-tune",
    checkup: "Test it",
    knows: "What it learned",
    lists: "Lists",
    // MM1 (TEXTS-MM1 §1a).
    media: "What it can send",
  },
  partsLabel: "Parts of this section",
  /** UX2 (§6): what the Inbox tab shows besides its name. */
  inboxTab: {
    unread: "{n} unread",
    live: "{n} chatting now",
  },
  channels: {
    // UX2 (§6): from Share → WhatsApp to its chats.
    whatsappChats: "See WhatsApp chats ({n})",
    whatsappLive: "{n} live now",
    pagesTitle: "Your pages",
    shareLinkTitle: "Link and QR code",
  },
  settings: {
    safetyTitle: "Safety",
    repliesTitle: "Quick replies",
    repliesHint: "Fixed replies for the messages people send most.",
    howTitle: "How it works",
    handoverTitle: "Hand over",
    memoryTitle: "Memory",
    peopleTitle: "People who help run this assistant",
    archivedTitle: "What an archived assistant says",
    archivedHint:
      "Shown to anyone who messages this assistant after you archive it. The crisis link is always added and can't be removed.",
    archivedPlaceholder: "This assistant is no longer available.",
    archiveTitle: "Archive or remove",
  },
} as const;
