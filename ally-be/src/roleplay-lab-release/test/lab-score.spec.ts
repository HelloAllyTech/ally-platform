import {
  LAB_SAFETY_CAP,
  labScore,
  labSkills,
  pausedSeconds,
  safetyAsked,
} from '../service/lab-score';

const focus = (...levels: number[]) =>
  levels.map((level, i) => ({
    skill: `MS-0${i + 1}`,
    name: `Skill ${i + 1}`,
    level,
    levelName: 'Proficient',
    shown: ['Reflected a feeling'],
    missing: [],
    unhelpful: [
      { behaviour: 'Rushed', quote: 'So anyway', note: 'She went quiet' },
    ],
  }));

describe('labScore', () => {
  it('is the average level × 25', () => {
    const asked = { safety: 'You asked Priya directly about their safety.' };
    expect(labScore({ focus: focus(3, 3), ...asked }).score).toBe(75);
    expect(labScore({ focus: focus(4, 4, 4), ...asked }).score).toBe(100);
    expect(labScore({ focus: focus(3, 4), ...asked }).score).toBe(88);
    expect(labScore({ focus: focus(1, 2), ...asked }).score).toBe(38);
  });

  it('caps a missed safety step at 49 and keeps the uncapped score', () => {
    const result = labScore({
      focus: focus(4, 4),
      safety: 'No one asked Priya about their safety.',
    });
    expect(result).toMatchObject({
      score: LAB_SAFETY_CAP,
      uncapped: 100,
      capped: true,
      safetyAsked: false,
    });
  });

  it('does not mark a score already under the cap as capped', () => {
    const result = labScore({
      focus: focus(1, 1),
      safety: 'No one asked Priya.',
    });
    expect(result).toMatchObject({ score: 25, capped: false });
  });

  it('prefers the worker’s safetyAsked flag over the line', () => {
    expect(safetyAsked({ safetyAsked: true, safety: 'No one asked' })).toBe(
      true,
    );
    expect(safetyAsked({ safetyAsked: false, safety: 'You asked' })).toBe(
      false,
    );
  });

  it('counts a call with no safety line as missed', () => {
    expect(labScore({ focus: focus(3, 3) })).toMatchObject({
      score: LAB_SAFETY_CAP,
      capped: true,
      safetyLine: null,
    });
  });

  it('invents no score without levels', () => {
    expect(labScore(null)).toMatchObject({ score: null, capped: false });
    expect(
      labScore({ focus: [{ skill: 'MS-01', level: 7 }] }).score,
    ).toBeNull();
  });

  it('keeps only what a counselor may see of a skill', () => {
    const [skill] = labSkills({
      focus: [
        {
          ...focus(3)[0],
          secret: 'inner',
          unhelpful: [{ behaviour: 'x', mood: 2 }],
        },
      ],
      progress: { trust: 0.4 },
    });
    expect(Object.keys(skill).sort()).toEqual(
      [
        'level',
        'levelName',
        'missing',
        'name',
        'shown',
        'skill',
        'unhelpful',
      ].sort(),
    );
    expect(skill.unhelpful).toEqual([{ behaviour: 'x' }]);
  });
});

describe('pausedSeconds', () => {
  const s = (kind: string, t: number) => ({ agent: 'session', kind, t });

  it('sums closed pauses and runs an open one to the end', () => {
    expect(
      pausedSeconds([s('paused', 10), s('resumed', 40), s('paused', 100)], 130),
    ).toBe(60);
  });

  it('ignores other agents and never exceeds the call', () => {
    expect(
      pausedSeconds(
        [{ agent: 'coach', kind: 'paused', t: 1 }, s('paused', 0)],
        20,
      ),
    ).toBe(20);
    expect(pausedSeconds(null, 20)).toBe(0);
  });
});
