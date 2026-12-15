import { ROUTER_TABLE, ROUTER_VERSION } from './router-table.constants';

/**
 * MESH1: the router table as ally-ai reads it (`ally-ai/app/core/llm/router_table.json`).
 * Only the ally-ai rows, and only what ally-ai's router needs.
 */
export const routerTableForAllyAi = () => ({
  version: ROUTER_VERSION,
  jobs: ROUTER_TABLE.filter((job) => job.runtime === 'ally-ai').map((job) => ({
    id: job.id,
    kind: job.kind,
    task: job.task,
    path: job.path,
    model: job.model,
    fallback_model: job.fallbackModel,
    crisis: Boolean(job.crisis),
    safety: Boolean(job.safety),
    never_fallback: Boolean(job.neverFallback),
    direct_hedge_after_ms: job.directHedgeAfterMs ?? null,
    judge_sample: job.judgeSample,
  })),
});
