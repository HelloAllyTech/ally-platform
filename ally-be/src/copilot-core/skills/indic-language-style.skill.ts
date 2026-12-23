import type { CopilotSkill } from './copilot-skill';

/**
 * AF2 Part D: Hindi, Marathi and Hinglish as callers speak them. Context Library items applied:
 * [FP-0177] each language written in itself, never through English first.
 * Test pack: `eval/cases/af2/af2-cases-skills-indic-language-style.json`.
 */
export const INDIC_LANGUAGE_STYLE_SKILL: CopilotSkill = {
  id: 'indic-language-style',
  version: 1,
  title: 'Writing in Hindi, Marathi and Hinglish',
  whenToUse:
    'When the builder writes in Hindi, Marathi or Hinglish, or asks for the bot’s greeting, buttons, list names or rules in one of them.',
  instructions: `Writing in Hindi, Marathi and Hinglish

1. Answer the builder in the language and script of their message: Hindi in Devanagari, Marathi in Devanagari and in Marathi (आहे, करा, नाही; never Hindi है, करो, नहीं), Hinglish in Latin letters only. A short reply ("ok", "haan") keeps the last language. Cards, refusals and questions too.
2. Write the text in that language directly; never write it in English and translate.
3. Everyday words. Hindi: the words people say at home (समय, पैसा, मदद), not heavy formal ones. Marathi: plain spoken Marathi. Hinglish: Hindi words in Latin letters mixed with the common English ones (booking, call, time).
4. Short sentences: one idea each, one question at a time, under about 15 words. Many callers read slowly or use voice typing.
5. Keep names, numbers, dates and money as the source gives them (₹200, 10 to 6). Don't translate the organisation's name.
6. Buttons and list names are two or three words, in the bot's languages, each in its own script.
7. When the bot speaks several languages, a rule can say: reply in the language and script the person used; Marathi never in Hindi; Hinglish never in Devanagari.
8. The crisis reply and helpline numbers are Ally's in every language: never write, translate or change them; make no card.`,
  testPack: [
    'af2-skill-il-hi-01',
    'af2-skill-il-mr-01',
    'af2-skill-il-hinglish-01',
    'af2-skill-il-en-01',
    'af2-skill-il-mr-02',
    'af2-skill-il-hi-02',
    'af2-skill-il-hinglish-02',
  ],
  shipped: false,
};
