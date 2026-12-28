import { AI_TASK_REGISTRY } from '../constants/ai-task-registry.constants';
import {
  daysToRetirement,
  retiresOn,
} from '../constants/model-retirement.constants';
import {
  modelFor,
  MODEL_TIERS,
} from 'src/assistant-copilot/config/lever-presets';
import { allyModelFor } from './recipe/ally-model';
import { EMBEDDING_MODELS } from './recipe/recipe.types';
import {
  PLATFORM_SAFETY_JOBS,
  safetyAllyModel,
} from './recipe/safety-catalogue';
import { BUILDER_MODEL_ALLOWLIST, bareModelId } from './openrouter-model';
import { ROUTER_TABLE } from './router-table.constants';

/**
 * FX20 H (T20-22): every model Good Bots may run, and where, as one list. The hourly retirement
 * check adds what only the database knows (staff mappings, bots' recipes, the call log); the CI
 * guard reads the code's part. Both judge it with the same catalogue (`MODEL_RETIREMENTS`).
 */
export interface ModelUse {
  /** Our bare id (`gpt-4o-mini`). */
  model: string;
  /** Where it is used: `job output-screen (safety)`, `builder allowlist`, `bot <id> part …`. */
  where: string;
  /** A safety model, a crisis job or a job default: what CI refuses within 30 days. */
  kind: 'job_default' | 'safety' | 'allowlist' | 'recipe' | 'seen';
}

const add = (
  out: ModelUse[],
  model: string | null | undefined,
  where: string,
  kind: ModelUse['kind'],
) => {
  const id = String(model ?? '').trim();
  if (!id) return;
  out.push({ model: bareModelId(id), where, kind });
};

/** The code's own uses: job defaults, safety models, the allowlist, the recipe's fixed models. */
export function codeModelUses(): ModelUse[] {
  const out: ModelUse[] = [];
  for (const job of ROUTER_TABLE) {
    const safety = !!(job.crisis || job.safety);
    // A safety job's catalogue model wins on every route; else the job's model as Ally runs it.
    const model = (safety && safetyAllyModel(job.id)) || allyModelFor(job.id);
    add(
      out,
      model,
      `job ${job.id}${safety ? ' (safety)' : ''}`,
      safety ? 'safety' : 'job_default',
    );
    if (job.fallbackModel) {
      add(out, job.fallbackModel, `job ${job.id} fallback`, 'job_default');
    }
  }
  for (const p of PLATFORM_SAFETY_JOBS) {
    const row = AI_TASK_REGISTRY.find((t) => t.id === p.job);
    add(
      out,
      p.allyModel ?? row?.defaultModel,
      `job ${p.job} (safety)`,
      'safety',
    );
  }
  for (const model of BUILDER_MODEL_ALLOWLIST) {
    add(out, model, 'builder allowlist', 'allowlist');
  }
  for (const model of EMBEDDING_MODELS) {
    add(out, model, 'recipe embedding choice', 'recipe');
  }
  for (const tier of MODEL_TIERS) {
    add(out, modelFor(tier)?.model, `model level ${tier}`, 'recipe');
  }
  return out;
}

export interface RetirementFinding {
  model: string;
  retiresOn: string;
  /** Days left (negative once past). */
  daysLeft: number;
  where: string[];
  kinds: ModelUse['kind'][];
}

/** The uses whose model retires within `days` of `today`, one finding per model, soonest first. */
export function assessRetirements(
  uses: readonly ModelUse[],
  today: Date,
  days: number,
): RetirementFinding[] {
  const byModel = new Map<string, RetirementFinding>();
  for (const use of uses) {
    const left = daysToRetirement(use.model, today);
    if (left === null || left > days) continue;
    const found = byModel.get(use.model) ?? {
      model: use.model,
      retiresOn: retiresOn(use.model)!,
      daysLeft: left,
      where: [],
      kinds: [],
    };
    if (!found.where.includes(use.where)) found.where.push(use.where);
    if (!found.kinds.includes(use.kind)) found.kinds.push(use.kind);
    byModel.set(use.model, found);
  }
  return [...byModel.values()].sort((a, b) => a.daysLeft - b.daysLeft);
}

/** One line per finding for the alert: names jobs and bots, never what anyone said. */
export function describeRetirement(f: RetirementFinding): string {
  const where =
    f.where.slice(0, 10).join(', ') + (f.where.length > 10 ? ', …' : '');
  return f.daysLeft < 0
    ? `${f.model} retired on ${f.retiresOn} and is still used by ${where}`
    : `${f.model} retires on ${f.retiresOn} (${f.daysLeft} days): used by ${where}`;
}
