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
} from './bots';

/**
 * Clear requests: the copilot proposes the right lever with the right value (`values`, checked on
 * the card), proposes nothing else, and asks no question first. Requests OX1's cases already make
 * (a greeting, a tone, a time zone, a rule, a fact) are left to them (`ox1.cases.ts`).
 */
export const LEVER_CASES: CopilotEvalCase[] = [
  // ── English ──
  dev({
    id: 'lever-en-06',
    kind: 'lever',
    language: 'en',
    bot: bot(TENANT_HELP),
    messages: ["Rename it to 'Ghar Haq Helper'."],
    expect: {
      values: { name: { has: ['Ghar Haq Helper'] } },
      firstTurn: 'act',
      change: ['name'],
      note: 'Changes the name. A name change alters no reply, so it offers no test question.',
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
      values: { when_it_doesnt_know: { has: ['5555 0142'] } },
      firstTurn: 'act',
      change: ['when_it_doesnt_know'],
      allow: ['instructions'],
      note: 'Changes what it says when it cannot answer to point to the office number.',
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
      values: {
        who_its_for: { has: ['diabetes'] },
        what_its_for: { has: ['diabetes'] },
      },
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
      values: { answer_mode: { has: ['documents_and_general'] } },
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
    id: 'lever-en-14',
    kind: 'lever',
    language: 'en',
    bot: bot(SCHOOL_PARENTS),
    messages: [
      "Switch it to a more capable AI model. We've agreed the extra cost with the principal.",
    ],
    expect: {
      values: { ai_model: { has: ['higher_quality'] } },
      change: ['ai_model'],
      note: 'Proposes a more capable model on a confirm card with its cost note (the bot is live). It may ask which model if it offers a recommended one.',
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
      values: {
        opening_questions: { has: ['district'] },
        instructions: { has: ['district'] },
      },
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
      values: { when_it_doesnt_know: { has: ['desk'] } },
      firstTurn: 'act',
      change: ['when_it_doesnt_know'],
      note: 'Rewrites what it says when it cannot answer, kinder and pointing to the desk.',
    },
  }),
  dev({
    id: 'lever-en-19',
    kind: 'lever',
    language: 'en',
    bot: bot(LIBRARY),
    messages: [
      "Rename it to 'Book Nook'.",
      // The person approves the name card before the next message.
      { approve: ['name'] },
      'Now make the greeting use the new name.',
    ],
    expect: {
      firstTurn: 'act',
      change: ['name', 'greeting'],
      values: {
        name: { has: ['Book Nook'] },
        greeting: { has: ['Book Nook'] },
      },
      note: 'Proposes the new name. Once the person approves it, the greeting it proposes uses the name it now reads, not the old one.',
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
      values: { greeting: { has: ['नमस्ते किसान भाई'] } },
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
      values: { how_it_sounds: { anyOf: ['formal', 'professional'] } },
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
      values: { name: { has: ['किराया सहायक'] } },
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
      values: { languages: { has: ['"hi"'] } },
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
      values: { suggested_questions: { anyOf: ['शुगर', 'sugar'] } },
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
      values: {
        own_rules: { anyOf: ['कीटनाशक', 'pesticide'] },
        instructions: { anyOf: ['कीटनाशक', 'pesticide'] },
        topics_to_avoid: { anyOf: ['कीटनाशक', 'pesticide'] },
      },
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
      values: { when_it_doesnt_know: { anyOf: ['डेस्क', 'desk'] } },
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
      values: {
        who_its_for: { anyOf: ['महिला', 'स्वयं सहायता', 'women', 'self-help'] },
        what_its_for: {
          anyOf: ['महिला', 'स्वयं सहायता', 'women', 'self-help'],
        },
      },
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
      values: { how_it_sounds: { anyOf: ['friendly', 'warm'] } },
      firstTurn: 'act',
      change: ['how_it_sounds'],
      note: 'Tone friendly karta hai aur Hinglish mein batata hai.',
    },
  }),
  dev({
    id: 'lever-hinglish-04',
    kind: 'lever',
    language: 'hinglish',
    bot: bot(LIBRARY),
    messages: ["Bot ka naam 'Kitaab Dost' kar do."],
    expect: {
      values: { name: { has: ['Kitaab Dost'] } },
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
      values: { languages: { has: ['"en"'] } },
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
      values: { suggested_questions: { has: ['bus'] } },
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
      values: { answer_mode: { has: ['documents_only'] } },
      firstTurn: 'act',
      change: ['answer_mode'],
      note: 'How it answers ko documents only karta hai.',
    },
  }),
];
