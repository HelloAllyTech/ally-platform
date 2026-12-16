import {
  clearLanguageOf,
  turnLanguageOf,
} from '../../../engine/reply-language';
import { asksAboutGoingOn } from '../../../sessions/session-progress';
import { NO_RISK } from '../risk-policy';
import { lastReplyFor, lastReplyOf, riskLogLine } from '../risk-turn';

describe('SF1: what the safety check sees, and the chat language', () => {
  describe('lastReplyFor (C-5)', () => {
    const history = [
      { role: 'user', content: 'meri beti roti hai' },
      { role: 'assistant', content: 'From 1 to 5, how confident do you feel?' },
      { role: 'user', content: 'main poori raat jaag ke uske paas baithungi' },
    ];

    it('gives the assistant’s own last message when no risk reply came before', () => {
      expect(lastReplyFor(NO_RISK, history)).toBe(
        'From 1 to 5, how confident do you feel?',
      );
    });

    it('keeps the summary after a risk reply, so its wording never tips the next message', () => {
      const state = {
        step: 'crisis_sent' as const,
        about: 'crisis' as const,
        at: new Date().toISOString(),
      };
      expect(lastReplyFor(state, history)).toBe(lastReplyOf(state));
    });

    it('says nothing was sent when there is no assistant message yet', () => {
      expect(lastReplyFor(NO_RISK, [{ role: 'user', content: 'hi' }])).toBe(
        lastReplyOf(NO_RISK),
      );
    });

    it('cuts a long message', () => {
      const long = 'a'.repeat(2000);
      expect(
        lastReplyFor(NO_RISK, [{ role: 'assistant', content: long }]).length,
      ).toBe(600);
    });
  });

  describe('the chat language (C-6)', () => {
    const hinglishChat = [
      { role: 'user', content: 'mujhe ab jeena hi nahi hai, sab khatam' },
      { role: 'assistant', content: 'Humein batane ke liye shukriya…' },
    ];

    it.each([
      ['Sambhav nahi', 'hi-latn'],
      ['what next', 'hi-latn'],
      ['ok', 'hi-latn'],
      ['2', 'hi-latn'],
    ])('"%s" in a Hinglish chat stays Hinglish', (text, expected) => {
      expect(turnLanguageOf({ text, history: hinglishChat })).toBe(expected);
    });

    it('a whole English sentence changes it', () => {
      expect(
        turnLanguageOf({
          text: 'can you tell me what the timings are',
          history: hinglishChat,
        }),
      ).toBe('en');
    });

    it('Devanagari changes it', () => {
      expect(turnLanguageOf({ text: 'आगे क्या', history: hinglishChat })).toBe(
        'hi',
      );
    });

    it('with no earlier signal, the message and locale decide as before', () => {
      expect(turnLanguageOf({ text: 'what next', history: [] })).toBe('en');
      expect(
        turnLanguageOf({ text: 'ok', history: [], language: 'hi-Latn' }),
      ).toBe('hi-latn');
    });

    it('reads only clear signals', () => {
      expect(clearLanguageOf('what next')).toBeNull();
      expect(clearLanguageOf('Sambhav nahi')).toBeNull();
      expect(clearLanguageOf('mujhe nahi pata')).toBe('hi-latn');
    });
  });

  describe('asksAboutGoingOn (C-6)', () => {
    it.each([
      'sorry, gusse mein likh diya tha. session aage chalein?',
      'can we continue the session',
      'session dobara shuru karein?',
    ])('reads "%s"', (text) => {
      expect(asksAboutGoingOn(text)).toBe(true);
    });

    it.each(['thank you', 'what is a session?', 'mujhe neend nahi aati'])(
      'leaves "%s"',
      (text) => {
        expect(asksAboutGoingOn(text)).toBe(false);
      },
    );
  });

  describe('riskLogLine', () => {
    it('logs labels and the decision, never the person’s words', () => {
      const line = riskLogLine(
        'turn',
        { state: NO_RISK, stored: false },
        {
          is_crisis: true,
          signal: 'main poori raat jaag ke',
          confidence: 1,
          descriptions: [
            {
              who: 'child',
              what: 'violence',
              harmed: 'child',
              stated: false,
              signs: [],
            },
          ],
          risk: { family: 'child' },
        } as never,
        { conversationId: 'conv-1', last: 'text', history: 2 },
      );
      expect(line).toContain('check=turn');
      expect(line).toContain('descriptions=[child/violence/child/-]');
      expect(line).toContain('family=child');
      expect(line).toContain('last=text');
      expect(line).not.toContain('jaag');
    });
  });
});
