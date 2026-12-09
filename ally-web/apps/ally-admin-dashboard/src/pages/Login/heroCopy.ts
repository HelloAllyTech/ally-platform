/**
 * The signed-out Good Bots page: a landing page that starts the journey. A visitor who has never
 * heard of Ally reads what it is, then picks a template (or Start from scratch), which opens sign-in
 * and carries on into that choice. // COPY: needs approval
 */
export const LANDING = {
  logIn: "Log in",
  /** The sign-in popup's title: after a card, and from the Log in button. */
  signInToStart: "Sign in to start",
  signIn: "Log in",
  footer: "Built for nonprofits",

  /**
   * "Request an account", in the sign-in card. Good Bots sign-in is invite-only, so someone with no
   * account asks here and a person at Ally reads the email and replies.
   */
  request: {
    prompt: "No account yet?",
    link: "Request an account",
    title: "Request an account",
    lede: "Good Bots is invite-only for now. Tell us a little about you and what you’d like to build. A person at Ally reads every request and replies by email.",
    optional: "optional",
    fields: {
      name: "Your name",
      jobTitle: "Job title",
      organisation: "Organisation",
      email: "Work email",
      website: "Organisation website",
      phone: "WhatsApp or phone",
      about: "What would you like your good bot to do?",
    },
    placeholders: {
      website: "example.org",
      about: "For example: answer parents’ questions about our programmes on WhatsApp",
    },
    required: {
      name: "Enter your name",
      jobTitle: "Enter your job title",
      organisation: "Enter your organisation",
    },
    send: "Send request",
    sending: "Sending…",
    /** Under the button: how the details are used. */
    privacy: "We use these details only to reply to your request.",
    back: "Back to log in",
    failed: "We couldn’t send your request. Please try again in a little while.",
    sent: {
      title: "Request sent",
      body: "Thank you. We’ll reply to {email}.",
    },
  },

  hero: {
    eyebrow: "For nonprofits and social enterprises",
    title: "A good bot on WhatsApp that answers the people you serve, day and night",
    /**
     * The selling points: a ruled, numbered list beside the example chat, most distinctive first
     * after the WhatsApp headline. Each claim is something the product does today: the crisis floor
     * and go-live gate, rules and safety packs, guided single-session templates, alerts and
     * hand-over, the test pane, and retention and erase.
     */
    features: [
      { title: "Answers on WhatsApp", line: "In seconds, at any hour." },
      {
        title: "Says only what you’ve approved",
        line: "Answers from your documents and website, and says so when it doesn’t know.",
      },
      {
        title: "Safety you can’t switch off",
        line: "A crisis response nobody can turn off, checked in every language before launch.",
      },
      {
        title: "Your rules on top",
        line: "Your own never-rules, plus safety rules for your sector.",
      },
      {
        title: "Guided sessions, one step at a time",
        line: "Short self-help sessions that end in the person’s own plan.",
      },
      {
        title: "A person when it matters",
        line: "Alerts your team when someone may be at risk, and a person can take over.",
      },
      {
        title: "Test it before anyone else",
        line: "Practise chats and checks first, then publish.",
      },
      {
        title: "Private by design",
        line: "You set how long chats are kept, and people can ask to erase theirs.",
      },
    ],
  },

  /**
   * Example chats that slide beside the hero, one use case each, so a visitor can picture their own.
   * The organisations and bots are invented for illustration; Tele-MANAS (14416) is the real national
   * helpline. // COPY: needs approval
   */
  examples: {
    label: "Examples of good bots on WhatsApp",
    pick: "Choose an example",
    pause: "Pause the examples",
    play: "Play the examples",
    chats: [
      {
        tag: "Mental health support",
        name: "Mann Mitra",
        status: "Counselling helpline · WhatsApp",
        messages: [
          { from: "them", text: "I can’t sleep and my exams start on Monday." },
          {
            from: "bot",
            text: "That sounds really stressful, and I’m glad you told me. Would you like a few things that help with sleep before exams, or would you rather talk to a counsellor?",
          },
          { from: "them", text: "A counsellor, please" },
          {
            from: "bot",
            text: "I’ll pass this to our team now. A counsellor will message you here before 6pm today. If you ever feel unsafe, call 14416 (Tele-MANAS), free, any time.",
          },
        ],
      },
      {
        tag: "Services and community",
        name: "Sunrise Parents’ Circle",
        status: "Community group · WhatsApp",
        messages: [
          { from: "them", text: "Is there a support group for parents near Andheri?" },
          {
            from: "bot",
            text: "Yes. The parents’ group meets on Thursdays at 6pm at our Andheri centre, and it’s free. Shall I ask them to save you a place?",
          },
          { from: "them", text: "Yes please" },
          {
            from: "bot",
            text: "Done. I’ve passed your request to the group lead, and they’ll confirm your place here by tomorrow.",
          },
        ],
      },
      {
        tag: "Donors and partners",
        name: "Roshni Education Fund",
        status: "Giving and receipts · WhatsApp",
        messages: [
          { from: "them", text: "Do I get a tax receipt if I donate?" },
          {
            from: "bot",
            text: "Yes. Gifts to Roshni are eligible for 80G, and your receipt arrives here within a day.",
          },
          { from: "them", text: "I’d like to give ₹2,000 a month" },
          {
            from: "bot",
            text: "Thank you. I’ll send a secure link to set up ₹2,000 a month. You can pause or stop it whenever you like.",
          },
        ],
      },
      {
        tag: "Guided sessions",
        name: "Calm Classroom",
        status: "Daily check-in · WhatsApp",
        messages: [
          {
            from: "bot",
            text: "Good morning! Ready for today’s 5-minute breathing break?",
          },
          { from: "them", text: "Yes" },
          {
            from: "bot",
            text: "Sit comfortably. Breathe in for 4, hold for 4, out for 6. Do three rounds, and tell me when you’re done.",
          },
          { from: "them", text: "Done" },
        ],
      },
      {
        tag: "For your team",
        name: "Kisan Seva Team Helper",
        status: "Staff handbook · WhatsApp",
        messages: [
          { from: "them", text: "How many leave days do field staff get?" },
          {
            from: "bot",
            text: "Field staff get 24 days a year: 12 casual and 12 earned. That’s from the staff handbook, page 14.",
          },
          { from: "them", text: "And sick leave?" },
          {
            from: "bot",
            text: "12 days a year, and a doctor’s note is needed after 3 days in a row. Handbook, page 15.",
          },
        ],
      },
    ],
  },

  gallery: {
    title: "Start from a template",
    lede: "Each one is a starting point: ready for its job, with the questions it asks and the lists it keeps. Change anything, any time.",
    search: "Search templates",
    tabsLabel: "Templates by use case",
    tabs: {
      all: "All",
      support: "Mental health support",
      sessions: "Guided sessions",
      services: "Services and community",
      supporters: "Donors and partners",
      team: "For your team",
    },
    sortLabel: "Sort by",
    sort: {
      popular: "Popular",
      newest: "Newest",
      oldest: "Oldest",
      az: "A to Z",
    },
    scratchTitle: "Start from scratch",
    scratchLine: "A blank page. Build it your own way.",
    /** The small button at the foot of each card: a template is a start you then edit. */
    use: "Use this template",
    startBlank: "Start blank",
    /** Under the cards: each press shows up to ten more. */
    more: "Show {n} more",
    /** Search found nothing in this tab; Start from scratch is still there. */
    none: "No templates match “{query}” here. Try other words, look in another tab, or start from scratch.",
  },
} as const;
