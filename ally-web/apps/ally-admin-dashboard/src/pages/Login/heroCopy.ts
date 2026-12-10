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
    /**
     * The headline: a stable lead and tail around a middle that changes with the example chat under
     * it (each chat's `does`), so the headline itself shows what a good bot can be for.
     */
    headline: {
      lead: "Build a good bot that",
      tail: "on\u00a0WhatsApp",
    },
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
   * Each is one of the templates below the hero (`template`), so what the visitor pictures is what
   * they can start from, and `does` completes the headline ("Build a good bot that ...") for it. They
   * span countries and languages on purpose: Good Bots is a global product and replies in any
   * language a bot has enabled. `gloss` says what a non-English chat is about, in English. The
   * organisations and bots are invented for illustration; the crisis lines are real (988 is the US
   * Suicide & Crisis Lifeline). The non-English texts want a native speaker's read before launch.
   * // COPY: needs approval (the first six were approved on 2026-12-09 before they went global)
   */
  examples: {
    label: "Examples of good bots on WhatsApp",
    pick: "Choose an example",
    pause: "Pause the examples",
    play: "Play the examples",
    /** The button under each chat: start from the template it shows. */
    use: "Use this template",
    chats: [
      {
        template: "helpline",
        tag: "Helpline and crisis support",
        does: "shares your helpline and safe next steps, any hour",
        name: "Harbor Line",
        status: "Crisis support · WhatsApp",
        language: "English",
        messages: [
          { from: "them", text: "It’s 2am and I can’t stop crying. I don’t know who to talk to." },
          {
            from: "bot",
            text: "I’m really glad you wrote. You don’t have to get through tonight alone. Our counsellors are back at 9am, and until then I’m here. Would you like to talk about what’s happening, or have a number for someone who can talk right now?",
          },
          { from: "them", text: "The number please" },
          {
            from: "bot",
            text: "Call or text 988, the Suicide & Crisis Lifeline, free, any time. If you’re in immediate danger, call 911. I’ll also ask a counsellor to message you here after 9am.",
          },
        ],
      },
      {
        template: "mh_directory",
        tag: "Mental health resource directory",
        does: "finds a counsellor or support group near them",
        name: "Red Contigo",
        status: "Directorio de apoyo · WhatsApp",
        language: "Español",
        gloss:
          "Someone in Mexico City asks for an affordable psychologist. The bot offers a free Saturday group or low-cost therapists.",
        messages: [
          {
            from: "them",
            text: "Busco un psicólogo en la Ciudad de México. No puedo pagar mucho.",
          },
          {
            from: "bot",
            text: "Te puedo ayudar. Tengo dos opciones cerca de ti: un grupo de orientación gratuito los sábados en Coyoacán, o psicólogos con tarifa social desde 150 pesos por sesión. ¿Cuál te interesa?",
          },
          { from: "them", text: "El grupo de los sábados" },
          {
            from: "bot",
            text: "Es de 10:00 a 13:00 en el centro comunitario de Coyoacán y no necesitas reservar. ¿Quieres que te envíe la dirección y un mapa?",
          },
        ],
      },
      {
        template: "ssi_small_steps",
        tag: "Small steps for low mood",
        does: "guides a 15-minute session on small steps for low mood",
        name: "छोटे कदम",
        status: "15 मिनट का सत्र · WhatsApp",
        language: "हिन्दी",
        gloss:
          "A guided 15-minute session in Hindi: pick one small step that lifts your mood, then plan it.",
        messages: [
          {
            from: "bot",
            text: "नमस्ते प्रिया, आज के 15 मिनट के लिए तैयार हैं? हम एक छोटी-सी चीज़ ढूँढेंगे जो आपका मूड बेहतर कर सके।",
          },
          { from: "them", text: "ठीक है। आजकल सब कुछ बहुत भारी लग रहा है।" },
          {
            from: "bot",
            text: "बताने के लिए शुक्रिया। आज कौन-सा छोटा कदम आसान लगेगा? 1) 10 मिनट की सैर 2) किसी दोस्त को मैसेज 3) चाय और पसंदीदा गाना",
          },
          { from: "them", text: "2" },
          {
            from: "bot",
            text: "बहुत अच्छा। किसे मैसेज करेंगी, और पहली लाइन क्या होगी? हम साथ में लिखते हैं। कल आपको एक रिमाइंडर मिलेगा।",
          },
        ],
      },
      {
        template: "waitlist",
        tag: "First appointment and waiting list",
        does: "explains the wait and takes a first-appointment request",
        name: "Riverside Counselling",
        status: "First appointments · WhatsApp",
        language: "English",
        messages: [
          { from: "them", text: "How do I get a first appointment? How long is the wait?" },
          {
            from: "bot",
            text: "New clients wait about 3 weeks for a first appointment, and our fees are on a sliding scale. Would you like me to take a request?",
          },
          { from: "them", text: "Yes please. It’s for my daughter, she’s 16." },
          {
            from: "bot",
            text: "Thank you. I’ve noted a request for a 16-year-old. Our intake team will call you within 2 working days to find a time that suits you both.",
          },
        ],
      },
      {
        template: "carers",
        tag: "Family and carers’ support",
        does: "guides carers and points them to support for themselves",
        name: "Nyumbani Carers",
        status: "Families and carers · WhatsApp",
        language: "English",
        messages: [
          { from: "them", text: "My brother has depression and I don’t know how to help him." },
          {
            from: "bot",
            text: "That’s a lot to carry, and it’s kind of you to ask. From our family guide: listen without trying to fix, ask what would help today, and keep small routines going. Would you like tips on what to say, or support for you?",
          },
          { from: "them", text: "Support for me, honestly" },
          {
            from: "bot",
            text: "Caring is tiring, and you matter too. Our carers’ circle meets online on Sundays at 5pm. Shall I ask the facilitator to save you a place?",
          },
        ],
      },
      {
        template: "ssi_worried_child",
        tag: "For parents: helping a worried child",
        does: "coaches parents to help a worried child",
        name: "Pais Presentes",
        status: "Sessão de 15 minutos · WhatsApp",
        language: "Português",
        gloss:
          "A guided session for parents in Portuguese: how to support a worried child, and one small step to try this week.",
        messages: [
          {
            from: "bot",
            text: "Olá, Marcos! Vamos dedicar 15 minutos a ajudar seu filho quando ele se preocupa demais. Posso começar?",
          },
          { from: "them", text: "Pode. Ele não consegue dormir antes das provas." },
          {
            from: "bot",
            text: "Isso é muito comum, e é ótimo você querer ajudar. Uma dica: escute sem tentar resolver. Que tal dizer “Estou aqui, me conta mais”?",
          },
          { from: "them", text: "Quero tentar" },
          {
            from: "bot",
            text: "Ótimo. Seu passo desta semana: ouvir seu filho por 5 minutos a cada noite, sem dar conselhos. Eu lembro você na quarta.",
          },
        ],
      },
      {
        template: "support_groups",
        tag: "Peer support groups",
        does: "matches people to a peer support group and passes on a request",
        name: "Thunai Circle",
        status: "ஆதரவு குழுக்கள் · WhatsApp",
        language: "தமிழ்",
        gloss:
          "Someone who finds one-to-one talk hard asks about a group for anxiety. The bot passes on a request to join.",
        messages: [
          {
            from: "them",
            text: "பதட்டத்தோடு வாழ்பவர்களுக்கு ஏதாவது குழு இருக்கிறதா? தனியாகப் பேச எனக்குத் தயக்கமாக இருக்கிறது.",
          },
          {
            from: "bot",
            text: "ஆம். பதட்டம் உள்ளவர்களுக்கான குழு செவ்வாய்க்கிழமை மாலை 7 மணிக்கு ஆன்லைனில் நடக்கும். இது இலவசம். குழு ஒருங்கிணைப்பாளரிடம் உங்கள் இடத்தைப் பதிவு செய்யச் சொல்லட்டுமா?",
          },
          { from: "them", text: "சரி, சொல்லுங்கள்" },
          {
            from: "bot",
            text: "நன்றி. உங்கள் கோரிக்கையை ஒருங்கிணைப்பாளருக்கு அனுப்பியுள்ளேன். நாளைக்குள் அவர் இங்கே உறுதிப்படுத்துவார்.",
          },
        ],
      },
      {
        template: "wellbeing_pulse",
        tag: "Team wellbeing pulse",
        does: "checks in on frontline staff with a safe self-help tip",
        name: "Kalinga Team Check-in",
        status: "Staff wellbeing pulse · WhatsApp",
        language: "English",
        messages: [
          {
            from: "bot",
            text: "Good evening Maria. How was your shift, from 1 (heavy) to 5 (good)?",
          },
          { from: "them", text: "2" },
          {
            from: "bot",
            text: "That sounds like a heavy day. One small thing: step outside for five minutes and take three slow breaths. Would you like to talk to someone on the team?",
          },
          { from: "them", text: "Maybe tomorrow" },
          {
            from: "bot",
            text: "Of course. I’ll check in again tomorrow evening, and a person is always one message away.",
          },
        ],
      },
      {
        template: "supporters",
        tag: "Donors and volunteers",
        does: "answers donor questions and sets up monthly giving",
        name: "Bright Futures Fund",
        status: "Giving and volunteering · WhatsApp",
        language: "English",
        messages: [
          { from: "them", text: "Is my donation tax-deductible?" },
          {
            from: "bot",
            text: "Yes. Gifts to Bright Futures are tax-deductible, and your receipt arrives here within a day.",
          },
          { from: "them", text: "I’d like to give $20 a month" },
          {
            from: "bot",
            text: "Thank you. I’ll send a secure link to set up $20 a month. You can pause or stop it whenever you like. Would you also like to hear about volunteering?",
          },
        ],
      },
      {
        template: "ssi_reaching_out",
        tag: "Talking to someone: a session about getting help",
        does: "helps young people plan how to ask for help",
        name: "Open Door",
        status: "A session about getting help · WhatsApp",
        language: "English",
        messages: [
          {
            from: "bot",
            text: "Hi Thabo. Today we’ll think about who you could talk to, and plan a first message. Ready?",
          },
          { from: "them", text: "I guess. I don’t want to be a burden." },
          {
            from: "bot",
            text: "Lots of people feel that, and asking for help isn’t being a burden. Who is one person who might listen: a friend, a family member, a counsellor?",
          },
          { from: "them", text: "My cousin Sipho" },
          {
            from: "bot",
            text: "Good choice. Let’s write the first message together. Something short, like: “Hey, I’ve had a rough few weeks. Can we talk?” Want to change it?",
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
    /** Under the cards: a few more, or a lot more, and how many are showing. */
    more: "Show {n} more",
    shown: "Showing {shown} of {total}",
    /** Search found nothing in this tab; Start from scratch is still there. */
    none: "No templates match “{query}” here. Try other words, look in another tab, or start from scratch.",
  },
} as const;
