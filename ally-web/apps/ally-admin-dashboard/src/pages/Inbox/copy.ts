/** The inbox's words (copy §23, chunk 11a). `inbox.test.ts` holds them to the deck. */
export const INBOX = {
  nav: "Inbox",
  allAssistants: "All good bots",
  back: "Back to chats",
  filters: {
    needs_person: "Waiting for you",
    live: "Chatting now",
    all: "All",
  },
  channels: {
    all: "All",
    whatsapp: "WhatsApp",
    web: "Chat page",
    widget: "Website",
  },
  /** UX2: the channel chips' group name, for screen readers. */
  channelsLabel: "Where they chat",
  takeOver: "Reply yourself",
  handBack: "Hand back",
  takenOver: "You're replying. Your good bot is paused in this chat.",
  someoneElse: "{name} is replying in this chat.",
  safety: "Safety",
  needsPerson: "Waiting for you",
  assistant: "Your good bot",
  replying: "{name} is replying",
  reasons: {
    asked: "Asked for a person",
    declined_twice: "Couldn't help twice",
    // The assistant passed the chat on with its hand_over tool (chunk 3b).
    assistant: "Your good bot passed it on",
  },
  replyPlaceholder: "Write a reply",
  send: "Send",
  windowOpen: "You can reply on WhatsApp until {time}.",
  windowClosed:
    "WhatsApp only lets you reply within 24 hours of their last message. You can reply again when they next write.",
  empty: "No conversations yet. They'll appear here as people chat.",
  pickChat: "Pick a chat to read it.",
  nobodyWaiting: "Nobody needs you right now.",
  /** UX2: under "Nobody needs you right now", when there are chats to see. */
  seeAll: "See all {n} chats",
  seeOne: "See the 1 chat",
  soundOn: "Sound on",
  soundOff: "Sound off",
  /** The sound toggle's name and tooltip (chunk 20d-2, deck §25). */
  soundTipOn: "Sound for new chats: on",
  soundTipOff: "Sound for new chats: off",
  today: "Today",
  yesterday: "Yesterday",
  addToCheckup: "Add to checkup",
  addedToCheckup: "Added to your checkup. It's asked in the next one.",
  // RX1 A5.
  safetyReport: {
    open: "This safety reply was wrong",
    legend: "What was wrong with it?",
    not_needed: "It wasn't needed",
    wrong_kind: "It was the wrong kind of reply",
    wrong_moment: "It came at the wrong time or repeated itself",
    note: "Anything else (optional)",
    send: "Send to Ally",
    cancel: "Cancel",
    sent: "Thanks. Ally will review this reply.",
  },
  helpful: "Helpful",
  notHelpful: "Not helpful",
  turnOnNotifications: "Turn on notifications",
  notifyNeedsPerson: "{business}: someone is waiting for you",
  notifySafety: "{business}: a safety message",
  /** What the assistant remembers about the person in a chat (chunk 8a, deck §28). */
  memory: {
    title: "What your good bot remembers about {name}",
    titleNoName: "What your good bot remembers about this person",
    sections: {
      open_items: "Still open",
      preferences: "Preferences",
      context: "Context",
    },
    from: "From their message on {date}",
    byTeam: "Changed by your team",
    empty: "Nothing yet. Notes appear here as they chat.",
    forget: "Forget",
    forgetLine: "Forget “{line}”",
    edit: "Edit",
    save: "Save",
    cancel: "Cancel",
    forgotten: "Forgotten.",
    invalid: "Write it in 1 to 200 characters.",
    neverStore: "That's on the list of things your good bot never remembers.",
    editFailed: "Couldn't change this. Try again.",
    forgetPerson: "Forget this person",
    confirmTitle: "Forget everything about {name}?",
    confirmTitleNoName: "Forget everything about this person?",
    confirmBody:
      "Your good bot forgets every note about them and the summaries of their chats. Their messages stay.",
    confirm: "Forget everything",
    keep: "Keep",
    forgotPerson: "Your good bot has forgotten them.",
    loadFailed: "We couldn't load what your good bot remembers.",
    retry: "Try again",
    intro:
      "It uses these in later chats, so {name} doesn't have to repeat themselves. You can change or forget any of it.",
    introNoName:
      "It uses these in later chats, so they don't have to repeat themselves. You can change or forget any of it.",
    about: "About them",
    name: "Name",
    noName: "Not given yet",
    beforeChat: "What they told the page before the chat",
    beforeChatHint: "Your good bot reads this in every chat.",
    notes: "Notes it keeps",
    sectionHints: {
      open_items: "Things they're waiting on. Marked done when sorted, or dropped after 30 days.",
      preferences: "How they like things. Used to suggest times and options.",
      context: "Useful background about them.",
    },
    saidHere: "Said on {date} in this chat",
    saidEarlier: "Said on {date} in an earlier chat",
    keptUntil: "Kept until {date}",
    keptForever: "Kept until forgotten",
    summary: "This chat so far",
    summaryHint:
      "Your good bot's own summary of the earlier messages, which it no longer reads word for word.",
    // MESH5: the summariser helper's note at this chat's end, for staff only (H-20 to H-25).
    chatEnd: "Note at chat end", // H-20
    chatEndHandover: "Written when the chat was handed to a person.", // H-21
    chatEndIdle: "Written after 30 minutes with no message.", // H-22
    chatEndAsks: "They asked", // H-23
    chatEndOpen: "Left to do", // H-24
    chatEndStaff: "Only your team sees this note.", // H-25
    neverKeeps: "It never keeps:",
    // COPY: needs approval (TF1 round 2). Memory's switch is in Settings, where these links go.
    changeNever: "Change this in Settings",
    off: "Your good bot doesn't remember people between chats.",
    // COPY: needs approval (TF1 round 2)
    turnOn: "Turn it on in Settings",
  },
} as const;

export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));

/** A chat's channel as the inbox names it: WhatsApp, Bot page, or Website (the widget, chunk 13). */
export const channelLabel = (chat: { channel: string; source?: "widget" | null }): string =>
  chat.source === "widget"
    ? INBOX.channels.widget
    : INBOX.channels[chat.channel === "web" ? "web" : "whatsapp"];

/**
 * What WhatsApp files the Inbox sends: ally-be's `WHATSAPP_MEDIA_LIMITS` (images 5 MB, documents
 * `WHATSAPP_DOCUMENT_MAX_BYTES`, 25 MB because uploads are held in memory). Change both together;
 * ally-be enforces it and says so in plain words.
 */
export const TEAM_FILE_LIMITS_MB = { image: 5, document: 25 } as const;

/**
 * WA-A: delivery ticks, files and the reply's extras. Approved 26 Nov
 * (`docs/agents-v2/TEXTS-WA-A.md`); kept apart from INBOX until it is in the copy deck.
 */
export const INBOX_WA = {
  delivery: {
    sent: "Sent",
    delivered: "Delivered",
    read: "Read",
    failed: "Not delivered",
  },
  voiceNote: "Voice note",
  transcript: "Transcript",
  noTranscript: "Couldn't be transcribed. They were asked to type it.",
  tooLong: "Over 2 minutes, so not transcribed. They were asked to type it.",
  fileNotStored: "The file couldn't be stored.",
  openFile: "Open {name}",
  photo: "Photo",
  attach: "Attach a file",
  attachHint:
    "JPEG or PNG up to {imageMb} MB, PDF or Office document up to {documentMb} MB. Your text goes with it.",
  removeFile: "Remove",
  addButtons: "Add reply buttons",
  buttonsHint: "Up to 3 buttons, 20 characters each. A tap comes back as its words.",
  buttonLabel: "Button {n}",
  /** MM1 (TEXTS-MM1 §5, approved): above a file the assistant sent. */
  sentFile: "Sent: {title}",
};
