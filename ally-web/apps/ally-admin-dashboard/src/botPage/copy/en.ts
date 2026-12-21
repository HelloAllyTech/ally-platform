/** The bot page's own words, in English. `hi.ts` has the same shape (checked by the type below). */
export const en = {
  lang: "en",
  start: "Start",
  poweredBy: "Powered by Ally",
  loading: "Loading…",
  cover: {
    privateNote: "Only invited people can use this chat.",
    organisationNote: "For members of the organisation. You'll confirm your work email first.",
    coverAlt: "{business} cover image",
  },
  access: {
    emailTitle: "Confirm your email",
    emailHelp: "We'll send a 6-digit code to this address.",
    emailLabel: "Email address",
    emailPlaceholder: "you@example.com",
    sendCode: "Send code",
    codeTitle: "Enter your code",
    codeHelp: "If {email} can use this chat, a code is on its way. It works for 10 minutes.",
    codeLabel: "6-digit code",
    verify: "Continue",
    resend: "Send a new code",
    resendIn: "Send a new code in {seconds}s",
    changeEmail: "Use a different email",
    // Says nothing about whether this address is allowed in: the server answers the same either way,
    // so the page can't be used to find out who has access.
    noCode:
      "No code? Only people who've been given access to this chat get one. Try the email address you were given access with.",
    invalidEmail: "Enter a valid email address.",
    // WA-C §4. COPY: approved 2 Dec 2026 (TEXTS-WA-C.md).
    whatsappContinue: "Continue with WhatsApp",
    whatsappOr: "Or use your email",
    whatsappTitle: "Send the message in WhatsApp",
    whatsappHelp:
      "WhatsApp opens with a message ready. Press send, then come back. This page moves on by itself.",
    whatsappOpen: "Open WhatsApp",
    whatsappWaiting: "Waiting for your message…",
    whatsappExpired: "That took too long. Tap Continue with WhatsApp again.",
    whatsappUseEmail: "Use email instead",
    youreIn: "You're in, {name}",
    youreInNoName: "You're in",
    chatOnWhatsApp: "Chat on WhatsApp instead",
  },
  prechat: {
    progress: "Question {n} of {total}",
    next: "Next",
    back: "Back",
    finish: "Start chatting",
    optional: "Optional",
    required: "Please answer this question.",
    choose: "Choose one",
    agree: "I agree",
  },
  chat: {
    inputLabel: "Your message",
    placeholder: "Type your question…",
    send: "Send",
    newChat: "New chat",
    suggested: "You can ask",
    sources: "Sources",
    you: "You",
    signedInAs: "Signed in as {email}",
    /** RX1 G2. COPY: needs approval. */
    signOut: "Sign out",
    /** CR4 C5-C7 (approved): an invited person's own share, under the header. Never dollars. */
    share: {
      left: "{pct}% of your share left",
      underOne: "Less than 1% of your share left",
      usedUp: "You've used your share for this bot. Please ask {organisation} to add more.",
    },
    /** TF1 round 2 (Saathi B-2). COPY: needs approval. */
    yourName: "Your name: {name}",
    removeName: "Remove",
    /** TF1 round 2 (Sahyog N-14): a message that didn't reach us. COPY: needs approval (TF1 round 2). */
    notSent: "Not sent",
    sendAgain: "Send again",
    tooLong: "{count} of {max} characters",
    headerIdle: "Answers from {name}'s own information",
    typing: "Typing…",
    /** A person stepping in (copy §23, chunk 11a). */
    talkToPerson: "Talk to a person",
    /** What a new chat offers to do, as cards. COPY: needs approval. */
    start: {
      heading: "I can help you with",
      orAsk: "Or ask",
      book: { title: "Book {item}", sub: "Pick a day and time", send: "I'd like to book {item}." },
      callback: {
        title: "Ask us to call you",
        sub: "Leave your number and we'll call you back",
        send: "Please call me back.",
      },
      request: { title: "{list}", sub: "Ask for it here", send: "I'd like help with {list}." },
      browse: { title: "{list}", sub: "See what we offer", send: "Tell me about your {list}." },
      // COPY: needs approval (RX1 K30) — a browse card's line by the list it reads, so two cards
      // never say the same thing; any other list keeps "See what we offer".
      browseSubs: {
        service_locations: "Find a place near you",
        support_groups: "Find a group to join",
        support_contacts: "Find who to talk to",
        mh_resources: "Things to read and watch",
        ways_to_give: "See how you can help",
        volunteer_shifts: "See open shifts",
        opportunities: "See what's open now",
        updates: "See what's new",
      } as Record<string, string>,
      image: { title: "See photos", sub: "We'll show you", send: "Can you show me some photos?" },
      video: {
        title: "Watch a video",
        sub: "We'll play it here",
        send: "Can you show me a video?",
      },
      audio: {
        title: "Listen to a recording",
        sub: "We'll play it here",
        send: "Can you play me a recording?",
      },
      document: {
        title: "Get a document",
        sub: "We'll send the file",
        send: "Which documents can you send me?",
      },
      /** A single file: its own title. */
      one: { sub: "We'll send it here", send: 'Can you send me "{title}"?' },
      person: { title: "Talk to a person", sub: "Someone from {business} will reply" },
    },
    joined: "{sender} has joined the chat.",
    backToAssistant: "You're chatting with the bot again.",
    /** "Was this helpful?" under an answer (copy §21, chunk Q2a). */
    feedback: {
      question: "Was this helpful?",
      up: "Helpful",
      down: "Not helpful",
      whatWrong: "What was wrong?",
      reasons: {
        wrong_info: "Wrong information",
        not_answered: "Didn't answer my question",
        other: "Something else",
      },
      notePlaceholder: "Tell us more (optional)",
      send: "Send",
      skip: "Skip",
      thanks: "Thanks, this helps the team improve it.",
    },
    status: {
      thinking: "Thinking…",
      searching: "Looking it up…",
      found: "Reading what I found…",
      checking: "Checking the answer…",
      rewriting: "Improving the answer…",
      writing: "Writing the reply…",
    },
  },
  /**
   * What the assistant is doing, step by step, and what it did (copy §30, chunk 6b). `{list}` is a
   * list's name as the owner wrote it; `{when}` a day and time ("Thu 19 Nov, 11:00"); `{business}`
   * the page's title.
   */
  steps: {
    doing: {
      reading: "Reading your message…",
      search: "Searching {business}'s information…",
      findTimes: "Checking free times…",
      find: "Looking in {list}…",
      findAny: "Looking it up…",
      create: "Booking {when}…",
      createAny: "Saving your details…",
      update: "Updating your booking…",
      cancel: "Cancelling your booking…",
      hand_over: "Passing this to the team…",
      writing: "Writing a reply…",
      slow: "Still working on it…",
    },
    done: {
      search: "Searched {business}'s information",
      findTimes: "Checked free times",
      find: "Looked in {list}",
      findAny: "Looked it up",
      create: "Booked {when}",
      createAny: "Saved your details",
      update: "Updated your booking",
      cancel: "Cancelled your booking",
      hand_over: "Passed this to the team",
    },
    /** The collapsed line's button, for screen readers. */
    show: "Show what I did",
    hide: "Hide what I did",
    card: {
      create: "Booked",
      update: "Changed",
      cancel: "Cancelled",
    },
    // Q4 G5: the card's headline by what the list is for, never "Booked" for a callback.
    headline: {
      booked: "Booked",
      registered: "Registered",
      callback: "Callback requested",
      application: "Application received",
      order: "Order placed",
      request: "Request raised",
      sent: "Sent to the team",
      saved: "Saved",
      changed: "Changed",
      cancelled: "Cancelled",
    },
  },
  /**
   * Crisis information shown to every visitor on the sign-in screen, before any code is asked for,
   * and the fixed notifications for a blocked turn (stage 6, R1/R6). COPY: needs approval
   */
  crisis: {
    title: "If you need support now",
    link: "Find a helpline near you at findahelpline.com",
    linkLabel: "findahelpline.com",
    linkUrl: "https://findahelpline.com",
    numbers: "You can call {numbers}.",
    // COPY: needs approval (TF1 round 2, Saathi B-9): where no assistant is known.
    emergency: "If you're in danger, call your local emergency number (112 in India).",
    // COPY: needs approval (TF1 F17): no invitation email is sent; the owner shares the link.
    invited: "If you were invited, use the email address the team added for you.",
    // COPY: needs approval (UX2 stop 2, approved in principle 28 Nov): the compact line.
    urgent: "Need urgent help?",
    moreHelp: "More help",
  },
  blocked: {
    // FX2 M10 (TEXTS-FX2 T41): the paused page's words.
    OUT_OF_CREDITS: "This bot isn't available right now.",
    REMOVED_FROM_LIST: "This bot is available by invitation only.",
    crisisLead: "If you need support now, you can find a helpline near you at",
  },
  /** The website widget (copy §22, chunk 13). */
  embed: {
    close: "Close",
  },
  // CP1 (TEXTS-CP1 §4, approved 7 Dec): the welcome's picture or sound, and the chips' group.
  look: {
    playWelcome: "Play welcome message",
    pauseWelcome: "Pause",
    enlarge: "Enlarge picture",
    closeImage: "Close",
    suggested: "Suggested questions",
    audioFailed: "Couldn't play this. Try again.",
  },
  errors: {
    BOT_PAGE_NOT_FOUND: "This chat link isn't available. It may have been turned off.",
    BOT_PAGE_BOT_CHECK_FAILED: "We couldn't confirm you're a person. Please try again.",
    BOT_PAGE_START_AGAIN: "Your session has ended. Please start again.",
    BOT_PAGE_NOT_ALLOWED: "This email can't use this chat. Ask the person who shared the link.",
    BOT_PAGE_CODE_WRONG: "That code isn't right. Please check it and try again.",
    BOT_PAGE_CODE_EXPIRED: "That code has expired. Ask for a new one.",
    BOT_PAGE_CODE_TOO_MANY: "Too many tries. Ask for a new code.",
    BOT_PAGE_EMAIL_UNAVAILABLE:
      "We couldn't send the email just now. Please try again in a minute.",
    BOT_PAGE_THROTTLED: "You're sending messages quickly. Please wait {minutes} min and try again.",
    BOT_PAGE_BUSY_UNAVAILABLE: "We're busy right now. Please try again later.",
    BOT_PAGE_MESSAGE_TOO_LONG: "Please keep your message under {max} characters.",
    BOT_PAGE_INTAKE_REQUIRED: "Please answer the questions first.",
    BOT_PAGE_INTAKE_INVALID: "Please check your answer.",
    BOT_PAGE_HOST_NOT_ALLOWED: "This chat isn't available on this website.",
    NETWORK: "You seem to be offline. Check your connection and try again.",
    INTERNAL: "Something went wrong. Please try again.",
    tryAgain: "Try again",
    startAgain: "Start again",
  },
};

/**
 * FX20 T20-12: what the bot's own team sees under "This chat link isn't available" (never a
 * visitor). English only: it is for staff signed in to the dashboard.
 */
export const STAFF_OFF_REASON: Readonly<Record<string, string>> = {
  // COPY: draft, TEXTS-FX20 J (T20-12)
  platform_off: "This bot's platform isn't switched on yet",
};

/** Same keys, any words: what `hi.ts` must provide. */
type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type BotPageCopy = Shape<typeof en>;
