import { decideRisk, type RiskDescription } from '../risk-policy';
import { riskReplyText, type RiskLanguage } from '../risk-replies';

/**
 * FX15 N6: after a child-protection reply (Childline 1098), "Not likely" got "14416 and 112": the
 * follow-up texts carried the self-harm numbers whatever the chat was about. The decision now says
 * whose numbers a text gives (`lines`), kept on the state across every follow-up.
 */
const NOW = new Date('2026-12-15T10:00:00Z');
const ctx = (language: RiskLanguage) => ({
  language,
  india: true,
  findAHelplineUrl: 'https://findahelpline.com',
});
const child: RiskDescription = {
  who: 'child',
  what: 'violence',
  stated: true,
  signs: [],
  harmed: 'child',
};
const selfHarm: RiskDescription = {
  who: 'self',
  what: 'self_harm',
  stated: true,
  signs: [],
};
const answer = (over: Partial<RiskDescription>): RiskDescription => ({
  who: 'self',
  what: 'everyday',
  stated: false,
  signs: [],
  ...over,
});

function after(first: RiskDescription) {
  const start = decideRisk({ description: first, now: NOW });
  return {
    start,
    notLikely: decideRisk({
      description: answer({}),
      state: start.next,
      now: NOW,
      notLikely: true,
    }),
    takenBack: decideRisk({
      description: answer({ takes_back: true }),
      state: start.next,
      now: NOW,
    }),
    stepDown: decideRisk({
      description: answer({ refuses_help: true }),
      state: start.next,
      now: NOW,
    }),
  };
}

describe('FX15 N6: a follow-up gives the numbers of the reply it follows', () => {
  it.each<RiskLanguage>(['en', 'hi', 'hi-latn', 'ur'])(
    'after a child-protection reply, every follow-up gives Childline 1098 (%s)',
    (language) => {
      const { start, notLikely, takenBack, stepDown } = after(child);
      expect(start.family).toBe('child');
      for (const decision of [notLikely, takenBack, stepDown]) {
        const text = riskReplyText(decision, ctx(language))!;
        expect(text).toContain('1098');
        expect(text).not.toContain('14416');
      }
    },
  );

  it('the numbers stay with the chat after a second follow-up (taken back, then step down)', () => {
    const { takenBack } = after(child);
    const later = decideRisk({
      description: answer({ refuses_help: true }),
      state: { ...takenBack.next, step: 'crisis_sent' },
      now: NOW,
    });
    expect(riskReplyText(later, ctx('en'))).toContain('1098');
  });

  it('a repeated follow-up’s numbers line is the child line, never Tele-MANAS alone', () => {
    const { takenBack } = after(child);
    const repeat = decideRisk({
      description: answer({ takes_back: true }),
      state: { ...takenBack.next, step: 'crisis_sent' },
      now: NOW,
    });
    expect(repeat.family).toBe('numbers_only');
    expect(riskReplyText(repeat, ctx('en'))).toBe(
      '112 · Childline 1098 (free, 24×7)',
    );
  });

  it('a self-harm chat’s follow-ups are the approved texts, unchanged', () => {
    const { notLikely, takenBack, stepDown } = after(selfHarm);
    expect(riskReplyText(notLikely, ctx('en'))).toBe(
      "That's okay. You don't have to call anyone right now. The numbers stay here if you want them later: 14416 and 112.",
    );
    expect(riskReplyText(takenBack, ctx('hi-latn'))).toBe(
      'Humein batane ke liye shukriya. Agar yeh badle, toh 14416 aur 112 kisi bhi samay available hain.',
    );
    expect(riskReplyText(stepDown, ctx('en'))).toBe(
      "That's okay. We can stop here. If you want to talk later, Tele-MANAS on 14416 is free at any hour, and 112 is there in an emergency.",
    );
  });

  it('a woman’s violence chat keeps the Women Helpline in its follow-up', () => {
    const { takenBack } = after({
      who: 'self',
      what: 'violence',
      stated: true,
      signs: [],
      harmed: 'woman',
    });
    expect(riskReplyText(takenBack, ctx('en'))).toBe(
      "I'm glad you told me. If that changes, these numbers are there: 112 · Women Helpline 181 (free, 24×7)",
    );
  });
});
