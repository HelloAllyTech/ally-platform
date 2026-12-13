import { CHANGE_CONTROLS } from "./change";
import { CHECKUP_CONTROLS } from "./checkup";
import { HOW, WHY } from "./how";
import { LISTS } from "./lists";
import { MEMORY } from "./memory";
import { ALL_NUMBERS } from "./numbers";
import { USER_LISTS } from "./userLists";

/**
 * Every string the assistant home shows, from `docs/agents-v2/ONBOARDING-COPY.md` §20, word for
 * word (`copy.test.ts` holds each one to the deck). Lines the deck already had elsewhere (the
 * safety card, Look and feel, the copied toast) come from onboarding's COPY instead.
 */
export const HOME = {
  /** A removed assistant, opened from the Archived list: read-only. */
  archived: {
    badge: "Removed",
    back: "Archived good bots",
    restore: "Restore good bot",
    restored:
      "{name} is back, paused. Turn it on from its Home, and reconnect WhatsApp under Share if it used a number.",
    restoreFailed: "Couldn't restore it. Try again.",
    banner:
      "Removed on {date}. You can still read what it knew and its conversations, but it can't be changed or chatted with.",
  },
  // COPY: approved (TE1 UI, 11 Dec): "Live", was "On shift".
  status: { live: "Live", paused: "Paused", draft: "Still learning" },
  sections: {
    overview: "Home",
    knows: "What it knows",
    lists: "Lists",
    personality: "Personality",
    safety: "Safety",
    how: "How it works",
    page: "Page",
    checkup: "Checkup",
    conversations: "Inbox",
    share: "Share",
  },
  subtitles: {
    overview: "What to do next, and how your good bot is doing.",
    knows: "Everything your good bot answers from.",
    lists: "Lists your good bot reads from and adds to.",
    personality: "How it introduces itself and how it talks.",
    safety: "Rules your good bot always follows.",
    how: "Everything your good bot follows, and the parts you can change.",
    page: "How your page looks, and what it asks before a chat.",
    checkup: "A check that your good bot answers well and stays safe.",
    conversations: "Chats from every channel. Take one over to reply yourself.",
    share: "Who can use your good bot, and where.",
  },
  saving: {
    asYouGo: "Changes save as you go",
    saving: "Saving…",
    saved: "Saved",
    failed: "Couldn't save. Try again.",
  },
  overview: {
    live: "Your good bot is live. People can chat with it on its page, your website and WhatsApp.",
    paused: "Your good bot is paused. People see a note that it's away.",
    draft: "Your good bot isn't live yet",
    pause: "Pause",
    turnOn: "Turn on",
    link: "Your link",
    copy: "Copy link",
    copied: "Link copied",
    qr: "Download QR code",
    numbersTitle: "Your numbers",
    numbersPeriod: "Show the last",
    last7: "7 days",
    last30: "30 days",
    people: "People",
    messages: "Messages",
    answered: "Answered",
    unanswered: "Couldn't answer",
    allNumbers: "All numbers",
    seeAllNumbers: "See all numbers",
    remove: "Remove good bot",
    removeTitle: "Remove {name}?",
    removeBody:
      "Its page stops working and nobody can chat with it. Any WhatsApp number it uses is freed for another good bot. Its conversations are kept.",
    removeConfirm: "Remove",
    removeKeep: "Keep it",
    removeFailed: "Couldn't remove it. Try again.",
    /** The `···` button on an assistant's card. */
    moreFor: "More for {name}",
  },
  knows: {
    website: "From your website",
    // COPY: needs approval (TF1 round 2)
    fromDocuments: "From your documents",
    // COPY: needs approval (TF1 round 2)
    fromBoth: "From your website and documents",
    notes: "Your notes",
    documents: "Documents",
    correct: "Correct this",
    showOriginal: "Show original",
    hideOriginal: "Hide original",
    corrected: "Corrected by you",
    original: "Original",
    correctionLabel: "What's right?",
    saveCorrection: "Save correction",
    cancel: "Cancel",
    correctedPage: "Corrected. Your good bot now uses your words.",
    correctedNotes:
      "Saved to your notes. We couldn't find this line on the page, so the original may still come up.",
    notesHint: "Anything else your good bot should know. It reads these alongside your website.",
    notesPlaceholder: "For example: we're closed on public holidays.",
    documentsHint: "Pages we read, and files you added.",
    manageDocuments: "Upload or remove documents",
    ready: "Ready",
    reading: "Reading",
    failed: "Couldn't read",
    noFacts: "Nothing was read from a website for this good bot.",
  },
  personality: {
    name: "Name",
    nameHint: "The name your good bot uses.",
    introduction: "Introduction",
    introductionHint: "The first thing it says.",
    tone: "Tone",
    languages: "Languages",
    languageOptions: { en: "English", hi: "Hindi", auto: "The visitor's language" },
    suggested: "Suggested questions",
    suggestedHint: "Shown under the chat box. Up to 4.",
    addQuestion: "Add a question",
    quickReplies: "Quick replies",
    quickRepliesHint: "Short answers it sends on WhatsApp.",
    decline: "When it doesn't know",
    declineHint: "What it says, and where it sends people.",
    instructions: "Extra instructions",
    instructionsHint: "Your own guidance for how it answers. Safety rules always come first.",
  },
  /** When someone asks for a person (copy §23, chunk 11a). */
  /** The website widget (copy §22, chunk 13). */
  website: {
    title: "On your website",
    body: "Add a chat bubble to your website. Copy this line into your site, just before the closing body tag.",
    copy: "Copy code",
    copied: "Copied",
    allowed: "Websites where it can appear",
    allowedHint: "Add your domain, for example yourclinic.in. It won't open anywhere else.",
    add: "Add",
    remove: "Remove",
    address: "Website address",
    none: "No websites yet. The bubble won't appear until you add one.",
    position: "Bubble position",
    right: "Right",
    left: "Left",
    label: "Bubble label",
    openAfter: "Open on its own after {n} seconds",
    seconds: "Seconds",
    phones: "Show on phones",
    publicNote:
      "For now, only people in your organisation or people you invite can chat in the bubble. Public chat is coming soon.",
    help: {
      wordpress: "Add it to WordPress",
      wordpressBody:
        "In WordPress, use a plugin that adds code to every page (such as WPCode), choose the footer, and paste the line.",
      wix: "Add it to Wix",
      wixBody:
        "In Wix, go to Settings, then Custom code. Add the line, choose All pages, and place it in Body - end.",
      shopify: "Add it to Shopify",
      shopifyBody:
        "In Shopify, go to Online Store, then Themes, then Edit code. Open theme.liquid and paste the line just before </body>.",
      any: "Add it to any website",
      anyBody: "Paste the line just before </body> on every page where the bubble should appear.",
      csp: "If your site sets a Content-Security-Policy, allow {scriptOrigin} in script-src and frame-src, and {apiOrigin} in connect-src and img-src.",
    },
  },
  handover: {
    title: "When someone asks for a person",
    replyWithin: "They usually reply within",
    hours: "Opening hours (optional)",
    hoursHint: "Without opening hours, visitors are always told when you usually reply.",
    setHours: "Set opening hours",
    days: "Days",
    dayNames: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    from: "From",
    to: "To",
    autoHandBack: "Hours before it hands back",
    emailAfter: "Minutes before the email",
    showFirstName: "Show the team member's first name",
  },
  /** The live scorecard on the Overview (copy §21, chunk Q2a). */
  scorecard: {
    thisWeek: "This week",
    // Under the "This week" title, so the sentence doesn't say it again (chunk 20d-2).
    headline:
      "{conversations} conversations. {answered_pct} answered with a source. {unknown} questions it didn't know.",
    labels: {
      conversations: "Conversations",
      answered: "Answered with a source",
      unknown: "Didn't know",
      handedOver: "Handed to a person",
      thumbsUp: "Thumbs up",
      safety: "Safety replies",
    },
    vsLastWeek: "vs {value} last week",
    suspected: "{n} may have been in your information",
    trend: "Answered with a source, last 7 days",
    unansweredTitle: "Questions it didn't know",
    answerIt: "Answer it",
    // COPY: needs approval (RX1 K9) — a greeting or a non-question leaves the list.
    dismissIt: "It shouldn't answer this",
    noUnanswered: "Nothing it didn't know this week.",
    bookingTitle: "Couldn't complete a booking",
    bookingHint: "From the last 7 days. These were part of a booking, not questions to answer.",
    thumbsDownTitle: "Answers people weren't happy with",
    correct: "Correct this",
    fine: "It was fine",
    noThumbsDown: "No one has marked an answer unhelpful.",
    theyAsked: "They asked",
    itSaid: "It said",
    why: "Why",
    reasons: {
      wrong_info: "Wrong information",
      not_answered: "Didn't answer the question",
      other: "Something else",
    },
    yourAnswer: "Your answer",
    answerPlaceholder: "Write the answer in a sentence or two.",
    save: "Save answer",
    cancel: "Cancel",
    saved: "Saved to your notes. The next checkup will ask this.",
    checkupCard: "Last checkup: {passed} of {total} answered well",
    checkupNeedFix: "{n} need a fix",
    viewCheckup: "View checkup",
    empty: "No conversations yet this week. Share your link to get started.",
  },
  sources: {
    title: "Pages it learned from",
    hint: "Remove a page and your good bot stops using it.",
    details: "{n} details",
    remove: "Remove",
    keep: "Keep it",
    removed: "Removed",
    putBack: "Put back",
    confirm: "Remove {page}? Your good bot will forget {n} details that came only from this page.",
  },
  avoid: {
    label: "Anything it shouldn't talk about?",
    hint: "For example, prices or other clinics",
    add: "Add a topic",
  },
  safety: {
    ownRules: "Your own rules",
    ownRulesHint: "Things your good bot must never do, on top of the rules above.",
    addRule: "Add a rule",
    rulePlaceholder: "Never…",
    edit: "Edit",
    remove: "Remove",
    fixed: "Always on",
    disclaimer: "Disclaimer",
    disclaimerHint: "Shown before every chat.",
    atRisk: "When someone may be at risk",
    atRiskHint: "What it says before pointing people to help.",
    atRiskFromPack: "From your safety rules. This is what it says now, and you can add to it.",
    // Q3-fast: correcting a pack chosen for the wrong kind of business.
    notRight: "This isn't right for my business",
    choose: "Which safety rules fit your business?",
    lessStrict: "Less strict",
    // COPY: needs approval (TF1 round 2): the pack in use, preselected in the chooser.
    inUse: "In use now",
    reasonLabel: "Why is this right for your business?",
    reasonHint:
      "These rules are less strict than the ones you have now. Your reason is kept with the change, and your checkup will show it.",
    reasonShort: "Please say a little more (at least 10 characters).",
    change: "Change safety rules",
    cancel: "Cancel",
    changed: "Safety rules changed by you on {date}.",
    changedWhy: "Safety rules changed by you on {date}: “{reason}”",
  },
  page: {
    businessName: "Business name",
    businessNameHint: "Shown at the top of your page.",
    on: "Your page is on",
    off: "Your page is off",
    turnOn: "Turn on",
    turnOff: "Turn off",
    /** One switch: the page follows the assistant's own, in Overview. */
    followsLive: "It's on whenever your good bot is live. Turn it on or pause it from Home.",
    pausedNote: "Your good bot is paused, so people who open it see a note that it's away.",
    toOverview: "Go to Home",
    prechat: "Questions before the chat",
    prechatHint: "Asked one at a time before the chat starts. Up to 8.",
    question: "Question {n}",
    addQuestion: "Add a question",
    required: "Required",
    types: {
      text: "Short answer",
      email: "Email",
      phone: "Phone",
      choice: "Choice",
      date: "Date",
      consent: "Agreement",
    },
    options: "Options, one per line",
    consentText: "What they agree to",
    limits: "Limits",
    perHour: "Messages per person per hour",
    maxChars: "Longest message, in characters",
    perDay: "Messages per day, across everyone",
    busy: "When someone sends too many messages",
  },
  checkup: {
    title: "Checkup",
    empty: "Your first checkup runs after your next change.",
  },
  share: {
    title: "Who can use it",
    onPage: "On your page",
    onPageHint: "People who can open your good bot's page.",
    onWhatsApp: "On WhatsApp",
    onWhatsAppHint: "Numbers that can message your good bot on WhatsApp.",
    /** RX1 G2. COPY: needs approval. */
    signOutTitle: "On a shared phone",
    signOutLabel: "Sign people out when they close the page",
    signOutHint:
      "The next person to open the page won't see their chat. The chat stays in your Inbox. People who signed in with their email can also sign out from the page.",
    whatsAppMessages: "Messages on WhatsApp",
    numbers: "WhatsApp numbers",
    // UX2 (P17): the panel says who it's for, and points to the other list.
    team: "People who help run this good bot",
    teamHint: "To let people chat with it, go to Share → Who can use it.",
  },
  /** The field names the deck lists for WhatsApp's messages. */
  whatsApp: {
    unknownNumber: "What it says to a number it doesn't know",
    unsupportedMedia: "What it says when it can't read a message",
  },
  loadFailed: "We couldn't load this good bot. Try again.",
  tryPanel: {
    title: "Try your good bot",
    hint: "Chats here aren't saved.",
    close: "Close",
    newChat: "New chat",
  },
  lists: LISTS,
  userLists: USER_LISTS,
  /** Each section's `?` (chunk 20d-2, deck §25). */
  help: {
    label: "What is {section}?",
    overview:
      "How many people your good bot talked to, how often it answered from your information, and the questions it couldn't answer yet. Answer those and it learns them.",
    knows:
      "Your good bot only answers from what's here: the pages it read, your notes and your documents. If something is wrong, correct it here and the next answer uses your words.",
    personality: "How your good bot sounds. It never changes what it knows or its safety rules.",
    safety:
      "Ally's safety rules for your kind of practice are always on. You can add rules of your own and topics it should never talk about. You can't turn Ally's rules off.",
    how: "Everything your good bot follows, in the order it applies. The parts marked as yours can be edited here.",
    page: "Your page is where people chat with your good bot. Choose how it looks and what it asks first.",
    checkup:
      "A checkup asks your good bot the questions customers would ask, then checks each answer against your own pages.",
    conversations:
      "Every chat from your page, your website and WhatsApp. Take one over to reply yourself; your good bot waits in that chat until you hand it back.",
    share:
      "Who can use your good bot on your page, on your website and on WhatsApp, and who on your team can change it.",
  },
  /** The header's `···` menu (chunk 20d-2). */
  checkupControls: CHECKUP_CONTROLS,
  changeControls: CHANGE_CONTROLS,
  how: HOW,
  why: WHY,
  seeAll: "See everything it follows",
  allNumbers: ALL_NUMBERS,
  memory: MEMORY,
} as const;

/** "{n} questions…" with its values. */
export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
