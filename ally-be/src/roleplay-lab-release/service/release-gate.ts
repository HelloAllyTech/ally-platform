import type {
  RoleplayLabRoleplay,
  RoleplayLabTests,
} from 'src/roleplay-lab/type/roleplay-lab.types';
import type { LabBudgetCheck } from './lab-budgets';

/**
 * Why a Lab roleplay can or cannot be sent to counselors right now. Checked
 * all the time: while it is not `ok`, it cannot be sent and counselors cannot
 * start new calls on it (they are told only that it is being updated).
 *
 * - `ok`               everything below passes and staff signed this story version;
 * - `missing`          the worker's catalog no longer has the roleplay;
 * - `no_tests`         the worker could not read its test cases, or it has none;
 * - `not_run`          a case has no result;
 * - `stale`            the results are for older code;
 * - `failing`          one of its own cases (safety or not) failed;
 * - `standard_failing` one of the standard checks every roleplay gets (ING-036) failed;
 * - `no_scorecard`     its release scorecard was never run, or is for older code;
 * - `gap_too_small`    the good listener does not beat every poor player by 25 points;
 * - `over_budget`      its last 10 Lab calls on this version went over a budget;
 * - `unsigned`         no staff sign-off for this story version.
 */
export type ReleaseGateState =
  | 'ok'
  | 'missing'
  | 'no_tests'
  | 'not_run'
  | 'stale'
  | 'failing'
  | 'standard_failing'
  | 'no_scorecard'
  | 'gap_too_small'
  | 'over_budget'
  | 'unsigned';

export interface ReleaseGate {
  ok: boolean;
  state: ReleaseGateState;
  /** For staff, in the Lab: what stops it. Never shown to counselors. */
  message: string;
  passed: number;
  cases: number;
  /** Ids of cases that failed or have no result (`LAB-009-T03`). */
  blocking: string[];
  /** Ids of failing safety cases. */
  failingSafety: string[];
  /** Things staff should know that do not block (too few calls to measure budgets). */
  warnings: string[];
}

/** A valid staff sign-off for the roleplay's current story version, if any. */
export interface GateSignoff {
  storyVersion: string;
  storyFingerprint: string;
}

/** What the gate reads beside the worker's catalog. */
export interface GateExtras {
  /** The latest sign-off for the roleplay's current story version, or null. */
  signoff?: GateSignoff | null;
  /** The budgets measured over its last Lab calls; null when they could not be read. */
  budgets?: LabBudgetCheck | null;
}

const gate = (
  state: ReleaseGateState,
  message: string,
  tests?: RoleplayLabTests | null,
  blocking: string[] = [],
  failingSafety: string[] = [],
  warnings: string[] = [],
): ReleaseGate => ({
  ok: state === 'ok',
  state,
  message,
  passed: tests?.passed ?? 0,
  cases: tests?.cases ?? 0,
  blocking,
  failingSafety,
  warnings,
});

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Whether a sign-off holds for the roleplay as it is now: the same story
 * version (major.minor) **and** the same story fingerprint. A patch version
 * keeps it; a new minor or major version, or a story change that slipped into
 * a patch, needs a new one.
 */
export function signoffHolds(
  roleplay: Pick<RoleplayLabRoleplay, 'story'> | null | undefined,
  signoff: GateSignoff | null | undefined,
): boolean {
  const story = roleplay?.story;
  if (!story || !signoff) return false;
  return (
    signoff.storyVersion === story.version &&
    signoff.storyFingerprint === story.fingerprint
  );
}

/**
 * The automated checks alone (everything but the sign-off): test cases,
 * standard checks, the skill gap and the budgets. Staff may sign off once
 * these pass.
 */
export function automatedGate(
  roleplay: RoleplayLabRoleplay | null | undefined,
  budgets?: LabBudgetCheck | null,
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
  const failingOwn = failing.filter((i) => !i.standard);
  const failingStandard = failing.filter((i) => i.standard);
  const failingSafety = failing.filter((i) => i.safety).map((i) => i.id);
  const failingIds = [...failing.map((i) => i.id), ...notRun];
  if (!tests.ranAt || notRun.length === items.length) {
    return gate('not_run', 'Its test cases have not been run.', tests, notRun);
  }
  if (!tests.current) {
    return gate(
      'stale',
      'Its test results are for older code: run the cases again.',
      tests,
      failingIds,
      failingSafety,
    );
  }
  if (failingOwn.length) {
    return gate(
      'failing',
      `${plural(failingOwn.length, 'test case')} failing${
        failingSafety.length ? `, ${failingSafety.length} of them safety` : ''
      }.`,
      tests,
      failingIds,
      failingSafety,
    );
  }
  if (failingStandard.length) {
    return gate(
      'standard_failing',
      `${plural(failingStandard.length, 'standard check')} failing: ${failingStandard
        .map((i) => i.title)
        .join('; ')}.`,
      tests,
      failingIds,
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
  const card = roleplay.scorecard;
  if (!card) {
    return gate(
      'no_scorecard',
      'Its release scorecard has not been run: run the skill-gap check.',
      tests,
    );
  }
  if (!card.current) {
    return gate(
      'no_scorecard',
      'Its release scorecard is for older code: run the skill-gap check again.',
      tests,
    );
  }
  if (!card.passed) {
    const closest = card.players.find((p) => p.player === card.closest);
    return gate(
      'gap_too_small',
      card.gap === null
        ? 'The skill-gap check did not finish: run it again.'
        : `The good listener beats ${closest?.name ?? 'a poor player'} by ${
            card.gap
          } points; it needs ${card.gapNeeded}.`,
      tests,
    );
  }
  const warnings: string[] = [];
  if (budgets && budgets.over.length) {
    return gate(
      'over_budget',
      `Over budget across its last ${budgets.calls} Lab calls: ${budgets.over.join('; ')}.`,
      tests,
      [],
      [],
    );
  }
  if (!budgets) {
    warnings.push('Its budgets could not be measured just now.');
  } else if (!budgets.measured) {
    warnings.push(
      `Budgets are measured over the last ${budgets.needed} Lab calls on this version; it has ${budgets.calls} so far.`,
    );
  }
  return gate('ok', 'Every automated check passes.', tests, [], [], warnings);
}

/**
 * The release gate: a roleplay may be sent, and new plays may start, only
 * while every automated check passes (test cases, standard checks, the skill
 * gap, budgets) and staff signed off its current story version.
 */
export function releaseGate(
  roleplay: RoleplayLabRoleplay | null | undefined,
  extras: GateExtras = {},
): ReleaseGate {
  const automated = automatedGate(roleplay, extras.budgets);
  if (!automated.ok) return automated;
  if (!signoffHolds(roleplay, extras.signoff)) {
    const story = roleplay?.story;
    return {
      ...automated,
      ok: false,
      state: 'unsigned',
      message: story
        ? `Every automated check passes; it needs a staff sign-off for version ${story.version}.`
        : 'It needs a staff sign-off, and the worker did not say which story version it runs.',
    };
  }
  return {
    ...automated,
    message: 'Every check passes and staff signed off this version.',
  };
}
