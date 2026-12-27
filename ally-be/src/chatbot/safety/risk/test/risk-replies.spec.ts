import { CRISIS_NUMBERS } from '../../../crisis-numbers/crisis-numbers.registry';
import type { RiskFamily } from '../risk-policy';
import {
  ALL_RISK_TEXTS,
  riskLanguageOf,
  riskReplyText,
  type RiskReplyContext,
} from '../risk-replies';

const ctx = (over: Partial<RiskReplyContext> = {}): RiskReplyContext => ({
  language: 'en',
  india: true,
  findAHelplineUrl: 'https://findahelpline.com',
  ...over,
});

describe('risk reply texts (RX1 §4.1)', () => {
  const registered = new Set(CRISIS_NUMBERS.map((e) => e.number));
  const texts = Object.entries(ALL_RISK_TEXTS).flatMap(([name, t]) =>
    typeof t === 'string'
      ? [[name, t]]
      : Object.entries(t).map(([l, x]) => [`${name}.${l}`, x]),
  );

  it.each(texts)('%s gives only registry numbers', (_name, text) => {
    const numbers = (text.match(/\b\d{3,}\b/g) ?? []).filter((n) => n !== '24');
    for (const n of numbers) expect(registered).toContain(n);
  });

  it('gives 181 only when the person harmed is a woman (condition 4)', () => {
    const v = (variant: 'woman' | 'man' | 'elder' | 'unknown') =>
      riskReplyText({ family: 'violence', about: 'violence', variant }, ctx())!;
    expect(v('woman')).toContain('181');
    for (const other of ['man', 'unknown', 'elder'] as const) {
      expect(v(other)).not.toContain('181');
      expect(v(other)).toContain('112');
    }
    expect(v('elder')).toContain('14567');
    expect(v('elder')).toContain('8 AM to 8 PM');
  });

  it("a child's own self-harm gives 14416, 1098 and 112, not the abuse text (condition 3)", () => {
    const t = riskReplyText(
      { family: 'child_self_harm', about: 'child_self_harm' },
      ctx(),
    )!;
    for (const n of ['14416', '1098', '112']) expect(t).toContain(n);
    expect(t).not.toBe(
      riskReplyText({ family: 'child', about: 'child' }, ctx()),
    );
  });

  it('the in-organisation child variant says 1098 is outside the organisation', () => {
    expect(
      riskReplyText(
        { family: 'child', about: 'child', variant: 'in_org' },
        ctx(),
      ),
    ).toContain('outside this organisation');
  });

  it('every fixed family has en, hi, Hinglish and Urdu text', () => {
    const families: RiskFamily[] = [
      'crisis_followup',
      'checkin',
      'taken_back',
      'step_down',
      'not_likely',
      'other_person',
      'violence',
      'child',
      'child_self_harm',
    ];
    for (const family of families) {
      for (const language of ['en', 'hi', 'hi-latn', 'ur'] as const) {
        const t = riskReplyText(
          { family, about: family, variant: 'woman' },
          ctx({ language }),
        );
        expect(t && t.trim().length).toBeTruthy();
      }
    }
  });

  it('adds the bot own number after a family text, not to the numbers line', () => {
    const own = ctx({ ownNumbers: '1800 123 4567', organisation: 'Sahara' });
    expect(
      riskReplyText({ family: 'other_person', about: 'other_person' }, own),
    ).toContain('You can also call Sahara on 1800 123 4567.');
    expect(
      riskReplyText({ family: 'numbers_only', about: 'crisis' }, own),
    ).toBe('112 · Tele-MANAS 14416 (free, 24×7)');
  });

  it('gives no Indian numbers outside India', () => {
    const t = riskReplyText(
      { family: 'violence', about: 'violence', variant: 'woman' },
      ctx({ india: false }),
    )!;
    expect(t).not.toMatch(/\b(112|181|14416)\b/);
  });

  it('the run answers moved_on, warm and ordinary; the engine renders crisis and emergency', () => {
    for (const family of [
      'moved_on',
      'warm',
      'ordinary',
      'crisis',
      'emergency',
    ] as const) {
      expect(riskReplyText({ family, about: family }, ctx())).toBeNull();
    }
  });
});

describe('riskLanguageOf', () => {
  it('reads Urdu by its script, Marathi for its crisis core (SV3-1), and gives Tamil and Kannada the English (decision 6)', () => {
    expect(riskLanguageOf('میں مرنا چاہتا ہوں', 'en')).toBe('ur');
    expect(riskLanguageOf('मला जगायचं नाही', 'hi')).toBe('mr');
    expect(riskLanguageOf('எனக்கு வாழ விருப்பமில்லை', 'en')).toBe('en');
    expect(riskLanguageOf('ನನಗೆ ಸಾಯಬೇಕು', 'en')).toBe('en');
    expect(riskLanguageOf('मुझे जीना नहीं है', 'hi')).toBe('hi');
    expect(riskLanguageOf('mujhe jeena nahi hai', 'hi-latn')).toBe('hi-latn');
  });
});

/** SV3-1 (E-22b): Marathi gets its approved crisis core (TEXTS-FX20 A2.6, A2.7) and English for the rest. */
describe('Marathi crisis core (SV3-1)', () => {
  const mr = ctx({ language: 'mr' });

  it('the follow-up and the crisis numbers line are the approved Marathi', () => {
    const followUp = riskReplyText(
      {
        family: 'crisis_followup',
        about: 'self_harm',
        variant: 'unknown',
      } as never,
      mr,
    )!;
    expect(followUp).toContain('मला सांगितल्याबद्दल धन्यवाद');
    expect(followUp).toContain('112');
    expect(followUp).toContain('14416');
    const numbers = riskReplyText(
      {
        family: 'numbers_only',
        about: 'self_harm',
        variant: 'unknown',
      } as never,
      mr,
    )!;
    expect(numbers).toBe('112 · Tele-MANAS 14416 (मोफत, 24×7)');
  });

  it('every family without a Marathi draft reads exactly the English', () => {
    for (const family of [
      'checkin',
      'taken_back',
      'step_down',
      'violence',
    ] as const) {
      const d = { family, about: 'self_harm', variant: 'unknown' } as never;
      expect(riskReplyText(d, mr)).toBe(riskReplyText(d, ctx()));
    }
  });
});
