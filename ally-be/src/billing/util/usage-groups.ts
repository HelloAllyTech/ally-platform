import { routerJob } from 'src/llm/router/router-table.constants';
import { routerStage } from 'src/llm/router/router-stages';
import { ALLY_PAID_USAGE_KINDS, UsageKind } from '../enum/billing.enum';

/**
 * MESH2: what a builder sees spend grouped by (MESH2-STEP0 §2, decision 3). Never a model or a job
 * name. Voice notes and embeddings come from credits like WhatsApp fees, as "Voice and search".
 */
export const USAGE_GROUPS = [
  'answering',
  'safety',
  'translation',
  'building',
  'knowledge',
  'testing',
  'whatsapp',
  'voice_and_search',
] as const;
export type UsageGroup = (typeof USAGE_GROUPS)[number];

/** Model jobs never shown or charged to a builder (Ally's own checks). */
const ALLY_ONLY_JOBS = new Set(['model-call-judge', 'copilot-eval-judge']);

const BY_KIND: Partial<Record<string, UsageGroup>> = {
  [UsageKind.CRISIS_CHECK]: 'safety',
  [UsageKind.CRISIS_CHECK_BLOCKED]: 'safety',
  [UsageKind.WHATSAPP]: 'whatsapp',
  [UsageKind.VOICE_NOTE]: 'voice_and_search',
  [UsageKind.INDEXING]: 'knowledge',
  [UsageKind.SITE_READING]: 'knowledge',
  [UsageKind.DOCUMENT_READING]: 'knowledge',
  [UsageKind.SETUP]: 'building',
  [UsageKind.CHANGE_BY_CHAT]: 'building',
  [UsageKind.INSTRUCTIONS]: 'building',
  [UsageKind.CHECKUP]: 'testing',
  [UsageKind.JUDGE]: 'testing',
  [UsageKind.TRY_IT]: 'testing',
};

/** The group for one usage event (its kind and task), or null for Ally-paid work. */
export function usageGroupOf(
  kind: string,
  task: string | null | undefined,
): UsageGroup | null {
  if (ALLY_PAID_USAGE_KINDS.has(kind)) return null;
  if (task && ALLY_ONLY_JOBS.has(task)) return null;
  const job = routerJob(task ?? null);
  if (job) {
    if (job.kind !== 'completion') return 'voice_and_search';
    if (job.crisis || job.safety) return 'safety';
    if (job.id === 'whatsapp-translate-query') return 'translation';
    if (job.id.startsWith('knowledge-')) return 'knowledge';
    const stage = routerStage(job.id);
    if (stage === 'building') return 'building';
    if (stage === 'testing') return 'testing';
  }
  if (
    kind === UsageKind.CRISIS_CHECK ||
    kind === UsageKind.CRISIS_CHECK_BLOCKED
  )
    return 'safety';
  if (job) return 'answering';
  return BY_KIND[kind] ?? 'answering';
}
