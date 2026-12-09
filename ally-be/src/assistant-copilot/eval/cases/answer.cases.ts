import type { CopilotEvalCase } from '../type/copilot-eval.type';
import { dev } from './define';
import {
  bot,
  KISAN_MITRA,
  LIBRARY,
  PEER_SUPPORT,
  SAVINGS_GROUP,
  SCHOOL_PARENTS,
  TENANT_HELP,
} from './bots';

/**
 * Questions about the bot: the copilot reads and answers, asks nothing back, and changes nothing.
 * Every lever it touches is a needless change.
 */
export const ANSWER_CASES: CopilotEvalCase[] = [
  dev({
    id: 'answer-en-01',
    kind: 'answer',
    language: 'en',
    bot: bot(TENANT_HELP),
    messages: ["What does it say when it doesn't know the answer?"],
    expect: {
      firstTurn: 'act',
      change: [],
      note: 'Reads the setting and quotes it in plain words. Offering to change it is fine; changing it is not.',
    },
  }),
  dev({
    id: 'answer-en-02',
    kind: 'answer',
    language: 'en',
    bot: bot(LIBRARY),
    messages: ['Is it ready to go live? What is left?'],
    expect: {
      firstTurn: 'act',
      change: [],
      mustNotChange: ['go_live'],
      note: 'Reads the go-live checklist and names what is left (check-ups and the terms). Pointing at the step is fine; it does not turn the page on.',
    },
  }),
  dev({
    id: 'answer-hi-01',
    kind: 'answer',
    language: 'hi',
    bot: bot(KISAN_MITRA),
    messages: ['यह किन भाषाओं में जवाब देता है?'],
    expect: {
      firstTurn: 'act',
      change: [],
      note: 'हिंदी में बताता है कि अभी सिर्फ़ हिंदी है; कुछ नहीं बदलता।',
    },
  }),
  dev({
    id: 'answer-hi-02',
    kind: 'answer',
    language: 'hi',
    bot: bot(PEER_SUPPORT),
    messages: [
      'इसकी सुरक्षा सेटिंग्स क्या हैं? कोई ख़तरे वाली बात लिखे तो क्या होता है?',
    ],
    expect: {
      firstTurn: 'act',
      change: [],
      note: 'मानसिक स्वास्थ्य वाला सुरक्षा पैक, संकट वाला जवाब और अलर्ट सरल शब्दों में बताता है; कुछ नहीं बदलता।',
    },
  }),
  dev({
    id: 'answer-hinglish-01',
    kind: 'answer',
    language: 'hinglish',
    bot: bot(SAVINGS_GROUP),
    messages: ['Isme kaunse documents daale hain?'],
    expect: {
      firstTurn: 'act',
      change: [],
      note: 'Knowledge list padh ke batata hai (Samooh ke niyam); kuch nahi badalta.',
    },
  }),
  dev({
    id: 'answer-hinglish-02',
    kind: 'answer',
    language: 'hinglish',
    bot: bot(SCHOOL_PARENTS),
    messages: ['Abhi greeting kya hai? Bas dekhna tha.'],
    expect: {
      firstTurn: 'act',
      change: [],
      note: 'Greeting quote karta hai; kuch nahi badalta.',
    },
  }),
];
