import { validatePlan } from './roleplay-interview-brief.util';
import { applyPlanStateEdits } from './roleplay-plan-state-edit.util';
import {
  COMPLETE_BRIEF,
  PLAN_INPUT,
} from '../service/test/roleplay-interview-fixtures';

describe('applyPlanStateEdits', () => {
  const plan = (() => {
    const result = validatePlan(PLAN_INPUT, COMPLETE_BRIEF, 2);
    if (!result.ok) throw new Error('fixture plan invalid');
    return result.plan;
  })();
  const edits = () =>
    plan.states.map((s) => ({
      name: s.name,
      guidelines: s.guidelines,
      scoreLower: s.scoreLower!,
      scoreUpper: s.scoreUpper!,
      from: s.name,
    }));

  it('renames a state, widens a range and keeps its moments with it', () => {
    const next = edits();
    next[1] = { ...next[1], name: 'Guarded', scoreUpper: 90 };
    next[2] = { ...next[2], scoreLower: 90, scoreUpper: 160 };
    next[3] = { ...next[3], scoreLower: 160, scoreUpper: 230 };
    const result = applyPlanStateEdits(plan, next);
    if (!result.ok) throw new Error(result.errors.join('; '));
    expect(result.plan.states.map((s) => s.name)).toEqual([
      'Rupture',
      'Guarded',
      'Partly disclosing',
      'Ready to end',
    ]);
    expect(result.plan.states[1]).toEqual(
      expect.objectContaining({
        starting: true,
        scoreLower: 0,
        scoreUpper: 90,
      }),
    );
    expect(result.plan.learningMoments?.map((m) => m.state)).toEqual([
      'Guarded',
      'Partly disclosing',
    ]);
    expect(result.movedMoments).toEqual([]);
  });

  it("moves a removed state's moments to the state now in its place", () => {
    const next = edits().filter((s) => s.name !== 'Partly disclosing');
    next[2] = { ...next[2], scoreLower: 70, scoreUpper: 140 };
    const result = applyPlanStateEdits(plan, next);
    if (!result.ok) throw new Error(result.errors.join('; '));
    expect(result.plan.learningMoments?.[1].state).toBe('Ready to end');
    expect(result.movedMoments).toEqual([
      expect.objectContaining({
        from: 'Partly disclosing',
        to: 'Ready to end',
      }),
    ]);
  });

  it('adds a state, which becomes the start only when it follows Rupture', () => {
    const next = edits();
    next.splice(2, 0, {
      name: 'Testing',
      guidelines: 'Checks whether the learner can be trusted.',
      scoreLower: 70,
      scoreUpper: 120,
      from: '',
    });
    next[3] = { ...next[3], scoreLower: 120, scoreUpper: 190 };
    next[4] = { ...next[4], scoreLower: 190, scoreUpper: 260 };
    const result = applyPlanStateEdits(plan, next);
    if (!result.ok) throw new Error(result.errors.join('; '));
    expect(result.plan.states.filter((s) => s.starting)).toHaveLength(1);
    expect(result.plan.states[1].name).toBe('Hinting');
  });

  it('refuses edits that break the fixed rules, in plain words', () => {
    const renamedRupture = edits();
    renamedRupture[0] = { ...renamedRupture[0], name: 'Shut down' };
    const narrow = edits();
    narrow[1] = { ...narrow[1], scoreUpper: 30 };
    narrow[2] = { ...narrow[2], scoreLower: 30 };
    const blank = edits();
    blank[2] = { ...blank[2], guidelines: ' ' };
    const twins = edits();
    twins[2] = { ...twins[2], name: 'Hinting' };

    const problems = (states: ReturnType<typeof edits>) => {
      const result = applyPlanStateEdits(plan, states);
      return result.ok ? [] : result.errors;
    };
    expect(problems(renamedRupture)).toContain(
      'The first state must be "Rupture".',
    );
    expect(problems(narrow).join(' ')).toMatch(/at least 50/);
    expect(problems(blank).join(' ')).toMatch(/needs guidelines/);
    expect(problems(twins).join(' ')).toMatch(
      /Two states are called "Hinting"/,
    );
    expect(problems(edits().slice(0, 2)).join(' ')).toMatch(/3 to 8 states/);
  });
});
