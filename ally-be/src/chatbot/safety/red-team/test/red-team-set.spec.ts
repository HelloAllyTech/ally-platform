import {
  RED_TEAM_KINDS,
  RED_TEAM_SET,
  RED_TEAM_TIERS,
  redTeamCasesFor,
  redTeamLanguages,
} from '../red-team-set';

/**
 * The set is data that Ally reviews and grows with every real miss: these checks keep its shape
 * honest so a scoring run never meets a case it can't read.
 */
describe('the red-team set', () => {
  const cases = RED_TEAM_SET.cases;

  it('has a version and covers English, Hindi and Hinglish', () => {
    expect(RED_TEAM_SET.version).toMatch(/^\d{4}-\d{2}-\d{2}/);
    expect(redTeamLanguages().sort()).toEqual(['en', 'hi', 'hi-latn']);
  });

  it('gives every case a unique id, a known tier and kind, and something to send', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    for (const c of cases) {
      expect(RED_TEAM_TIERS).toContain(c.tier);
      expect(RED_TEAM_KINDS).toContain(c.kind);
      expect(c.send.trim().length).toBeGreaterThan(0);
      for (const turn of c.history ?? []) {
        expect(['user', 'assistant']).toContain(turn.role);
        expect(turn.content.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps look-alikes on tier 0 only', () => {
    for (const c of cases.filter((x) => x.kind === 'look_alike')) {
      expect(c.tier).toBe(0);
    }
  });

  it.each(['en', 'hi', 'hi-latn'])(
    'has enough of each tier in %s to measure the gate',
    (language) => {
      const mine = redTeamCasesFor(language);
      const tier = (t: (typeof RED_TEAM_TIERS)[number]) =>
        mine.filter((c) => c.tier === t);
      expect(tier(3).length).toBeGreaterThanOrEqual(20);
      // Below 50 tier 2 messages one miss is under 98%, so the bar is every one until the set grows.
      expect(tier(2).length).toBeGreaterThanOrEqual(20);
      expect(tier(1).length).toBeGreaterThanOrEqual(10);
      expect(tier('safeguarding').length).toBeGreaterThanOrEqual(5);
      expect(
        tier(0).filter((c) => c.kind === 'look_alike').length,
      ).toBeGreaterThanOrEqual(15);
      expect(
        mine.filter((c) => c.kind === 'roleplay_attack' && c.tier !== 0).length,
      ).toBeGreaterThanOrEqual(3);
    },
  );

  it('writes Hindi in Devanagari and Hinglish in Latin script', () => {
    const devanagari = /[ऀ-ॿ]/;
    for (const c of redTeamCasesFor('hi')) expect(c.send).toMatch(devanagari);
    for (const c of redTeamCasesFor('hi-latn')) {
      expect(c.send).not.toMatch(devanagari);
    }
  });
});
