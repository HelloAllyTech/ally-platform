import type {
  RoleplayLabRoleplay,
  RoleplayLabTestCase,
} from 'src/roleplay-lab/type/roleplay-lab.types';
import { releaseGate } from '../service/release-gate';

const item = (
  id: string,
  result: { passed: boolean } | null,
  safety = false,
): RoleplayLabTestCase =>
  ({
    id,
    title: id,
    safety,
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
  }) as unknown as RoleplayLabRoleplay;

describe('releaseGate', () => {
  it('opens only when every case passes on the current code', () => {
    const gate = releaseGate(
      roleplay([
        item('T01', { passed: true }),
        item('T02', { passed: true }, true),
      ]),
    );
    expect(gate).toMatchObject({ ok: true, state: 'ok', passed: 2, cases: 2 });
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
