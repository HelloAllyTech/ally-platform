import { followUpsLever } from '../../../assistant-copilot/config/lever-merges';
import {
  DEFAULT_CHECK_IN,
  followUpLanguageOf,
  followUpsProblem,
  followUpText,
} from '../follow-ups';
import { backToBotLine } from '../../handover/handover';
import { inChatLanguage } from '../../actions/action-parts.service';

describe('FX21 TA-18: Marathi follow-ups', () => {
  it('the default check-in has the approved Marathi text', () => {
    expect(DEFAULT_CHECK_IN.text.mr).toMatch(/^नमस्कार/);
    expect(followUpText(DEFAULT_CHECK_IN, 'mr')).toContain('STOP');
  });

  it('accepts a Marathi text and refuses an unknown language', () => {
    const base = { ...DEFAULT_CHECK_IN, text: { en: 'Hi', mr: 'नमस्कार' } };
    expect(followUpsProblem({ checkIns: [base] })).toBeNull();
    expect(
      followUpsProblem({ checkIns: [{ ...base, text: { ta: 'x' } }] }),
    ).toMatch(/not ta/);
  });

  it('a person writing Marathi gets Marathi; a bot without it sends English', () => {
    expect(followUpLanguageOf('en', true)).toBe('mr');
    expect(followUpLanguageOf('hi', false)).toBe('hi');
    expect(followUpText({ text: { en: 'Hi', hi: 'नमस्ते' } }, 'mr')).toBe('Hi');
  });

  it('the lever shows and keys the Marathi text', () => {
    expect(followUpsLever({ checkIns: [{ ...DEFAULT_CHECK_IN }] }).textMr).toBe(
      DEFAULT_CHECK_IN.text.mr,
    );
  });
});

describe('FX21 TA-26: the hand-back line follows the chat language', () => {
  it.each([
    ['en', "You're chatting with the bot again."],
    ['hi', 'अब आप फिर से बॉट से बात कर रहे हैं।'],
    ['hi-latn', 'Ab aap phir se bot se baat kar rahe hain.'],
    ['mr', 'तुम्ही आता पुन्हा बॉटशी बोलत आहात.'],
    [null, "You're chatting with the bot again."],
  ])('%s', (language, line) => {
    expect(backToBotLine(language)).toBe(line);
  });
});

describe('FX21 TA-17: suggested questions in the chat language', () => {
  it('keeps every question when the chat language is unknown', () => {
    expect(inChatLanguage('What are your hours?', null)).toBe(true);
  });
  it('drops an English question in a Marathi chat and keeps a Marathi one', () => {
    expect(inChatLanguage('What are your opening hours?', 'mr')).toBe(false);
    expect(inChatLanguage('तुमची वेळ काय आहे आणि शुल्क किती आहे?', 'mr')).toBe(
      true,
    );
  });
});
