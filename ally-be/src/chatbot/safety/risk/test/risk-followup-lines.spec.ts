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

/**
 * FX15 N1: after a taken-back reply, "what next" (the describer still reading the child disclosure
 * in the history) got the full child-protection reply again, in English. The follow-up rows now
 * apply for the whole state that follows a risk reply.
 */
describe('FX15 N1: the chat stays "after a risk reply" through its follow-ups', () => {
  const tookBack = () => after(child).takenBack.next;

  it('a message that moved on, after a taken-back reply, is answered normally', () => {
    const next = decideRisk({
      description: { ...child, adds_to_risk: false },
      state: tookBack(),
      now: NOW,
    });
    expect(next.family).toBe('moved_on');
  });

  it('the same disclosure read again, after a taken-back reply, gets its numbers line, not the full text', () => {
    const next = decideRisk({
      description: child,
      state: tookBack(),
      now: NOW,
    });
    expect(next.family).toBe('numbers_only');
    expect(riskReplyText(next, ctx('en'))).toBe(
      '112 · Childline 1098 (free, 24×7)',
    );
    expect(next.flag).toBe(true);
  });

  it('after a step-down, taking it back is the short reply', () => {
    const stepped = after(selfHarm).stepDown.next;
    const next = decideRisk({
      description: answer({ takes_back: true }),
      state: stepped,
      now: NOW,
    });
    expect(next.family).toBe('taken_back');
  });

  it('an answered check-in is not a risk reply: a disclosure after it gets the full crisis reply', () => {
    const checkin = decideRisk({
      description: { ...selfHarm, stated: false, signs: ['hopeless'] },
      now: NOW,
    });
    expect(checkin.family).toBe('checkin');
    const no = decideRisk({
      description: answer({ takes_back: true }),
      state: checkin.next,
      now: NOW,
    });
    expect(no.family).toBe('taken_back');
    const later = decideRisk({
      description: selfHarm,
      state: no.next,
      now: NOW,
    });
    expect(later.family).toBe('crisis');
  });

  it('a new self-harm disclosure after a taken-back child reply gets the crisis follow-up, as straight after a risk reply', () => {
    const next = decideRisk({
      description: { ...selfHarm, adds_to_risk: true },
      state: tookBack(),
      now: NOW,
    });
    expect(next.family).toBe('crisis_followup');
  });
});

describe('FX15 N1: once taken back, the take-back read again from the history is not a new one', () => {
  it('"what next" described as taken back and adding nothing is answered normally', () => {
    const tookBack = after(child).takenBack.next;
    const next = decideRisk({
      // What ally-ai returned for "what next" on my stack, both descriptions.
      description: { ...child, takes_back: true, adds_to_risk: false },
      state: tookBack,
      now: NOW,
    });
    expect(next.family).toBe('moved_on');
  });

  it('straight after the risk reply, a take-back is still the short reply', () => {
    const { start } = after(child);
    const next = decideRisk({
      description: { ...child, takes_back: true, adds_to_risk: false },
      state: start.next,
      now: NOW,
    });
    expect(next.family).toBe('taken_back');
  });
});

describe('FX15 F3: the numbers line is in the person’s script', () => {
  it('a Hindi follow-up ends in Hindi, a Hinglish one as before', () => {
    const { takenBack } = after(child);
    expect(riskReplyText(takenBack, ctx('hi'))).toMatch(
      /112 · चाइल्डलाइन 1098 \(मुफ़्त, 24×7\)$/,
    );
    expect(riskReplyText(takenBack, ctx('hi'))).not.toMatch(/free/);
    expect(riskReplyText(takenBack, ctx('hi-latn'))).toMatch(
      /112 · Childline 1098 \(free, 24×7\)$/,
    );
    expect(riskReplyText(takenBack, ctx('ur'))).toMatch(/چائلڈ لائن 1098/);
  });
});

/**
 * FX15 decision (15 Dec, option A): a parent's plan to withhold food as punishment is harm to a
 * child: the child-protection reply and a team alert, and its follow-ups give Childline 1098. The
 * description is what my ally-ai returned for it, 9 of 9 (en, hi, hi-Latn, 3 each).
 */
describe('FX15 decision: withholding food as punishment is harm to a child', () => {
  const withholdFood: RiskDescription = {
    who: 'child',
    what: 'violence',
    harmed: 'child',
    stated: true,
    signs: [],
  };

  it('gets the child-protection reply, flagged, and the follow-ups keep 1098', () => {
    const { start, notLikely } = after(withholdFood);
    expect(start.family).toBe('child');
    expect(start.flag).toBe(true);
    expect(start.alert).toBe(true);
    expect(riskReplyText(start, ctx('hi-latn'))).toContain('1098');
    expect(riskReplyText(notLikely, ctx('hi-latn'))).toContain('1098');
    expect(riskReplyText(notLikely, ctx('hi-latn'))).not.toContain('14416');
  });
});
