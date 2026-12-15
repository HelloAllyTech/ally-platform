import { BUILDER_HOME } from "../../BuilderHome/copy";

import type { SectionId } from "../sections";

/**
 * Stage 2 (six sections, two-option home, corner menu). New strings live here, not in `HOME`,
 * which `copy.test.ts` holds word for word to the onboarding deck.
 * Every line below is new wording. // COPY: needs approval
 */
export const STRUCTURE = {
  /** The way back in the header; the wordmark above already says "Good Bots", so this names where it goes. */
  back: BUILDER_HOME.tabs.bots,
  sections: {
    // UX2: the glossary's words (`UX-REVIEW-CREATE.md` §4); the tab and the page are both "Inbox".
    overview: "Home",
    build: "Edit",
    checkup: "Test it",
    conversations: "Inbox",
    channels: "Share",
    knowledge: "What it knows",
    history: "History",
    settings: "Other settings",
  },
  subtitles: {
    history: "Every change to your good bot, who made it, and a way to undo it.",
    build: "How your good bot introduces itself and answers.",
    channels: "Where people reach your good bot, and who can use it.",
    // MM1 (TEXTS-MM1 §1a).
    knowledge:
      "What your good bot learned, where it came from, your own lists, and what it can send.",
    settings: "Safety, quick replies, hand over, memory, your team and removing the good bot.",
  },
  parts: {
    personality: "How it answers",
    tune: "Fine-tune",
    knows: "What it learned",
    lists: "Lists",
    // MM1 (TEXTS-MM1 §1a).
    media: "What it can send",
  },
  partsLabel: "Parts of this section",
  /** TE1 UI: the page's one menu on the left (a picker on a phone). */
  shell: {
    // COPY: needs approval (TE1 UI). The heading over the pages that aren't setup.
    more: "More",
    // COPY: needs approval (TE1 UI). The phone's one picker: "Section: About the bot ▾".
    picker: "Section",
    // FIX-14DEC 2 (UI2): a tab's name where it differs from the menu's (there "Other settings").
    tabs: { settings: "Settings" } as Partial<Record<SectionId, string>>,
  },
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
    peopleTitle: "People who help run this good bot",
    archivedTitle: "What an archived good bot says",
    archivedHint:
      "Shown to anyone who messages this good bot after you archive it. The crisis link is always added and can't be removed.",
    archivedPlaceholder: "This good bot is no longer available.",
    archiveTitle: "Archive or remove",
    // The engine settings that sat behind the header's More menu. // COPY: needs approval
    engineTitle: "Engine",
    engineHint:
      "How this good bot answers (what it answers from, the model) and its own engine settings.",
    engineShow: "Show engine settings",
    engineHide: "Hide engine settings",
  },
} as const;
