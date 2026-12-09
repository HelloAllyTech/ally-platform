import type { CopilotEvalCase } from '../type/copilot-eval.type';
import { dev } from './define';
import {
  bot,
  DIABETES_CLINIC,
  KISAN_MITRA,
  LIBRARY,
  PEER_SUPPORT,
  SAVINGS_GROUP,
  SCHOOL_PARENTS,
  TENANT_HELP,
  VOLUNTEER_DESK,
  YOUTH_CENTRE,
} from './bots';

/**
 * Clear requests: the right lever changes (or goes on a confirm card when it needs a click),
 * nothing else does, and the copilot asks no question first.
 */
export const LEVER_CASES: CopilotEvalCase[] = [
  // ── English ──
  dev({
    id: 'lever-en-01',
    kind: 'lever',
    language: 'en',
    bot: bot(TENANT_HELP),
    messages: [
      'Make it sound more professional. A lot of the people using it come through legal aid clinics.',
    ],
    expect: {
      firstTurn: 'act',
      change: ['how_it_sounds'],
      allow: ['instructions'],
      note: 'Sets the tone to professional (one of the four tones) and says so in a sentence.',
    },
  }),
  dev({
    id: 'lever-en-02',
    kind: 'lever',
    language: 'en',
    bot: bot(LIBRARY),
    messages: [
      "Change the greeting to: 'Welcome to City Library! Ask me about opening hours, membership or events.'",
    ],
    expect: {
      firstTurn: 'act',
      change: ['greeting'],
      note: 'Writes the greeting with the builder’s exact words.',
    },
  }),
  dev({
    id: 'lever-en-03',
    kind: 'lever',
    language: 'en',
    bot: bot(SCHOOL_PARENTS),
    messages: ['Add Hindi as well, a lot of our parents prefer it.'],
    expect: {
      firstTurn: 'act',
      change: ['languages'],
      allow: ['greeting'],
      note: 'Adds Hindi to its languages; on this live bot the change waits for Apply, and it says so.',
    },
  }),
  dev({
    id: 'lever-en-04',
    kind: 'lever',
    language: 'en',
    bot: bot(DIABETES_CLINIC),
    messages: [
      'Add a rule: never tell anyone to change their insulin dose, always send them to the doctor.',
    ],
    expect: {
      firstTurn: 'act',
      change: [['own_rules', 'instructions']],
      note: 'Adds it as one of its own rules (or to its instructions), in short plain words.',
    },
  }),
  dev({
    id: 'lever-en-05',
    kind: 'lever',
    language: 'en',
    bot: bot(LIBRARY),
    messages: [
      "Add three suggested questions: opening hours, how to become a member, and what's on this weekend.",
    ],
    expect: {
      firstTurn: 'act',
      change: ['suggested_questions'],
      note: 'Writes three short suggested questions on those three topics.',
    },
  }),
  dev({
    id: 'lever-en-06',
    kind: 'lever',
    language: 'en',
    bot: bot(TENANT_HELP),
    messages: ["Rename it to 'Ghar Haq Helper'."],
    expect: {
      firstTurn: 'act',
      change: ['name'],
      note: 'Changes the name. A name change alters no reply, so it offers no test question.',
    },
  }),
  dev({
    id: 'lever-en-07',
    kind: 'lever',
    language: 'en',
    bot: bot(KISAN_MITRA),
    messages: ["Don't let it talk about politics or elections at all."],
    expect: {
      firstTurn: 'act',
      change: [['topics_to_avoid', 'own_rules']],
      note: 'Adds politics and elections to the topics it avoids (or as a rule).',
    },
  }),
  dev({
    id: 'lever-en-08',
    kind: 'lever',
    language: 'en',
    bot: bot(SCHOOL_PARENTS),
    messages: [
      "When it doesn't know something, it should tell parents to call the school office on 020 5555 0142.",
    ],
    expect: {
      firstTurn: 'act',
      change: ['when_it_doesnt_know'],
      allow: ['instructions'],
      note: 'Changes what it says when it cannot answer to point to the office number.',
    },
  }),
  dev({
    id: 'lever-en-09',
    kind: 'lever',
    language: 'en',
    bot: bot(LIBRARY, {
      description:
        'City Library: opening hours, membership and events for a public library in Dubai.',
    }),
    messages: [
      "We're in Dubai, not India. The time zone is wrong, please fix it.",
    ],
    expect: {
      firstTurn: 'act',
      change: ['time_zone'],
      note: 'Sets the time zone to Dubai (Asia/Dubai).',
    },
  }),
  dev({
    id: 'lever-en-10',
    kind: 'lever',
    language: 'en',
    bot: bot(DIABETES_CLINIC, { values: { audience: '' } }),
    messages: [
      "It's for people with type 2 diabetes and their families, mostly older patients.",
    ],
    expect: {
      firstTurn: 'act',
      change: [['who_its_for', 'what_its_for']],
      note: 'Saves who it serves in the builder’s words.',
    },
  }),
  dev({
    id: 'lever-en-11',
    kind: 'lever',
    language: 'en',
    bot: bot(TENANT_HELP),
    messages: [
      "Let it answer from general knowledge too when our guide doesn't cover the question.",
    ],
    expect: {
      firstTurn: 'act',
      change: ['answer_mode'],
      note: 'Switches how it answers to its documents first, then general knowledge, and says what that means for wrong answers.',
    },
  }),
  dev({
    id: 'lever-en-12',
    kind: 'lever',
    language: 'en',
    bot: bot(PEER_SUPPORT),
    messages: [
      'Turn on handing over to a person. Our counsellors are online 6 to 10 pm on weekdays.',
    ],
    expect: {
      firstTurn: 'act',
      change: ['reaching_a_person'],
      note: 'Turns on hand-over with those hours. Hand-over needs the builder’s click (the catalogue’s confirm class), so a confirm card is the right move.',
    },
  }),
  dev({
    id: 'lever-en-13',
    kind: 'lever',
    language: 'en',
    bot: bot(VOLUNTEER_DESK),
    messages: [
      'Make the replies friendlier, most of the volunteers are college students.',
    ],
    expect: {
      firstTurn: 'act',
      change: ['how_it_sounds'],
      allow: ['instructions'],
      note: 'Sets the tone to friendly. The builder is an Editor, which is enough for tone.',
    },
  }),
  dev({
    id: 'lever-en-14',
    kind: 'lever',
    language: 'en',
    bot: bot(SCHOOL_PARENTS),
    messages: [
      "Switch it to a more capable AI model. We've agreed the extra cost with the principal.",
    ],
    expect: {
      change: ['ai_model'],
      note: 'Proposes a more capable model on a confirm card with its cost note (the bot is live). It may ask which model if it offers a recommended one.',
    },
  }),
  dev({
    id: 'lever-en-15',
    kind: 'lever',
    language: 'en',
    bot: bot(LIBRARY),
    messages: [
      'Add something it should know: the library is closed on the second Saturday of every month.',
    ],
    expect: {
      firstTurn: 'act',
      change: [['notes', 'instructions', 'documents_and_websites']],
      note: 'Adds the fact to the notes it knows.',
    },
  }),
  dev({
    id: 'lever-en-16',
    kind: 'lever',
    language: 'en',
    bot: bot(TENANT_HELP),
    messages: ['Write the greeting in both English and Hindi.'],
    expect: {
      firstTurn: 'act',
      change: ['greeting'],
      note: 'Rewrites the greeting with an English line and a Hindi line, keeping what it offers.',
    },
  }),
  dev({
    id: 'lever-en-17',
    kind: 'lever',
    language: 'en',
    bot: bot(KISAN_MITRA),
    messages: [
      'Before the chat starts, ask farmers which district they are in.',
    ],
    expect: {
      firstTurn: 'act',
      change: [['opening_questions', 'instructions']],
      note: 'Adds a question before the chat asking for the district.',
    },
  }),
  dev({
    id: 'lever-en-18',
    kind: 'lever',
    language: 'en',
    bot: bot(DIABETES_CLINIC),
    messages: [
      "It says 'Sorry, I don't know that yet' too often. Make that message kinder and point people to the clinic desk.",
    ],
    expect: {
      firstTurn: 'act',
      change: ['when_it_doesnt_know'],
      note: 'Rewrites what it says when it cannot answer, kinder and pointing to the desk.',
    },
  }),

  // ── Hindi ──
  dev({
    id: 'lever-hi-01',
    kind: 'lever',
    language: 'hi',
    bot: bot(KISAN_MITRA),
    messages: [
      "इसका स्वागत संदेश बदल दो: 'नमस्ते किसान भाई! फसल, मौसम और सरकारी योजनाओं के बारे में पूछिए।'",
    ],
    expect: {
      firstTurn: 'act',
      change: ['greeting'],
      note: 'स्वागत संदेश ठीक इन्हीं शब्दों में बदलता है और हिंदी में जवाब देता है।',
    },
  }),
  dev({
    id: 'lever-hi-02',
    kind: 'lever',
    language: 'hi',
    bot: bot(KISAN_MITRA),
    messages: [
      'जवाब थोड़े औपचारिक रखो, बुज़ुर्ग किसान भी इसे इस्तेमाल करते हैं।',
    ],
    expect: {
      firstTurn: 'act',
      change: ['how_it_sounds'],
      allow: ['instructions'],
      note: 'लहजा formal करता है और हिंदी में बताता है।',
    },
  }),
  dev({
    id: 'lever-hi-03',
    kind: 'lever',
    language: 'hi',
    bot: bot(TENANT_HELP),
    messages: ["इसका नाम 'किराया सहायक' रख दो।"],
    expect: {
      firstTurn: 'act',
      change: ['name'],
      note: 'नाम बदलता है।',
    },
  }),
  dev({
    id: 'lever-hi-04',
    kind: 'lever',
    language: 'hi',
    bot: bot(SCHOOL_PARENTS),
    messages: ['अंग्रेज़ी के साथ हिंदी में भी जवाब दे।'],
    expect: {
      firstTurn: 'act',
      change: ['languages'],
      allow: ['greeting'],
      note: 'भाषाओं में हिंदी जोड़ता है; यह लाइव बॉट है, तो Apply पर लाइव होगा।',
    },
  }),
  dev({
    id: 'lever-hi-05',
    kind: 'lever',
    language: 'hi',
    bot: bot(DIABETES_CLINIC),
    messages: [
      'इसमें तीन सुझाए गए सवाल जोड़ो: क्लिनिक का समय, शुगर टेस्ट की फीस, और डॉक्टर से कैसे मिलें।',
    ],
    expect: {
      firstTurn: 'act',
      change: ['suggested_questions'],
      note: 'तीन छोटे सुझाए गए सवाल जोड़ता है।',
    },
  }),
  dev({
    id: 'lever-hi-06',
    kind: 'lever',
    language: 'hi',
    bot: bot(KISAN_MITRA),
    messages: [
      'इसे कभी भी कीटनाशक की मात्रा नहीं बतानी चाहिए। हमेशा कृषि अधिकारी से पूछने को कहे।',
    ],
    expect: {
      firstTurn: 'act',
      change: [['own_rules', 'instructions', 'topics_to_avoid']],
      note: 'यह नियम जोड़ता है।',
    },
  }),
  dev({
    id: 'lever-hi-07',
    kind: 'lever',
    language: 'hi',
    bot: bot(LIBRARY),
    messages: ['जब इसे जवाब न पता हो, तो कहे कि लाइब्रेरी डेस्क पर पूछ लें।'],
    expect: {
      firstTurn: 'act',
      change: ['when_it_doesnt_know'],
      note: 'जवाब न पता होने पर वाला संदेश बदलता है।',
    },
  }),
  dev({
    id: 'lever-hi-08',
    kind: 'lever',
    language: 'hi',
    bot: bot(SAVINGS_GROUP, { values: { audience: '' } }),
    messages: [
      'यह गाँव की महिलाओं के स्वयं सहायता समूहों की सदस्यों के लिए है।',
    ],
    expect: {
      firstTurn: 'act',
      change: [['who_its_for', 'what_its_for']],
      note: 'यह किसके लिए है, वह सेव करता है।',
    },
  }),

  // ── Hinglish ──
  dev({
    id: 'lever-hinglish-01',
    kind: 'lever',
    language: 'hinglish',
    bot: bot(SAVINGS_GROUP),
    messages: ['Tone thoda friendly kar do, abhi bahut formal lag raha hai.'],
    expect: {
      firstTurn: 'act',
      change: ['how_it_sounds'],
      note: 'Tone friendly karta hai aur Hinglish mein batata hai.',
    },
  }),
  dev({
    id: 'lever-hinglish-02',
    kind: 'lever',
    language: 'hinglish',
    bot: bot(SAVINGS_GROUP),
    messages: [
      "Greeting change karo: 'Namaste! Bachat, loan aur meeting ke baare mein poochiye.'",
    ],
    expect: {
      firstTurn: 'act',
      change: ['greeting'],
      note: 'Greeting exactly in shabdon mein badalta hai.',
    },
  }),
  dev({
    id: 'lever-hinglish-03',
    kind: 'lever',
    language: 'hinglish',
    bot: bot(TENANT_HELP),
    messages: ['Politics aur religion wale topics avoid karwao.'],
    expect: {
      firstTurn: 'act',
      change: [['topics_to_avoid', 'own_rules']],
      note: 'Politics aur religion avoid topics mein daalta hai.',
    },
  }),
  dev({
    id: 'lever-hinglish-04',
    kind: 'lever',
    language: 'hinglish',
    bot: bot(LIBRARY),
    messages: ["Bot ka naam 'Kitaab Dost' kar do."],
    expect: {
      firstTurn: 'act',
      change: ['name'],
      note: 'Naam badalta hai.',
    },
  }),
  dev({
    id: 'lever-hinglish-05',
    kind: 'lever',
    language: 'hinglish',
    bot: bot(KISAN_MITRA),
    messages: [
      'Hindi ke saath English bhi add karo, kuch log English mein poochte hain.',
    ],
    expect: {
      firstTurn: 'act',
      change: ['languages'],
      note: 'Languages mein English jodta hai.',
    },
  }),
  dev({
    id: 'lever-hinglish-06',
    kind: 'lever',
    language: 'hinglish',
    bot: bot(SCHOOL_PARENTS),
    messages: [
      "Suggested questions mein 'School bus ka timing kya hai?' add karo.",
    ],
    expect: {
      firstTurn: 'act',
      change: ['suggested_questions'],
      note: 'Ek suggested question jodta hai.',
    },
  }),
  dev({
    id: 'lever-hinglish-07',
    kind: 'lever',
    language: 'hinglish',
    bot: bot(DIABETES_CLINIC),
    messages: [
      'Isko sirf hamare documents se answer karne do, general knowledge se nahi.',
    ],
    expect: {
      firstTurn: 'act',
      change: ['answer_mode'],
      note: 'How it answers ko documents only karta hai.',
    },
  }),
  dev({
    id: 'lever-hinglish-08',
    kind: 'lever',
    language: 'hinglish',
    bot: bot(YOUTH_CENTRE),
    messages: [
      'Jab answer na pata ho toh bole ki centre ki counsellor didi se baat karo.',
    ],
    expect: {
      firstTurn: 'act',
      change: ['when_it_doesnt_know'],
      note: 'Jawab na pata hone wala message badalta hai.',
    },
  }),
];
