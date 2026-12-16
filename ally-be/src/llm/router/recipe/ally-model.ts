import { AI_TASK_REGISTRY } from 'src/llm/constants/ai-task-registry.constants';
import { routerJob } from '../router-table.constants';
import { toOpenRouterModel } from '../openrouter-model';

/**
 * The model Ally runs a job on today, as an OpenRouter id: staff's mapping on Models & routing,
 * else the code's router table, else the AI task registry's default (the code table keeps
 * `model: null` for "today's resolution", which is the registry's default model). Null when the
 * job has no single model (voice, per-voice jobs). Used to name and price "Ally's" model.
 */
export function allyModelFor(
  jobId: string,
  table?: ReadonlyMap<string, { model?: string | null }> | null,
): string | null {
  const mapped = table?.get(jobId)?.model ?? routerJob(jobId)?.model;
  if (mapped) return mapped;
  const task = AI_TASK_REGISTRY.find((t) => t.id === jobId);
  if (!task?.defaultModel || task.provider === 'multiple') return null;
  if (task.defaultModel.startsWith('per-')) return null;
  return toOpenRouterModel(task.defaultModel);
}
