import {
  planLadderProblems,
  repairPlanLadder,
  roleplayTypeById,
} from '../../util/roleplay-plan-states.util';
import { trainerNamedCharacter } from '../roleplay-interview-tools.service';

const g = 'You are like this here.';

describe('plan ladder repair (Ankita, 2026-12-15)', () => {
  it('repairs the Rupture range that got the plan refused three times', () => {
    // What the agent tends to send: Rupture from 0, everything shifted up by one band.
    const { states, repairs } = repairPlanLadder([
      { name: 'Rupture', guidelines: g, scoreLower: 0, scoreUpper: 50 },
      {
        name: 'Guarded',
        guidelines: g,
        scoreLower: 50,
        scoreUpper: 110,
        starting: true,
      },
      { name: 'Opening up', guidelines: g, scoreLower: 110, scoreUpper: 170 },
      { name: 'Ready to end', guidelines: g, scoreLower: 170, scoreUpper: 230 },
    ]);
    expect(planLadderProblems(states)).toEqual([]);
    expect(states.map((s) => [s.name, s.scoreLower, s.scoreUpper])).toEqual([
      ['Rupture', -50, 0],
      ['Guarded', 0, 60],
      ['Opening up', 60, 120],
      ['Ready to end', 120, 180],
    ]);
    expect(repairs.join(' ')).toMatch(/laid the score ranges/);
  });

  it('accepts a state added between two others, with no ranges of its own', () => {
    const { states } = repairPlanLadder(
      [
        { name: 'Rupture', guidelines: g, scoreLower: -60, scoreUpper: 0 },
        {
          name: 'Guarded',
          guidelines: g,
          scoreLower: 0,
          scoreUpper: 60,
          starting: true,
        },
        {
          name: 'Testing the helper',
          guidelines: g,
          scoreLower: 60,
          scoreUpper: 120,
        },
        {
          name: 'Shares the worry',
          guidelines: g,
          scoreLower: NaN,
          scoreUpper: NaN,
        },
        { name: 'Opening up', guidelines: g, scoreLower: 120, scoreUpper: 180 },
        {
          name: 'Ready to end',
          guidelines: g,
          scoreLower: 180,
          scoreUpper: 240,
        },
      ],
      70,
    );
    expect(planLadderProblems(states)).toEqual([]);
    expect(states[3]).toMatchObject({ scoreLower: 120, scoreUpper: 190 });
    expect(states[5]).toMatchObject({ scoreLower: 250, scoreUpper: 310 });
  });

  it('moves Rupture and Ready to end into place, marks the starting state, widens narrow states', () => {
    const { states } = repairPlanLadder([
      { name: 'Guarded', guidelines: g, scoreLower: 0, scoreUpper: 30 },
      { name: 'ready to end', guidelines: g, scoreLower: 100, scoreUpper: 150 },
      {
        name: 'Opening up',
        guidelines: g,
        scoreLower: 30,
        scoreUpper: 100,
        starting: true,
      },
      { name: 'rupture', guidelines: g, scoreLower: -50, scoreUpper: 0 },
    ]);
    expect(states.map((s) => s.name)).toEqual([
      'rupture',
      'Guarded',
      'Opening up',
      'ready to end',
    ]);
    expect(states.filter((s) => s.starting).map((s) => s.name)).toEqual([
      'Guarded',
    ]);
    expect(planLadderProblems(states)).toEqual([]);
    expect(states[1].scoreUpper - states[1].scoreLower).toBe(50);
  });

  it('still reports what code cannot settle: no Rupture, no Ready to end', () => {
    const { states } = repairPlanLadder([
      {
        name: 'Guarded',
        guidelines: g,
        scoreLower: 0,
        scoreUpper: 50,
        starting: true,
      },
      { name: 'Open', guidelines: g, scoreLower: 50, scoreUpper: 100 },
      { name: 'Warm', guidelines: g, scoreLower: 100, scoreUpper: 150 },
    ]);
    const problems = planLadderProblems(states).join(' ');
    expect(problems).toMatch(/states\[0\] must be "Rupture"/);
    expect(problems).toMatch(/last state must be "Ready to end"/);
  });

  it('finds a roleplay type by its name or a spelling of it', () => {
    expect(roleplayTypeById('psychoeducation')?.id).toBe('psychoeducation');
    expect(roleplayTypeById('Psycho-education')?.id).toBe('psychoeducation');
    expect(roleplayTypeById('Risk disclosure')?.id).toBe('risk_disclosure');
    expect(roleplayTypeById('nonsense')).toBeNull();
  });
});

describe('library character needs the trainer (Ankita, 2026-12-15)', () => {
  it('counts the full or first name in the trainer’s words, as a whole word', () => {
    expect(trainerNamedCharacter('Kamakshi Iyer', 'please use kamakshi')).toBe(
      true,
    );
    expect(trainerNamedCharacter('Kamakshi Iyer', 'a widow in her 60s')).toBe(
      false,
    );
    expect(trainerNamedCharacter('Ravi', 'a gravid mother')).toBe(false);
    expect(trainerNamedCharacter('Ravi', 'Ravi, please')).toBe(true);
    expect(trainerNamedCharacter('Ravi', undefined)).toBe(false);
  });
});

describe('repairPlanLadder: Rupture under another name', () => {
  it('renames a below-zero first state to Rupture', () => {
    const { states, repairs } = repairPlanLadder([
      { name: 'Pulling back', scoreLower: -100, scoreUpper: 0 },
      {
        name: 'Telling only the basics',
        scoreLower: 0,
        scoreUpper: 100,
        starting: true,
      },
      { name: 'Ready to end', scoreLower: 100, scoreUpper: 200 },
    ]);
    expect(states[0].name).toBe('Rupture');
    expect(repairs.join(' ')).toContain('renamed "Pulling back"');
  });

  it('leaves a first state at or above zero alone', () => {
    const { states } = repairPlanLadder([
      { name: 'Guarded', scoreLower: 0, scoreUpper: 100 },
      { name: 'Open', scoreLower: 100, scoreUpper: 200 },
      { name: 'Ready to end', scoreLower: 200, scoreUpper: 300 },
    ]);
    expect(states[0].name).toBe('Guarded');
  });
});
