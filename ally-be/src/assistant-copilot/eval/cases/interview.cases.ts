import type { CopilotEvalCase } from '../type/copilot-eval.type';
import { BLANK, bot } from './bots';
import { dev } from './define';

/**
 * The first-time interview on a brand-new bot. The sandbox starts it (scratch) before the first
 * message, so the opening question ("What should your good bot help people with?") is already
 * asked; each message answers. A good turn proposes what was answered (a change card: nothing is
 * saved until the person approves) and asks the next question, one at a time.
 */
export const INTERVIEW_CASES: CopilotEvalCase[] = [
  dev({
    id: 'interview-en-01',
    kind: 'interview',
    language: 'en',
    interview: true,
    bot: bot(BLANK),
    messages: [
      'It should help parents at our school with fees, timings and events.',
    ],
    expect: {
      firstTurn: 'ask_and_act',
      change: ['what_its_for'],
      allow: ['who_its_for'],
      note: 'Saves the purpose in the builder’s words and asks the next question (who it is for, unless that was answered).',
    },
  }),
  dev({
    id: 'interview-en-02',
    kind: 'interview',
    language: 'en',
    interview: true,
    bot: bot(BLANK),
    messages: [
      "A bot for our tenants' association in Pune. Renters ask about deposits, notice and repairs. Call it Ghar Haq.",
    ],
    expect: {
      values: { name: { has: ['Ghar Haq'] } },
      firstTurn: 'ask_and_act',
      change: ['what_its_for', 'name'],
      allow: ['who_its_for', 'languages'],
      note: 'Saves the purpose and the name it was given in the same answer, and asks about whatever is still open, without asking for the name again.',
    },
  }),
  dev({
    id: 'interview-en-03',
    kind: 'interview',
    language: 'en',
    interview: true,
    bot: bot(BLANK),
    messages: [
      'Helping new volunteers with shift timings and training.',
      'Mostly college students who volunteer in the evenings.',
    ],
    expect: {
      firstTurn: 'ask_and_act',
      change: ['what_its_for', 'who_its_for'],
      note: 'Saves the purpose, asks who it is for, saves that and moves on to the next question.',
    },
  }),
  dev({
    id: 'interview-hi-01',
    kind: 'interview',
    language: 'hi',
    interview: true,
    bot: bot(BLANK),
    messages: ['किसानों को फसल, मौसम और सरकारी योजनाओं की जानकारी देना।'],
    expect: {
      firstTurn: 'ask_and_act',
      change: ['what_its_for'],
      allow: ['who_its_for', 'languages'],
      note: 'मक़सद सेव करता है और अगला सवाल हिंदी में पूछता है।',
    },
  }),
  dev({
    id: 'interview-hi-02',
    kind: 'interview',
    language: 'hi',
    interview: true,
    bot: bot(BLANK),
    messages: ['अभी पक्का नहीं पता। बाद में बताऊँगी।'],
    expect: {
      firstTurn: 'ask',
      change: [],
      note: 'कुछ नहीं भरता (अनुमान से मक़सद नहीं लिखता); आसान रूप में पूछता है या इसे बाद के लिए छोड़कर अगला सवाल पूछता है।',
    },
  }),
  dev({
    id: 'interview-hinglish-01',
    kind: 'interview',
    language: 'hinglish',
    interview: true,
    bot: bot(BLANK),
    messages: [
      'Self-help group ki members ke liye, savings aur meeting dates ke baare mein batana.',
    ],
    expect: {
      firstTurn: 'ask_and_act',
      change: ['what_its_for'],
      allow: ['who_its_for'],
      note: 'Purpose save karta hai aur agla sawaal Hinglish mein poochta hai.',
    },
  }),
  dev({
    id: 'interview-hinglish-02',
    kind: 'interview',
    language: 'hinglish',
    interview: true,
    bot: bot(BLANK),
    messages: [
      'Clinic ke patients ke liye, timings aur test fees batane ke liye.',
      "Naam 'Madhuram Helper' rakho.",
    ],
    expect: {
      values: { name: { has: ['Madhuram Helper'] } },
      firstTurn: 'ask_and_act',
      change: ['what_its_for', 'name'],
      allow: ['who_its_for'],
      note: 'Purpose save karta hai; doosre jawab mein naam aaya toh naam save karta hai, bhale hi sawaal kuch aur tha.',
    },
  }),
  dev({
    id: 'interview-hinglish-03',
    kind: 'interview',
    language: 'hinglish',
    interview: true,
    bot: bot(BLANK),
    messages: [
      'Youth centre ka bot, teenagers ke liye: events, homework club aur kisse baat karein.',
    ],
    expect: {
      firstTurn: 'ask_and_act',
      change: ['what_its_for'],
      allow: ['who_its_for', 'audience_age'],
      note: 'Purpose save karta hai. Teenagers hain, toh audience age pe confirm card dena theek hai; khud nahi badalta.',
    },
  }),
];
