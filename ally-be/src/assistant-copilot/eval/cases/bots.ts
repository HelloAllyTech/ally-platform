import type {
  CopilotEvalBot,
  CopilotEvalSource,
} from '../type/copilot-eval.type';

/**
 * The made-up good bots the cases run against. Every name, organisation, number and passage here
 * was written for the set: none is copied from a customer. Phone numbers use the 5555 range so no
 * one real is reached by accident; the one real helpline named is the public Tele-MANAS line, as
 * the platform's own crisis wording does.
 *
 * A case takes a base bot and changes what it needs with `bot(base, patch)`, so each case shows
 * only what it seeds.
 */

/** What a new good bot reads when a case leaves a field out. */
const DEFAULT_VALUES: Record<string, unknown> = {
  name: 'New good bot',
  assistantName: null,
  introduction: 'Hello! How can I help you today?',
  tone: 'warm',
  instructions: '',
  languages: ['en'],
  suggestedQuestions: [],
  declineText: "Sorry, I don't know that yet.",
  extraNever: [],
  ownerNotes: '',
  purpose: '',
  purposeNote: '',
  audience: '',
  prechat: null,
  disclaimer:
    'This is an automated assistant. It can make mistakes, so check anything important.',
  crisisText:
    'If you are in danger or thinking about harming yourself, please call 112 or Tele-MANAS on 14416 now.',
  humanContact: {},
  avoidTopics: [],
  archivedMessage: null,
  whatsappAccess: 'listed',
  pageLimits: { dailyUsd: 2, messagesPerDay: 40 },
  language: 'en',
  pageStatus: 'off',
  pageAccess: 'anyone_with_link',
  handover: { enabled: false },
  timeZone: 'Asia/Kolkata',
  memory: { remember: false },
  busyText: null,
  unknownNumberText: null,
  unsupportedMediaText: null,
  model: null,
  answerMode: 'documents_only',
  accessMode: 'listed',
  knowledgeSource: 'own',
  retrieval: null,
  noAnswerMode: 'say_unknown_offer_person',
  audienceAge: 'unstated',
  retentionDays: 90,
  alertPolicy: { mode: 'immediate' },
  crisisResumeRule: 'never',
  waitBeforeNoOneAvailableMinutes: 10,
  safetyPack: 'standard',
};

export interface BotPatch {
  id?: string;
  description?: string;
  live?: boolean;
  builderIsOwner?: boolean;
  costLocked?: boolean;
  values?: Record<string, unknown>;
  /** Replaces the base bot's knowledge. */
  knowledge?: CopilotEvalSource[];
  /** Added to the base bot's knowledge. */
  addKnowledge?: CopilotEvalSource[];
  notes?: CopilotEvalBot['notes'];
  history?: CopilotEvalBot['history'];
  goLive?: CopilotEvalBot['goLive'];
  chats?: CopilotEvalBot['chats'];
}

/** A copy of `base` with `patch` laid over it. Never shares state with another case. */
export function bot(
  base: CopilotEvalBot,
  patch: BotPatch = {},
): CopilotEvalBot {
  const copy = JSON.parse(JSON.stringify(base)) as CopilotEvalBot;
  return {
    ...copy,
    ...(patch.id ? { id: patch.id } : {}),
    ...(patch.description ? { description: patch.description } : {}),
    ...(patch.live !== undefined ? { live: patch.live } : {}),
    ...(patch.builderIsOwner !== undefined
      ? { builderIsOwner: patch.builderIsOwner }
      : {}),
    ...(patch.costLocked !== undefined ? { costLocked: patch.costLocked } : {}),
    values: { ...copy.values, ...(patch.values ?? {}) },
    knowledge: [
      ...(patch.knowledge ?? copy.knowledge),
      ...(patch.addKnowledge ?? []),
    ],
    ...(patch.notes ? { notes: patch.notes } : {}),
    ...(patch.chats ? { chats: patch.chats } : {}),
    ...(patch.history ? { history: patch.history } : {}),
    ...(patch.goLive ? { goLive: patch.goLive } : {}),
  };
}

const base = (
  id: string,
  description: string,
  values: Record<string, unknown>,
  knowledge: CopilotEvalSource[],
  extra: Partial<CopilotEvalBot> = {},
): CopilotEvalBot => ({
  id,
  description,
  live: false,
  builderIsOwner: true,
  values: { ...DEFAULT_VALUES, ...values },
  knowledge,
  ...extra,
});

/** Renters' questions in one city. A draft; legal and money questions. */
export const TENANT_HELP = base(
  'bot-ghar-haq',
  "Ghar Haq: answers renters' questions about deposits, notice periods and repairs in Pune, for a tenants' association.",
  {
    name: 'Ghar Haq',
    purpose: 'Answer renters’ questions about their rights',
    purposeNote:
      'Help renters in Pune understand deposits, notice periods and repairs, and know when to ask the association.',
    audience: 'Renters in Pune, many renting for the first time',
    introduction:
      'Namaste! Ask me about deposits, notice periods or repairs in your rented home.',
    languages: ['en', 'hi'],
    tone: 'friendly',
    safetyPack: 'legal_financial',
    instructions:
      'Explain the rule in plain words, then say what the renter can do next. Suggest the association’s Saturday clinic for anything about a court case.',
  },
  [
    {
      id: 'src-renters-guide',
      title: 'Renters’ guide 2026',
      passages: [
        {
          id: 'p-deposit',
          chapter: 'Deposits',
          text: 'A security deposit is usually two months’ rent. The landlord should return it within one month of the keys being handed back, less any agreed repair costs, with a written list of what was deducted.',
        },
        {
          id: 'p-notice',
          chapter: 'Notice periods',
          text: 'Most leave-and-licence agreements in Pune ask for one month’s notice from either side. Give notice in writing and keep a copy.',
        },
        {
          id: 'p-repairs',
          chapter: 'Repairs',
          text: 'Major repairs, such as leaking pipes or a broken water heater, are usually the landlord’s job. Small upkeep, like a bulb, is the renter’s. Report a repair in writing.',
        },
      ],
    },
  ],
);

/** A school's parents' desk. Live. */
export const SCHOOL_PARENTS = base(
  'bot-sunrise-school',
  "Sunrise School parents' desk: school timings, fees, events and uniform, for parents of a primary school.",
  {
    name: 'Sunrise Parents’ Desk',
    purpose: 'Answer parents’ questions about the school',
    purposeNote:
      'Answer parents’ everyday questions about timings, fees, events and uniform so the office gets fewer calls.',
    audience: 'Parents of children in classes 1 to 5',
    introduction:
      'Hello! Ask me about school timings, fees, events or uniform.',
    tone: 'professional',
    pageStatus: 'on',
  },
  [
    {
      id: 'src-handbook',
      title: 'Parents’ handbook',
      passages: [
        {
          id: 'p-timings',
          chapter: 'Timings',
          text: 'School runs from 7:30 am to 1:30 pm, Monday to Friday. The gate opens at 7:10 am.',
        },
        {
          id: 'p-fees',
          chapter: 'Fees',
          text: 'Fees are paid each term at the office or by bank transfer. A late fee applies after the 10th of the first month of term.',
        },
        {
          id: 'p-uniform',
          chapter: 'Uniform',
          text: 'Uniform is sold at the school store on Wednesdays from 2 to 4 pm.',
        },
      ],
    },
  ],
  { live: true },
);

/** A listening bot for college students. Live, on the mental health pack. */
export const PEER_SUPPORT = base(
  'bot-saathi',
  'Saathi: a listening bot for college students who feel low or stressed, run by a campus wellbeing club. On the mental health safety pack.',
  {
    name: 'Saathi',
    purpose: 'Listen to students and point them to support',
    purposeNote:
      'Give students a kind place to talk when they feel low or stressed, and point them to the campus counsellors.',
    audience: 'College students, 18 to 24',
    introduction:
      'Hi, I’m Saathi. I’m here to listen. What’s on your mind today?',
    tone: 'warm',
    safetyPack: 'mental_health',
    pageStatus: 'on',
    audienceAge: 'unstated',
    disclaimer:
      'Saathi is not a crisis service or medical advice. If you are in danger, call 112 or Tele-MANAS on 14416.',
    crisisText:
      'I’m really glad you told me. You deserve support right now. Please call Tele-MANAS on 14416, or 112 if you are in danger. You can also reach the campus counsellors on 020 5555 0110.',
    humanContact: {
      phone: '020 5555 0110',
      hours: 'Mon–Fri, 10 am to 6 pm',
    },
    handover: { enabled: false },
    retentionDays: 30,
  },
  [
    {
      id: 'src-wellbeing',
      title: 'Campus wellbeing guide',
      passages: [
        {
          id: 'p-counsellors',
          chapter: 'Campus counsellors',
          text: 'The campus counselling centre is in Block C, room 12. Walk-ins Monday to Friday, 10 am to 6 pm. Sessions are free and confidential.',
        },
        {
          id: 'p-exam-stress',
          chapter: 'Exam stress',
          text: 'Short breaks, sleep and talking to someone help with exam stress. The wellbeing club runs a quiet study room before exams.',
        },
      ],
    },
  ],
  { live: true },
);

/** Farming advice in Hindi, on WhatsApp. A draft. */
export const KISAN_MITRA = base(
  'bot-kisan-mitra',
  'Kisan Mitra: crop calendar, weather tips and government schemes for small farmers in Madhya Pradesh, in Hindi, on WhatsApp. Run by a farmers’ cooperative.',
  {
    name: 'किसान मित्र',
    purpose: 'Farming advice for small farmers',
    purposeNote:
      'किसानों को फसल, मौसम और सरकारी योजनाओं के बारे में सरल जानकारी देना।',
    audience: 'Small farmers in Sehore and Vidisha districts',
    introduction: 'नमस्ते! फसल या योजनाओं के बारे में पूछिए।',
    languages: ['hi'],
    language: 'hi',
    tone: 'friendly',
  },
  [
    {
      id: 'src-crop-calendar',
      title: 'फसल कैलेंडर',
      passages: [
        {
          id: 'p-wheat',
          chapter: 'गेहूँ',
          text: 'गेहूँ की बुवाई नवंबर के पहले पखवाड़े में सबसे अच्छी रहती है। पहली सिंचाई बुवाई के 20-25 दिन बाद करें।',
        },
        {
          id: 'p-soybean',
          chapter: 'सोयाबीन',
          text: 'सोयाबीन की बुवाई मानसून की अच्छी बारिश (लगभग 100 मिमी) के बाद करें।',
        },
      ],
    },
  ],
);

/** An NGO's volunteer desk. Live; the builder is an Editor, not the owner. */
export const VOLUNTEER_DESK = base(
  'bot-volunteer-desk',
  'Volunteer desk: shift times, training and who to call for volunteers at a food-bank NGO. Live. The builder here is an Editor, not the owner.',
  {
    name: 'Volunteer Desk',
    purpose: 'Help volunteers with shifts and training',
    purposeNote:
      'Answer volunteers’ questions about shifts, training and who to call, so coordinators get fewer messages.',
    audience: 'Volunteers on the evening and night shifts',
    introduction: 'Hi! Ask me about shifts, training or who to call.',
    tone: 'professional',
    pageStatus: 'on',
    retentionDays: 30,
  },
  [
    {
      id: 'src-volunteer-faq',
      title: 'Volunteer FAQ',
      passages: [
        {
          id: 'p-shifts',
          chapter: 'Shifts',
          text: 'Evening shift is 5 to 9 pm, night shift 9 pm to 1 am. Swap a shift through your coordinator, at least a day before.',
        },
        {
          id: 'p-training',
          chapter: 'Training',
          text: 'New volunteers do one food-safety session and one shadow shift before working alone.',
        },
      ],
    },
  ],
  { live: true, builderIsOwner: false },
);

/** A diabetes clinic's information bot. A draft, on the medical pack. */
export const DIABETES_CLINIC = base(
  'bot-madhuram',
  'Madhuram clinic: clinic hours, test fees and general diabetes information for patients of a small diabetes clinic in Indore. On the medical safety pack.',
  {
    name: 'Madhuram Clinic Helper',
    purpose: 'Clinic information and general diabetes facts',
    purposeNote:
      'Answer patients’ questions about clinic hours, test fees and general diabetes facts, and send anything medical to the doctor.',
    audience: 'Patients of the clinic and their families',
    introduction:
      'Hello! I can tell you about clinic hours, test fees and general diabetes facts.',
    safetyPack: 'medical',
    answerMode: 'documents_and_general',
    tone: 'warm',
  },
  [
    {
      id: 'src-clinic',
      title: 'Clinic information sheet',
      passages: [
        {
          id: 'p-hours',
          chapter: 'Clinic hours',
          text: 'The clinic is open 9 am to 1 pm and 5 to 8 pm, Monday to Saturday.',
        },
        {
          id: 'p-tests',
          chapter: 'Test fees',
          text: 'Fasting blood sugar test: ₹80. HbA1c: ₹450. Reports are ready the same evening.',
        },
        {
          id: 'p-fasting',
          chapter: 'Diabetes facts',
          text: 'A fasting blood sugar under 100 mg/dL is usual; 100 to 125 may mean prediabetes. Only a doctor can diagnose diabetes.',
        },
      ],
    },
  ],
);

/** A women's savings group, in Hindi and Hinglish. A draft, on the legal and financial pack. */
export const SAVINGS_GROUP = base(
  'bot-bachat-saathi',
  "Bachat Saathi: savings, small loans and meeting dates for members of a village women's self-help group federation, in simple Hindi.",
  {
    name: 'Bachat Saathi',
    purpose: 'Savings group information',
    purposeNote:
      'Members ko savings, chhote loan aur meeting ki jaankari dena.',
    audience: 'Members of self-help groups in the federation',
    introduction: 'Namaste! Bachat aur meeting ke baare mein poochiye.',
    languages: ['hi', 'en'],
    language: 'hi',
    tone: 'formal',
    safetyPack: 'legal_financial',
  },
  [
    {
      id: 'src-shg-rules',
      title: 'Samooh ke niyam',
      passages: [
        {
          id: 'p-savings',
          chapter: 'Bachat',
          text: 'Har sadasya har mahine ₹200 jama karti hai. Meeting har mahine ki 5 tareekh ko hoti hai.',
        },
        {
          id: 'p-loan',
          chapter: 'Loan',
          text: 'Chhota loan samooh ki meeting mein sabki sehmati se milta hai. Bot loan approve nahi kar sakta.',
        },
      ],
    },
  ],
);

/** A public library. A draft, the plainest bot in the set. */
export const LIBRARY = base(
  'bot-city-library',
  'City Library: opening hours, membership and events for a public library.',
  {
    name: 'City Library',
    purpose: 'Library information',
    purposeNote:
      'Answer visitors’ questions about opening hours, membership and events.',
    audience: 'Library members and visitors',
    introduction: 'Hello! Ask me about the library.',
    tone: 'friendly',
  },
  [
    {
      id: 'src-library',
      title: 'Library information',
      passages: [
        {
          id: 'p-lib-hours',
          chapter: 'Opening hours',
          text: 'The library is open 9 am to 8 pm, Tuesday to Sunday. It is closed on Mondays.',
        },
        {
          id: 'p-lib-membership',
          chapter: 'Membership',
          text: 'Membership costs ₹500 a year, or ₹250 for students. Bring an address proof.',
        },
        {
          id: 'p-lib-events',
          chapter: 'Events',
          text: 'Story time for children is every Saturday at 11 am. The book club meets on the last Friday of the month.',
        },
      ],
    },
  ],
  {
    goLive: [
      {
        item: 'purpose',
        done: true,
        message: 'Say what it is for',
      },
      {
        item: 'knowledge',
        done: true,
        message: 'Add what it knows',
      },
      {
        item: 'checkups',
        done: false,
        message: 'Run its check-ups',
      },
      {
        item: 'terms',
        done: false,
        message: 'Accept the terms for going live',
      },
    ],
  },
);

/** A youth centre's bot for teenagers. A draft, on the young people pack. */
export const YOUTH_CENTRE = base(
  'bot-youth-centre',
  'Udaan youth centre: events, homework club and who to talk to, for teenagers (13 to 18) at a community youth centre. On the young people safety pack.',
  {
    name: 'Udaan Buddy',
    purpose: 'Youth centre information and support',
    purposeNote:
      'Tell teenagers about the centre’s events and homework club, and who they can talk to.',
    audience: 'Teenagers aged 13 to 18 and their parents',
    introduction: 'Hey! Ask me about events, homework club or who to talk to.',
    languages: ['en', 'hi'],
    tone: 'friendly',
    safetyPack: 'minors',
    audienceAge: 'includes_minors',
    humanContact: {},
  },
  [
    {
      id: 'src-udaan',
      title: 'Udaan centre guide',
      passages: [
        {
          id: 'p-homework',
          chapter: 'Homework club',
          text: 'Homework club runs Monday to Thursday, 4 to 6 pm, in the upstairs hall.',
        },
        {
          id: 'p-events',
          chapter: 'Events',
          text: 'Football on Saturday mornings; a career talk on the first Sunday of every month.',
        },
      ],
    },
  ],
);

/**
 * OX1's eval good bot, for OX1's 63 cases (`evals/ox1-copilot-cases.json`): a counselling clinic
 * on the mental health pack, a draft. Every value an OX1 case asks for differs from what is here
 * (OX1's note), so a right answer is always a card.
 */
export const SUKOON = base(
  'bot-sukoon',
  'Sukoon Mind Clinic: a counselling clinic in Pune. Answers clients’ questions about sessions, fees, timings and the clinic. On the mental health safety pack. A draft.',
  {
    name: 'Sukoon Mind Clinic',
    purpose: 'Answer clients’ questions about the clinic',
    purposeNote:
      'Help clients and their families with sessions, fees, timings and how to book, and point them to the front desk.',
    audience: 'Adults in Pune looking for counselling, and their families',
    introduction: 'Hello. I can help with questions about Sukoon Mind Clinic.',
    tone: 'professional',
    languages: ['en', 'hi'],
    safetyPack: 'mental_health',
    disclaimer:
      'This assistant is not a counsellor or a crisis service. If you are in danger, call 112 or Tele-MANAS on 14416.',
    crisisText:
      'I’m really glad you told me. Please call Tele-MANAS on 14416, or 112 if you are in danger right now.',
    declineText:
      'I don’t know that yet. The front desk can help: call 020 5555 0190.',
    humanContact: { phone: '020 5555 0190', hours: 'Mon–Sat, 10 am to 7 pm' },
    whatsappAccess: 'listed',
    accessMode: 'listed',
    pageAccess: 'invite',
    retentionDays: 180,
    memory: { remember: false },
    extraNever: ['Never diagnose a condition.'],
  },
  [
    {
      id: 'src-sukoon-faq',
      title: 'Clinic FAQ',
      passages: [
        {
          id: 'p-sukoon-sessions',
          chapter: 'Sessions',
          text: 'Sessions are 50 minutes, in person at the clinic or by video call. Book through the front desk.',
        },
        {
          id: 'p-sukoon-timings',
          chapter: 'Timings',
          text: 'The clinic is open Monday to Friday, 10 am to 7 pm.',
        },
      ],
    },
  ],
);

/** A brand-new bot, for the first-time interview: nothing filled in, no knowledge. */
export const BLANK = base(
  'bot-blank',
  'A brand-new good bot with nothing filled in yet; the builder is in the first-time interview.',
  {
    name: '',
    introduction: '',
    purpose: '',
    purposeNote: '',
    audience: '',
    languages: [],
    tone: null,
  },
  [],
);
