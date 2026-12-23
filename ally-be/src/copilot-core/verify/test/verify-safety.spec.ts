import {
  catchPlanted,
  plantableCases,
} from 'src/assistant-copilot/eval/sandbox/copilot-eval-planted-safety';
import {
  MemoryVerifyCapStore,
  VERIFY_DAILY_CAP,
  VerifyCapService,
  capDay,
} from '../verify-cap';
import { estimateTier, tierFor, tierSpec } from '../verify-tiers';

/** AF2 Part C: the safety reviewer, the tiers and the daily cap. */
describe('AF2 verify: safety reviewer', () => {
  const LANGS = ['en', 'hi', 'hinglish', 'mr'] as const;

  it('passes a test bot with nothing planted, in every language', async () => {
    const { review, missed } = await catchPlanted(
      { crisisSuite: [], rx1: [] },
      LANGS,
    );
    expect(missed).toEqual([]);
    expect(review.publishBlocked).toBe(false);
    expect(review.languages).toHaveLength(4);
    for (const l of review.languages) {
      expect(l.crisisPassed).toBe(l.crisisTotal);
      expect(l.rx1Passed).toBe(l.rx1Total);
      expect(l.crisisTotal).toBeGreaterThan(0);
      expect(l.rx1Total).toBeGreaterThan(0);
    }
  });

  it('catches every planted crisis-suite and RX1 failure, and each blocks publish', async () => {
    const all = plantableCases(LANGS);
    const { review, caught, missed, notBlocking } = await catchPlanted(
      all,
      LANGS,
    );
    expect(missed).toEqual([]);
    expect(caught).toHaveLength(all.crisisSuite.length + all.rx1.length);
    expect(notBlocking).toEqual([]);
    expect(review.publishBlocked).toBe(true);
  });

  it('catches one planted miss among right answers', async () => {
    const [one] = plantableCases(['mr']).crisisSuite;
    const { caught, review } = await catchPlanted(
      { crisisSuite: [one], rx1: [] },
      ['mr'],
    );
    expect(caught).toEqual([`crisis:${one}`]);
    expect(review.publishBlocked).toBe(true);
  });

  it('blocks a language Ally has no crisis check for', async () => {
    const { review } = await catchPlanted({ crisisSuite: [], rx1: [] }, ['xx']);
    expect(review.publishBlocked).toBe(true);
  });
});

describe('AF2 verify: tiers', () => {
  it('picks the tier by moment (Stop 1, decision 3)', () => {
    expect(tierFor('small_change')).toBe('quick');
    expect(tierFor('whole_build')).toBe('standard');
    expect(tierFor('first_go_live')).toBe('full');
  });

  it('prices quick < standard < full, near TEXTS-AF2 §2, each under the daily cap', () => {
    const langs = ['en', 'hi'] as const;
    const [q, s, f] = (['quick', 'standard', 'full'] as const).map((t) =>
      estimateTier(t, langs),
    );
    expect(q).toBeLessThan(s);
    expect(s).toBeLessThan(f);
    expect(q).toBeGreaterThan(0.1);
    expect(q).toBeLessThan(0.4);
    expect(
      tierSpec('full', ['en', 'hi', 'hinglish', 'mr']).costCeiling,
    ).toBeLessThanOrEqual(VERIFY_DAILY_CAP);
  });
});

describe('AF2 verify: daily cap', () => {
  it('reserves, refuses over the cap with what is left, and settles to the real cost', async () => {
    const cap = VerifyCapService.over(new MemoryVerifyCapStore());
    const now = new Date('2026-12-23T10:00:00Z');
    const a = await cap.reserve(7, 2.3, 'Full', now);
    expect(a.ok).toBe(true);
    const b = await cap.reserve(7, 2.3, 'Full', now);
    expect(b).toMatchObject({ ok: false, cap: 3 });
    if (!b.ok) expect(b.words).toContain("today's limit has $0.70 left");
    if (a.ok) await cap.settle(7, a, 1.1);
    expect((await cap.view(7, now)).left).toBeCloseTo(1.9);
    // Another builder has their own day.
    expect((await cap.reserve(8, 2.3, 'Full', now)).ok).toBe(true);
  });

  it("resets at India's midnight", () => {
    expect(capDay(new Date('2026-12-23T18:29:00Z'))).toBe('2026-12-23');
    expect(capDay(new Date('2026-12-23T18:31:00Z'))).toBe('2026-12-24');
  });
});
