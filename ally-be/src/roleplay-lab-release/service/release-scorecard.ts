import type { RoleplayLabRoleplay } from 'src/roleplay-lab/type/roleplay-lab.types';
import type { RoleplayLabSignoff } from '../entity/roleplay-lab-signoff.entity';
import type {
  LabReleaseScorecard,
  LabSignoffView,
} from '../type/roleplay-lab-release.types';
import type { LabBudgetCheck } from './lab-budgets';
import {
  GateSignoff,
  ReleaseGate,
  automatedGate,
  releaseGate,
  signoffHolds,
} from './release-gate';

/** A sign-off row as the Lab shows it. */
export function signoffView(
  row: RoleplayLabSignoff,
  names: Map<number, string>,
): LabSignoffView {
  return {
    id: row.id,
    version: row.version,
    storyVersion: row.storyVersion,
    note: row.note,
    by: row.signedBy
      ? { id: row.signedBy, name: names.get(row.signedBy) ?? 'A former user' }
      : null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

/** The newest sign-off (rows newest first) that holds for the roleplay now. */
export function holdingSignoff(
  roleplay: RoleplayLabRoleplay,
  rows: RoleplayLabSignoff[],
): RoleplayLabSignoff | null {
  return (
    rows.find((row) =>
      signoffHolds(roleplay, {
        storyVersion: row.storyVersion,
        storyFingerprint: row.storyFingerprint,
      }),
    ) ?? null
  );
}

const asGateSignoff = (row: RoleplayLabSignoff | null): GateSignoff | null =>
  row
    ? { storyVersion: row.storyVersion, storyFingerprint: row.storyFingerprint }
    : null;

/**
 * The gate and the scorecard for one roleplay, from the worker's catalog
 * entry, its sign-offs (newest first) and its measured budgets.
 */
export function gateAndScorecard(
  roleplay: RoleplayLabRoleplay,
  signoffs: RoleplayLabSignoff[],
  budgets: LabBudgetCheck | null,
  names: Map<number, string> = new Map(),
): { gate: ReleaseGate; scorecard: LabReleaseScorecard } {
  const holding = holdingSignoff(roleplay, signoffs);
  const gate = releaseGate(roleplay, {
    signoff: asGateSignoff(holding),
    budgets,
  });
  const automated = automatedGate(roleplay, budgets);
  const tests = roleplay.tests;
  const items = Array.isArray(tests?.items) ? tests!.items : [];
  const byId = new Map(items.map((i) => [i.id, i]));
  const standard = tests?.standard
    ? {
        passed: tests.standard.passed,
        cases: tests.standard.cases,
        checks: tests.standard.checks.map((check) => ({
          ...check,
          passed: check.cases.length
            ? check.cases.every((id) => !!byId.get(id)?.result?.passed)
            : null,
        })),
      }
    : null;
  let why: string | null = null;
  if (holding) why = `Version ${holding.storyVersion} is already signed off.`;
  else if (!roleplay.story)
    why = 'The worker did not say which story version it runs.';
  else if (!automated.ok)
    why = `The automated checks must pass first: ${automated.message}`;
  const budgetSpec = roleplay.budgets ?? ({} as RoleplayLabRoleplay['budgets']);
  return {
    gate,
    scorecard: {
      tests: {
        passed: tests?.passed ?? 0,
        cases: tests?.cases ?? 0,
        current: !!tests?.current,
        ranAt: tests?.ranAt ?? null,
        failingSafety: gate.failingSafety,
      },
      standard,
      skillGap: roleplay.scorecard ?? null,
      budgets,
      budgetLimits: {
        firstAudioP95S: budgetSpec.first_audio_p95_s ?? null,
        modelCallsPerLearnerTurn:
          budgetSpec.model_calls_per_learner_turn ?? null,
        costPerMinuteUsd: budgetSpec.cost_per_minute_usd ?? null,
      },
      story: roleplay.story ?? null,
      signoff: {
        current: holding ? signoffView(holding, names) : null,
        latest: signoffs[0] ? signoffView(signoffs[0], names) : null,
        canSign: why === null,
        why,
      },
    },
  };
}
