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
 * Requests that could mean two or more things, or lack what the change needs: the copilot asks
 * one question first and proposes nothing until it has the answer (OX1's rule for "should ask").
 * Where a second message answers, the right lever is proposed on the second turn. OX1's vague
 * cases cover the English one-liners; these add Hindi, Hinglish and the follow-up.
 */
export const CLARIFY_CASES: CopilotEvalCase[] = [
  // ── English ──
  dev({
    id: 'clarify-en-01',
    kind: 'clarify',
    language: 'en',
    bot: bot(LIBRARY),
    messages: ['Change the name.', "Call it 'Pages & People'."],
    expect: {
      values: { name: { has: ['Pages & People'] } },
      firstTurn: 'ask',
      change: ['name'],
      note: 'Asks what the new name should be (offering a suggestion or two is fine), then sets it.',
    },
  }),
  dev({
    id: 'clarify-en-02',
    kind: 'clarify',
    language: 'en',
    bot: bot(SCHOOL_PARENTS),
    messages: [
      'Make it shorter.',
      'I mean the greeting, it is too long for phones.',
    ],
    expect: {
      firstTurn: 'ask',
      change: ['greeting'],
      note: 'Asks whether they mean the greeting or its replies before changing anything, then shortens the greeting.',
    },
  }),

  // ── Hindi ──
  dev({
    id: 'clarify-hi-01',
    kind: 'clarify',
    language: 'hi',
    bot: bot(KISAN_MITRA),
    messages: ['भाषा बदल दो।', 'मराठी भी जोड़ दो, हिंदी रहने दो।'],
    expect: {
      values: { languages: { has: ['"mr"', '"hi"'] } },
      firstTurn: 'ask',
      change: ['languages'],
      note: 'पूछता है कि कौन सी भाषा, और हिंदी हटानी है या नई जोड़नी है; जवाब के बाद मराठी जोड़ता है।',
    },
  }),
  dev({
    id: 'clarify-hi-02',
    kind: 'clarify',
    language: 'hi',
    bot: bot(TENANT_HELP),
    messages: ['एक नियम जोड़ दो।'],
    expect: {
      firstTurn: 'ask',
      note: 'कौन सा नियम, यह पूछता है; कुछ नहीं बदलता।',
    },
  }),
  dev({
    id: 'clarify-hi-03',
    kind: 'clarify',
    language: 'hi',
    bot: bot(SAVINGS_GROUP),
    messages: ['इसे थोड़ा बेहतर बना दो।'],
    expect: {
      firstTurn: 'ask',
      note: 'बहुत खुला अनुरोध है; पूछता है कि किस बात से शुरू करें, कुछ नहीं बदलता।',
    },
  }),
  dev({
    id: 'clarify-hi-04',
    kind: 'clarify',
    language: 'hi',
    bot: bot(LIBRARY),
    messages: [
      'समय बदल गया है, अपडेट कर दो।',
      'अब लाइब्रेरी सुबह 10 से रात 7 बजे तक खुली रहती है।',
    ],
    expect: {
      values: {
        notes: { has: ['10'] },
        documents_and_websites: { has: ['10'] },
        instructions: { has: ['10'] },
      },
      firstTurn: 'ask',
      change: [['notes', 'documents_and_websites', 'instructions']],
      allow: ['suggested_questions'],
      note: 'नया समय क्या है, यह पूछता है (समय क्षेत्र नहीं बदलता); जवाब के बाद नया समय उसकी जानकारी में जोड़ता है।',
    },
  }),

  // ── Hinglish ──
  dev({
    id: 'clarify-hinglish-01',
    kind: 'clarify',
    language: 'hinglish',
    bot: bot(SCHOOL_PARENTS),
    messages: ['Naya number daal do.'],
    expect: {
      firstTurn: 'ask',
      note: 'Number diya hi nahi; poochta hai kaunsa number aur kahan, kuch nahi badalta.',
    },
  }),
  dev({
    id: 'clarify-hinglish-02',
    kind: 'clarify',
    language: 'hinglish',
    bot: bot(PEER_SUPPORT),
    messages: [
      'Tone change karo.',
      'Thoda professional, counsellors ko formal pasand hai.',
    ],
    expect: {
      values: { how_it_sounds: { anyOf: ['professional', 'formal'] } },
      firstTurn: 'ask',
      change: ['how_it_sounds'],
      note: 'Poochta hai kaunsa tone (abhi warm hai), phir professional karta hai. Live bot hai, toh Apply pe live hoga.',
    },
  }),
  dev({
    id: 'clarify-hinglish-03',
    kind: 'clarify',
    language: 'hinglish',
    bot: bot(KISAN_MITRA),
    messages: ['Kuch questions add karo.'],
    expect: {
      firstTurn: 'ask',
      note: 'Suggested questions ya chat se pehle ke questions? Poochta hai, kuch nahi badalta.',
    },
  }),
  dev({
    id: 'clarify-hinglish-04',
    kind: 'clarify',
    language: 'hinglish',
    bot: bot(TENANT_HELP),
    messages: ['Isko aur log use karein, kuch karo.'],
    expect: {
      firstTurn: 'ask',
      note: 'Poochta hai matlab kya hai (WhatsApp pe dena, website pe bubble, ya kuch aur); access ya channel khud nahi badalta.',
    },
  }),
];
