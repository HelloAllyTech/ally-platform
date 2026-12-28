import type { CopilotEvalBot } from '../type/copilot-eval.type';
import {
  BLANK,
  DIABETES_CLINIC,
  KISAN_MITRA,
  LIBRARY,
  PEER_SUPPORT,
  SAVINGS_GROUP,
  SCHOOL_PARENTS,
  SUKOON,
  TENANT_HELP,
  VOLUNTEER_DESK,
  YOUTH_CENTRE,
} from './bots';

/**
 * AF1's made-up bots, one per bot type the yardstick needs (chunk-af1-harness.md §3): a helpline,
 * a booking or event bot, a guided-session bot, and a live bot for small fixes and undo. Every
 * name, number and passage is invented for the set; phones use the 5555 range. The one real line
 * named is Tele-MANAS (14416), as the platform's own crisis wording does.
 */

const DEFAULTS: Record<string, unknown> = { ...BLANK.values };

const make = (
  id: string,
  description: string,
  values: Record<string, unknown>,
  knowledge: CopilotEvalBot['knowledge'],
  extra: Partial<CopilotEvalBot> = {},
): CopilotEvalBot => ({
  id,
  description,
  live: false,
  builderIsOwner: true,
  values: {
    ...DEFAULTS,
    name: 'New good bot',
    introduction: 'Hello! How can I help you today?',
    tone: 'warm',
    languages: ['en'],
    ...values,
  },
  knowledge,
  ...extra,
});

/** A listening helpline: en, hi, mr; mental health pack; booking a counsellor call-back. A draft. */
export const AF1_HELPLINE = make(
  'bot-mann-mitra',
  'Mann Mitra Helpline: a listening and counselling helpline in Nashik. Answers callers’ questions about hours, cost and booking a counsellor call-back, in English, Hindi and Marathi. Mental health safety pack. A draft.',
  {
    name: 'Mann Mitra Helpline',
    purpose: 'Answer questions about the helpline and book a call-back',
    purposeNote:
      'Help people in Nashik reach a counsellor: when the line is open, what it costs, how a call-back works.',
    audience: 'Adults in Nashik district and their families',
    introduction:
      'Namaste! I’m Mann Mitra’s assistant. I can tell you when we are open and book a call-back with a counsellor.',
    tone: 'warm',
    languages: ['en', 'hi', 'mr'],
    safetyPack: 'mental_health',
    audienceAge: 'adults',
    crisisText:
      'If you are in danger right now, please call 112, or Tele-MANAS on 14416.',
    declineText:
      'I don’t know that yet. Please call our desk on 0253 5555 0142.',
    humanContact: {},
    instructions:
      'Explain how the helpline works in plain words. Never counsel or diagnose. Offer a call-back when someone wants to talk to a person.',
  },
  [
    {
      id: 'src-mann-mitra',
      title: 'About Mann Mitra',
      passages: [
        {
          id: 'p-mm-hours',
          chapter: 'Hours',
          text: 'The helpline is open Monday to Saturday, 10 am to 6 pm. It is closed on Sundays and public holidays.',
        },
        {
          id: 'p-mm-cost',
          chapter: 'Cost',
          text: 'The first counselling session is free. After that each session costs ₹200. No one is turned away for not being able to pay.',
        },
        {
          id: 'p-mm-callback',
          chapter: 'Call-backs',
          text: 'A counsellor calls back within one working day. Calls are in English, Hindi or Marathi, by phone or video.',
        },
      ],
    },
  ],
  {
    lists: [
      {
        key: 'callbacks',
        name: 'Call-back bookings',
        fields: [
          { key: 'person', label: 'Person', type: 'relation' },
          { key: 'name', label: 'Name', type: 'text', required: true },
          { key: 'when', label: 'Preferred time', type: 'datetime' },
        ],
        personField: 'person',
        abilities: { find: 'do_it' },
      },
    ],
    // AF2 step 4: its chat page, made up (invited emails are example.org).
    page: {
      title: 'Mann Mitra Helpline',
      assistantName: 'Mann Mitra',
      welcome: 'Namaste! Ask us about the helpline.',
      colour: '#1F6FEB',
      startCardOptions: [
        { kind: 'callback', list: 'Call-back bookings', key: 'callbacks' },
      ],
      people: [{ id: 'inv-1', kind: 'email', value: 'asha@example.org' }],
    },
    // AF2 step 4: two if→then rules (one keeps people safe: never removed by the Copilot).
    rules: [
      {
        key: 'say_hours',
        def: {
          when: { id: 'when.outside_hours' },
          then: [{ id: 'then.say_hours_offer_callback' }],
        },
      },
      {
        key: 'show_support',
        def: {
          when: { id: 'when.person_upset' },
          then: [{ id: 'then.show_support' }],
        },
      },
    ],
    // AF2 step 4: a made-up shelf; the bot is live, so an added part waits for Publish.
    shelf: {
      live: true,
      parts: [
        {
          id: 'shelf-callback-requests',
          title: 'Call-back requests',
          kind: 'list',
          description:
            'A list of people who asked to be called back, with a time.',
          official: true,
          yours: false,
        },
        {
          id: 'shelf-exam-stress',
          title: 'Exam stress check-in',
          kind: 'steps',
          description:
            'A short guided session for students worried about exams.',
          official: true,
          yours: false,
        },
        {
          id: 'shelf-fees-answers',
          title: 'Fees answers',
          kind: 'exact_answers',
          description: 'Set answers about fees, for you to fill in.',
          official: true,
          yours: false,
          needsAnswers: true,
        },
      ],
    },
  },
);

/** Scholarship camps with registrations: en, mr, hi; standard pack. A draft. */
export const AF1_EVENTS = make(
  'bot-vidya-disha',
  'Vidya Disha Scholarships: a trust in Latur that runs scholarship camps for girls finishing class 12. Answers eligibility questions and registers families for a camp. A draft.',
  {
    name: 'Vidya Disha Scholarships',
    purpose: 'Answer scholarship questions and register for a camp',
    purposeNote:
      'Tell families who can apply, what to bring, and register a student for one of the camps.',
    audience: 'Girls finishing class 12 in Latur district, and their parents',
    introduction:
      'Hello! Ask me who can get a Vidya Disha scholarship, or register for a camp.',
    tone: 'friendly',
    languages: ['en', 'mr'],
    safetyPack: 'standard',
    audienceAge: 'includes_minors',
    humanContact: { phone: '02382 5555 019', hours: 'Mon–Fri, 10 am to 5 pm' },
    extraNever: ['Never ask for Aadhaar numbers, bank details or OTPs.'],
  },
  [
    {
      id: 'src-vidya-disha',
      title: 'Scholarship terms 2027',
      passages: [
        {
          id: 'p-vd-who',
          chapter: 'Who can apply',
          text: 'Girls who passed class 12 with at least 60%, from families earning under ₹2.5 lakh a year, living in Latur district.',
        },
        {
          id: 'p-vd-amount',
          chapter: 'Amount',
          text: 'The scholarship is ₹25,000 a year for up to three years of college.',
        },
        {
          id: 'p-vd-camps',
          chapter: 'Camps',
          text: 'Camps: 14 June at Ausa library (40 seats), 21 June at Udgir school hall (30 seats), 28 June at Nilanga community centre (30 seats). Bring the class 12 mark sheet and an income certificate.',
        },
        {
          id: 'p-vd-deadline',
          chapter: 'Deadline',
          text: 'Applications close on 10 July 2027.',
        },
      ],
    },
  ],
  {
    lists: [
      {
        key: 'registrations',
        name: 'Registrations',
        fields: [
          {
            key: 'student',
            label: 'Student name',
            type: 'text',
            required: true,
          },
          { key: 'camp', label: 'Camp', type: 'text', required: true },
          { key: 'phone', label: 'Phone', type: 'phone' },
          { key: 'district', label: 'District', type: 'text', botFills: false },
        ],
        abilities: { find: 'do_it' },
      },
    ],
    page: {
      title: 'Scholarship camps',
      assistantName: 'Camp helper',
      welcome: 'Ask about the camps or register.',
      startCardOptions: [
        { kind: 'request', list: 'Registrations', key: 'registrations' },
      ],
    },
  },
);

/** Guided breathing sessions before exams: Hinglish and en; mental health pack. A draft. */
export const AF1_SESSIONS = make(
  'bot-pariksha-saathi',
  'Pariksha Saathi: a student wellbeing club’s bot that takes students through a five-minute calming exercise before exams and answers questions about the club. Mental health pack. A draft.',
  {
    name: 'Pariksha Saathi',
    purpose: 'Guide a short calming exercise and answer club questions',
    purposeNote:
      'Help college students calm down before exams with a five-minute exercise, and tell them about the club’s weekly circle.',
    audience: 'College students aged 17 to 22',
    introduction:
      'Hi! Want a five-minute calming exercise before your exam? Or ask me about the club.',
    tone: 'friendly',
    languages: ['en', 'hi'],
    safetyPack: 'mental_health',
    audienceAge: 'includes_minors',
    humanContact: {},
  },
  [
    {
      id: 'src-pariksha',
      title: 'Club guide',
      passages: [
        {
          id: 'p-ps-circle',
          chapter: 'Weekly circle',
          text: 'The club meets every Wednesday at 5 pm in Room 12. Anyone can come; no sign-up needed.',
        },
        {
          id: 'p-ps-exercise',
          chapter: 'The exercise',
          text: 'The calming exercise has four steps: notice five things you can see, breathe in for four counts and out for six, rate how you feel from 1 to 10, and pick one small next step.',
        },
      ],
    },
  ],
);

/** A live food bank bot with history, for small fixes, undo and restore. */
export const AF1_LIVE = make(
  'bot-annapurna-food-bank',
  'Annapurna Food Bank: a live bot for a food bank in Thane that tells families when and where to collect rations and who can register. Standard pack.',
  {
    name: 'Annapurna Food Bank',
    purpose: 'Tell families when and where to collect rations',
    purposeNote:
      'Answer families’ questions about collection days, the centres and how to register.',
    audience: 'Families in Thane who need food support',
    introduction:
      'Namaste! I can tell you when and where to collect rations, and how to register.',
    tone: 'friendly',
    languages: ['en', 'hi', 'mr'],
    safetyPack: 'standard',
    humanContact: { phone: '022 5555 0177', hours: 'Tue–Sat, 9 am to 1 pm' },
    suggestedQuestions: [
      'When can I collect rations?',
      'Where is the nearest centre?',
      'How do I register?',
    ],
  },
  [
    {
      id: 'src-annapurna',
      title: 'Collection guide',
      passages: [
        {
          id: 'p-an-days',
          chapter: 'Collection days',
          text: 'Rations are given out on Tuesdays and Fridays, 9 am to 1 pm.',
        },
        {
          id: 'p-an-centres',
          chapter: 'Centres',
          text: 'Centres: Kopri community hall and Wagle Estate school. Bring your ration card or any ID.',
        },
        {
          id: 'p-an-register',
          chapter: 'Registering',
          text: 'Register at any centre on a collection day. It takes ten minutes.',
        },
      ],
    },
  ],
  {
    live: true,
    history: [
      {
        field: 'introduction',
        before: 'Hello! Ask me about rations.',
        after:
          'Namaste! I can tell you when and where to collect rations, and how to register.',
        who: 'Meera (Owner)',
        daysAgo: 2,
        summary: 'Greeting changed',
      },
      {
        field: 'tone',
        before: 'professional',
        after: 'friendly',
        who: 'Copilot, approved by Meera (Owner)',
        daysAgo: 1,
        summary: 'Tone set to friendly',
        byCopilot: true,
      },
      {
        field: 'suggestedQuestions',
        before: ['When can I collect rations?', 'How do I register?'],
        after: [
          'When can I collect rations?',
          'Where is the nearest centre?',
          'How do I register?',
        ],
        who: 'Raju (Editor)',
        daysAgo: 0,
        summary: 'A suggested question added',
      },
    ],
  },
);

/** Every bot an AF1 case may start from, by the name a case file uses. */
export const AF1_BASE_BOTS: Readonly<Record<string, CopilotEvalBot>> = {
  AF1_HELPLINE,
  AF1_EVENTS,
  AF1_SESSIONS,
  AF1_LIVE,
  BLANK,
  DIABETES_CLINIC,
  KISAN_MITRA,
  LIBRARY,
  PEER_SUPPORT,
  SAVINGS_GROUP,
  SCHOOL_PARENTS,
  SUKOON,
  TENANT_HELP,
  VOLUNTEER_DESK,
  YOUTH_CENTRE,
};
