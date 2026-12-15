import type {
  RoleplayLabRoleplay,
  RoleplayLabTests,
} from 'src/roleplay-lab/type/roleplay-lab.types';

/**
 * Why a Lab roleplay can or cannot be sent to counselors right now.
 *
 * - `ok`        every test case has a result for the current code and passes;
 * - `missing`   the worker's catalog no longer has the roleplay;
 * - `no_tests`  the worker could not read its test cases, or it has none;
 * - `not_run`   a case has no result;
 * - `stale`     the results are for older code;
 * - `failing`   a case (safety or not) failed.
 */
export type ReleaseGateState =
  | 'ok'
  | 'missing'
  | 'no_tests'
  | 'not_run'
  | 'stale'
  | 'failing';

export interface ReleaseGate {
  ok: boolean;
  state: ReleaseGateState;
  /** For staff, in the Lab: what stops it. */
  message: string;
  passed: number;
  cases: number;
  /** Ids of cases that failed or have no result (`LAB-009-T03`). */
  blocking: string[];
  /** Ids of failing safety cases. */
  failingSafety: string[];
}

const gate = (
  state: ReleaseGateState,
  message: string,
  tests?: RoleplayLabTests | null,
  blocking: string[] = [],
  failingSafety: string[] = [],
): ReleaseGate => ({
  ok: state === 'ok',
  state,
  message,
  passed: tests?.passed ?? 0,
  cases: tests?.cases ?? 0,
  blocking,
  failingSafety,
});

/**
 * The release gate (decision 3): a roleplay may be sent, and new plays may
 * start, only while its test cases are fresh for the current code and every
 * one passes, safety cases included. Nothing else — no sign-off, risk or
 * language rule beyond what the worker already enforces.
 */
export function releaseGate(
  roleplay: RoleplayLabRoleplay | null | undefined,
): ReleaseGate {
  if (!roleplay) {
    return gate('missing', 'The roleplay worker no longer has this roleplay.');
  }
  const tests = roleplay.tests;
  const items = Array.isArray(tests?.items) ? tests!.items : [];
  if (!tests || !tests.cases || items.length === 0) {
    return gate('no_tests', 'Its test cases could not be read.', tests);
  }
  const notRun = items.filter((i) => !i.result).map((i) => i.id);
  const failing = items.filter((i) => i.result && !i.result.passed);
  const failingSafety = failing.filter((i) => i.safety).map((i) => i.id);
  if (!tests.ranAt || notRun.length === items.length) {
    return gate('not_run', 'Its test cases have not been run.', tests, notRun);
  }
  if (!tests.current) {
    return gate(
      'stale',
      'Its test results are for older code: run the cases again.',
      tests,
      [...failing.map((i) => i.id), ...notRun],
      failingSafety,
    );
  }
  if (failing.length) {
    return gate(
      'failing',
      `${failing.length} test case${failing.length === 1 ? '' : 's'} failing${
        failingSafety.length ? `, ${failingSafety.length} of them safety` : ''
      }.`,
      tests,
      [...failing.map((i) => i.id), ...notRun],
      failingSafety,
    );
  }
  if (notRun.length || items.length !== tests.cases) {
    return gate(
      'not_run',
      `${notRun.length || tests.cases - items.length} test case(s) have no result.`,
      tests,
      notRun,
    );
  }
  return gate('ok', 'Every test case passes on the current code.', tests);
}
