import { AsyncLocalStorage } from 'async_hooks';
import { OPENROUTER_AUTO } from './openrouter-model';
import { PrivacyLevel } from './router.types';

/**
 * MESH1 test bench: how the bench asks the router to reach the jobs it measures, for one run.
 *
 * Set only by `ModelBenchService` around a bench run (Good Bots admin → Models & routing → Test
 * bench, system access). Live traffic never sets it. Inside it, the jobs named go the bench's
 * way whatever `MODEL_ROUTER_ENABLED` and the job list say; every other job (the judges that grade
 * the run, for one) takes its usual path. It changes how a call is reached, never a mapping.
 */
export interface BenchRoute {
  runId: string;
  route: 'direct' | 'openrouter';
  /** The level the bench measures at; the bench bot's own level is ignored. */
  privacy: PrivacyLevel;
  /**
   * `openrouter/auto` (bench only), one model for a per-model route (MESH5), or null for each
   * job's usual model.
   */
  model: typeof OPENROUTER_AUTO | string | null;
  /** Router-table job ids the bench measures. */
  jobs: ReadonlySet<string>;
}

const storage = new AsyncLocalStorage<BenchRoute>();

/** The bench route for the current call, if a bench run is measuring it. */
export const currentBenchRoute = (): BenchRoute | undefined =>
  storage.getStore();

/** The bench route for this job, when the current bench run measures it. */
export const benchRouteFor = (jobId: string): BenchRoute | undefined => {
  const bench = storage.getStore();
  return bench?.jobs.has(jobId) ? bench : undefined;
};

export const withBenchRoute = <T>(bench: BenchRoute, fn: () => T): T =>
  storage.run(bench, fn);
