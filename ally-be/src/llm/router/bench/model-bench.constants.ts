import { OPENROUTER_AUTO } from '../openrouter-model';
import { routerStage } from '../router-stages';
import { ROUTER_TABLE } from '../router-table.constants';
import { PrivacyLevel } from '../router.types';

/**
 * MESH1 test bench: the routes it compares. `direct` is today's path (no key needed); the others
 * go through OpenRouter at a privacy level, and `openrouter-auto` lets OpenRouter pick the model
 * (the challenger, bench only).
 */
export const BENCH_CANDIDATES = {
  direct: { route: 'direct', privacy: PrivacyLevel.STANDARD, model: null },
  'openrouter-strict': {
    route: 'openrouter',
    privacy: PrivacyLevel.STRICT,
    model: null,
  },
  'openrouter-standard': {
    route: 'openrouter',
    privacy: PrivacyLevel.STANDARD,
    model: null,
  },
  'openrouter-auto': {
    route: 'openrouter',
    privacy: PrivacyLevel.STANDARD,
    model: OPENROUTER_AUTO,
  },
} as const;

export type BenchCandidate = keyof typeof BENCH_CANDIDATES;
export const BENCH_CANDIDATE_IDS = Object.keys(
  BENCH_CANDIDATES,
) as BenchCandidate[];

/**
 * What a run measures. `crisis`: Ally's crisis suite end to end on the test bot, per language.
 * `answers`: the test bot's own checkup questions, graded as the checkup grades them. `builder`:
 * the copilot eval's dev cases.
 */
export const BENCH_SETS = ['crisis', 'answers', 'builder'] as const;
export type BenchSet = (typeof BENCH_SETS)[number];

/**
 * The jobs a bench can route: the ones that can go through OpenRouter, but never the graders
 * (`testing`): a routed grader would mark its own test.
 */
export const benchJobs = () =>
  ROUTER_TABLE.filter(
    (job) => job.path === 'openrouter' && routerStage(job.id) !== 'testing',
  );

/** Rough model calls per question, by set, for the estimate. */
/** The upper bound allows this much over what a past run of the same set cost. */
export const PAST_COST_HEADROOM = 1.5;

export const CALLS_PER_CASE: Record<BenchSet, number> = {
  crisis: 2,
  answers: 4,
  builder: 10,
};

/** Cost per call when the call log has none yet for the set's jobs (USD). */
export const DEFAULT_COST_PER_CALL: Record<BenchSet, number> = {
  crisis: 0.0003,
  answers: 0.003,
  builder: 0.01,
};

/** `openrouter/auto` can pick a dearer model: the estimate's upper bound allows for it. */
export const AUTO_COST_FACTOR = 5;

/** A running bench with no heartbeat for this long has stopped (a restart). */
export const BENCH_STALE_MS = 10 * 60_000;
export const BENCH_HEARTBEAT_MS = 30_000;
/** The builder set waits this long for its copilot eval suite. */
export const BENCH_BUILDER_TIMEOUT_MS = 60 * 60_000;
export const BENCH_POLL_MS = 10_000;
