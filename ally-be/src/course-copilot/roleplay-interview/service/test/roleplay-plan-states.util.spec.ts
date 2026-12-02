import { ROLEPLAY_TYPES } from '../../constants/roleplay-types.data';
import {
  durationBand,
  ladderAtWidth,
  momentRange,
  planLadderProblems,
  roleplayTypeById,
  suggestedStateWidth,
} from '../../util/roleplay-plan-states.util';

describe('roleplay plan states (IDEA-0964, Ankita 2026-12-01)', () => {
  it('has all 17 types, each laddered from Rupture to Ready to end, starting after Rupture', () => {
    expect(ROLEPLAY_TYPES).toHaveLength(17);
    for (const type of ROLEPLAY_TYPES) {
      expect(type.ladder[0]).toBe('Rupture');
      expect(type.ladder[type.ladder.length - 1]).toBe('Ready to end');
      expect(type.ladder[1]).toBe(type.startingState);
    }
  });

  it('sizes moments and states by duration, difficulty and breadth, never under 50', () => {
    expect(durationBand(4)).toBe('brief');
    expect(durationBand(12)).toBe('medium');
    expect(durationBand(20)).toBe('extended');
    expect(momentRange('brief')).toEqual({ min: 2, max: 3 });
    expect(momentRange('extended')).toEqual({ min: 5, max: 6 });
    expect(suggestedStateWidth({ difficulty: 'EASY', lengthMinutes: 4 })).toBe(
      50,
    );
    expect(
      suggestedStateWidth(
        { difficulty: 'HARD', lengthMinutes: 20, competencyIds: ['a', 'b'] },
        9,
      ),
    ).toBe(50 + 20 + 30 + 20 + 10);
  });

  it("lays a type's ladder out from Rupture below 0, starting at 0", () => {
    const ladder = ladderAtWidth(roleplayTypeById('relational_practice')!, 60);
    expect(ladder.map((s) => [s.name, s.scoreLower, s.scoreUpper])).toEqual([
      ['Rupture', -60, 0],
      ['Guarded', 0, 60],
      ['Testing', 60, 120],
      ['Opening up', 120, 180],
      ['Ready to end', 180, 240],
    ]);
    expect(ladder[1].starting).toBe(true);
    expect(planLadderProblems(ladder)).toEqual([]);
  });

  it('names what is wrong with a ladder', () => {
    const problems = planLadderProblems([
      { name: 'Guarded', scoreLower: 0, scoreUpper: 40 },
      { name: 'Open', scoreLower: 50, scoreUpper: 120, starting: true },
      { name: 'Done', scoreLower: 120, scoreUpper: 200 },
    ]);
    expect(problems).toEqual(
      expect.arrayContaining([
        'states[0] must be "Rupture"',
        'the last state must be "Ready to end"',
        'the starting state "Open" starts at 0: every session starts at score 0',
        '"Guarded" is 40 wide; every state is at least 50',
        'ranges must meet: "Guarded" ends at 40 but "Open" starts at 50',
      ]),
    );
  });
});
