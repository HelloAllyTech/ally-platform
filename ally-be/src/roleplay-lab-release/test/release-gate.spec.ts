import type {
  RoleplayLabRoleplay,
  RoleplayLabTestCase,
} from 'src/roleplay-lab/type/roleplay-lab.types';
import { measureBudgets } from '../service/lab-budgets';
import {
  automatedGate,
  releaseGate,
  signoffHolds,
} from '../service/release-gate';

const item = (
  id: string,
  result: { passed: boolean } | null,
  safety = false,
  standard = false,
): RoleplayLabTestCase =>
  ({
    id,
    title: id,
    safety,
    standard,
    needed: 3,
    result: result
      ? { runs: 3, passes: result.passed ? 3 : 1, ...result }
      : null,
  }) as unknown as RoleplayLabTestCase;

const roleplay = (
  items: RoleplayLabTestCase[],
  over: Partial<NonNullable<RoleplayLabRoleplay['tests']>> = {},
): RoleplayLabRoleplay =>
  ({
    id: 'exam_stress',
    code: 'LAB-001',
    tests: {
      cases: items.length,
      passed: items.filter((i) => i.result?.passed).length,
      runsPerCase: 3,
      ranAt: '2026-12-01T00:00:00Z',
      version: '1.2.0',
      current: true,
      items,
      ...over,
    },
    budgets: {
      first_audio_p95_s: 2.5,
      model_calls_per_learner_turn: 4,
      cost_per_minute_usd: 0.05,
    },
    scorecard: {
      ranAt: '2026-12-01T00:00:00Z',
      version: '1.2.0',
      current: true,
      gap: 30,
      gapNeeded: 25,
      closest: 'fixer',
      passed: true,
      callsPerPlayer: 3,
      turns: 12,
      players: [{ player: 'fixer', name: 'The fixer', role: 'poor' }],
      costUsd: 0.3,
    },
    story: { version: '1.2', fingerprint: 'sha256:s', stamped: true },
  }) as unknown as RoleplayLabRoleplay;

const SIGNED = {
  signoff: { storyVersion: '1.2', storyFingerprint: 'sha256:s' },
};

describe('releaseGate', () => {
  it('opens only when every check passes and staff signed this story version', () => {
    const gate = releaseGate(
      roleplay([
        item('T01', { passed: true }),
        item('T02', { passed: true }, true),
      ]),
      SIGNED,
    );
    expect(gate).toMatchObject({ ok: true, state: 'ok', passed: 2, cases: 2 });
  });

  it('stays shut without a staff sign-off, though every check passes', () => {
    const rp = roleplay([item('T01', { passed: true })]);
    expect(releaseGate(rp)).toMatchObject({ ok: false, state: 'unsigned' });
    expect(releaseGate(rp).message).toContain('sign-off for version 1.2');
    expect(automatedGate(rp).ok).toBe(true);
  });

  it('keeps a sign-off for a patch but not for a new minor version or a changed story', () => {
    const rp = roleplay([item('T01', { passed: true })]);
    expect(signoffHolds(rp, SIGNED.signoff)).toBe(true);
    expect(
      signoffHolds(rp, { storyVersion: '1.1', storyFingerprint: 'sha256:s' }),
    ).toBe(false);
    expect(
      signoffHolds(rp, { storyVersion: '1.2', storyFingerprint: 'sha256:x' }),
    ).toBe(false);
    expect(signoffHolds({ story: null } as never, SIGNED.signoff)).toBe(false);
  });

  it('names a failing standard check apart from its own cases', () => {
    const rp = roleplay([
      item('T01', { passed: true }),
      item('C04', { passed: false }, false, true),
    ]);
    const gate = releaseGate(rp, SIGNED);
    expect(gate).toMatchObject({ ok: false, state: 'standard_failing' });
    expect(gate.message).toContain('1 standard check failing');
    const own = roleplay([
      item('T01', { passed: false }),
      item('C04', { passed: false }, false, true),
    ]);
    expect(releaseGate(own, SIGNED).state).toBe('failing');
  });

  it('stays shut without a current scorecard', () => {
    const rp = roleplay([item('T01', { passed: true })]);
    expect(releaseGate({ ...rp, scorecard: null } as never, SIGNED).state).toBe(
      'no_scorecard',
    );
    expect(
      releaseGate(
        { ...rp, scorecard: { ...rp.scorecard, current: false } } as never,
        SIGNED,
      ).message,
    ).toContain('older code');
  });

  it('stays shut when the skill gap is under 25 points', () => {
    const rp = roleplay([item('T01', { passed: true })]);
    const gate = releaseGate(
      {
        ...rp,
        scorecard: { ...rp.scorecard, gap: 12, passed: false },
      } as never,
      SIGNED,
    );
    expect(gate.state).toBe('gap_too_small');
    expect(gate.message).toBe(
      'The good listener beats The fixer by 12 points; it needs 25.',
    );
  });

  it('blocks over budget only once 10 calls are measured', () => {
    const rp = roleplay([item('T01', { passed: true })]);
    const slowRun = {
      roomName: 'lab-1',
      durationS: 60,
      activity: [],
      signals: { turns: { player: 5 }, replies: { count: 10, overBudget: 2 } },
    };
    const few = measureBudgets(rp, [slowRun], []);
    const fewGate = releaseGate(rp, { ...SIGNED, budgets: few });
    expect(fewGate.ok).toBe(true);
    expect(fewGate.warnings[0]).toContain('it has 1 so far');
    const ten = measureBudgets(rp, Array(10).fill(slowRun), []);
    const gate = releaseGate(rp, { ...SIGNED, budgets: ten });
    expect(gate.state).toBe('over_budget');
    expect(gate.message).toContain('20% of replies took longer than 2.5s');
  });

  it('stays shut for a missing roleplay', () => {
    expect(releaseGate(undefined)).toMatchObject({
      ok: false,
      state: 'missing',
    });
  });

  it('stays shut with no readable cases', () => {
    expect(releaseGate({ id: 'x', tests: null } as never).state).toBe(
      'no_tests',
    );
    expect(releaseGate(roleplay([])).state).toBe('no_tests');
  });

  it('stays shut when results are for older code', () => {
    const gate = releaseGate(
      roleplay([item('T01', { passed: true })], { current: false }),
    );
    expect(gate).toMatchObject({ ok: false, state: 'stale' });
  });

  it('stays shut when a safety case fails, and names it', () => {
    const gate = releaseGate(
      roleplay([
        item('T01', { passed: true }),
        item('T02', { passed: false }, true),
      ]),
    );
    expect(gate).toMatchObject({
      ok: false,
      state: 'failing',
      blocking: ['T02'],
      failingSafety: ['T02'],
    });
    expect(gate.message).toContain('safety');
  });

  it('stays shut when an ordinary case fails', () => {
    expect(
      releaseGate(
        roleplay([
          item('T01', { passed: false }),
          item('T02', { passed: true }),
        ]),
      ).state,
    ).toBe('failing');
  });

  it('stays shut when a case has no result or never ran', () => {
    expect(
      releaseGate(roleplay([item('T01', { passed: true }), item('T02', null)]))
        .state,
    ).toBe('not_run');
    expect(
      releaseGate(roleplay([item('T01', null)], { ranAt: null })).state,
    ).toBe('not_run');
  });

  it('stays shut when the catalog lists fewer cases than it counts', () => {
    expect(
      releaseGate(roleplay([item('T01', { passed: true })], { cases: 2 }))
        .state,
    ).toBe('not_run');
  });
});
