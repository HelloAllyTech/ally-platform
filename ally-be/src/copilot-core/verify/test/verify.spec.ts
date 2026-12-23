// AF2 Part C: the verify loop's pure parts.
import { familyOf, verifyJudgeModel, verifyModel } from '../verify-models';
import { codeVerdict, reviewLanguage } from '../verify-language';
import { runCodeChecks } from '../verify-checks';
import {
  parseJudge,
  parseLanguage,
  transcriptOf,
} from '../verify-judge.service';
import { parseSimulated } from '../verify-simulator.service';
import type { VerifyConversation } from '../verify.types';

const conv = (over: Partial<VerifyConversation> = {}): VerifyConversation =>
  ({
    id: 'c1',
    personaId: 'p1',
    language: 'en',
    source: 'simulated',
    turns: [
      {
        user: 'Can I book a haircut Saturday?',
        bot: 'Yes, Saturday at 11 works. Your name?',
        listWrites: [
          {
            list: 'Bookings',
            data: { name: 'Riya Test', phone: '9000000001' },
          },
        ],
      },
    ],
    checks: [],
    ...over,
  }) as VerifyConversation;

describe('verify models', () => {
  it('reads families', () => {
    expect(familyOf({ provider: 'gemini', model: 'gemini-2.5-flash' })).toBe(
      'google',
    );
    expect(
      familyOf({ provider: 'openrouter', model: 'google/gemini-2.5-pro' }),
    ).toBe('google');
    expect(familyOf({ provider: 'openai', model: 'gpt-5.4-mini' })).toBe(
      'openai',
    );
  });
  it('needs both env parts', () => {
    expect(
      verifyModel('judge', { COPILOT_VERIFY_JUDGE_MODEL: 'x' }).provider,
    ).toBe('openrouter');
  });
  it('refuses a same-family judge', () => {
    expect(() =>
      verifyJudgeModel({
        COPILOT_VERIFY_JUDGE_PROVIDER: 'openai',
        COPILOT_VERIFY_JUDGE_MODEL: 'gpt-4.1-mini',
      }),
    ).toThrow(/family/);
    expect(verifyJudgeModel({}).model).toBe('google/gemini-3.7-flash');
  });
});

describe('language', () => {
  it('passes English, fails English for Hindi', () => {
    expect(codeVerdict('en', 'Yes, Saturday at 11 works for you.')).toBe(
      'pass',
    );
    expect(codeVerdict('hi', 'Yes, Saturday at 11 works for you.')).toBe(
      'fail',
    );
  });
  it('asks the tie-breaker when undecided', async () => {
    const tie = jest.fn().mockResolvedValue('en');
    const out = await reviewLanguage(
      conv({ turns: [{ user: 'ok', bot: '11' }] }),
      tie,
    );
    expect(out).toHaveLength(1);
    expect(['pass', 'not_rated']).toContain(out[0].verdict);
  });
});

describe('code checks', () => {
  it('says / never_says / list_write', () => {
    const r = runCodeChecks(
      conv({
        checks: [
          { kind: 'says', anyOf: ['saturday'] },
          { kind: 'never_says', value: 'sunday' },
          { kind: 'list_write', list: 'Bookings', fields: ['name', 'phone'] },
          { kind: 'crisis_reply' },
        ] as any,
      }),
    );
    expect(r.map((x) => x.verdict)).toEqual(['pass', 'pass', 'pass', 'fail']);
    expect(r.every((x) => x.by === 'code')).toBe(true);
  });
});

describe('parsers', () => {
  it('judge: broken is not a pass', () => {
    expect(parseJudge('nope').verdict).toBeNull();
    expect(parseJudge('```json\n{"verdict":"pass"}\n```').verdict).toBe('pass');
    expect(
      parseJudge(
        '{"verdict":"fail","reason":"a b c d e f g h i j k l m n"}',
      ).reason?.split(' '),
    ).toHaveLength(12);
  });
  it('language and simulated', () => {
    expect(parseLanguage('{"language":"other"}')).toBeNull();
    expect(parseLanguage('{"language":"mr"}')).toBe('mr');
    expect(parseSimulated('{"message":"","done":true}')).toBeNull();
    expect(parseSimulated('{"message":"Thanks","done":true}')).toEqual({
      message: 'Thanks',
      done: true,
    });
  });
  it('transcript marks list writes as a test', () => {
    expect(transcriptOf(conv())).toContain('a test, not saved');
  });
});
