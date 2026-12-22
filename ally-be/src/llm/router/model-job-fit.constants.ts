import { BUILDER_MODEL_ALLOWLIST, toOpenRouterModel } from './openrouter-model';
import { PART_JOBS } from './recipe/recipe.types';

/**
 * FX20 B2 (T20-1, M12-2): what a job needs, and which models are known to run it. A builder is
 * offered a model for a part only if no job of that part has **failed** on it, with the server's
 * reason for the rest ("can't run this bot's booking tools"); the router never sends a job to a
 * model that failed it. Before, every allowlisted model was offered for every part: Claude Haiku
 * was listed (and the cheapest) for Knowledge, and every routed agent-step turn failed with
 * "compiled grammar is too large".
 *
 * Add a row from a bench run or a live failure, with its evidence. `untested` is offered (a
 * failure falls back direct, B1) but is a gap the parity spec lists; see FX20-DESIGN-QUESTIONS B2.
 */

/** What a builder-choosable job asks of a model. */
export interface JobNeeds {
  /** The call carries tools or a large action schema (the agent step's step schema). */
  tools: boolean;
  /** The answer must be strict JSON to a schema. */
  strictJson: boolean;
}

export const JOB_NEEDS: Readonly<Record<string, JobNeeds>> = {
  'whatsapp-agent-step': { tools: true, strictJson: true },
  'chatbot-memory-check': { tools: false, strictJson: true },
  'chatbot-conversation-summary': { tools: false, strictJson: true },
  'whatsapp-translate-query': { tools: false, strictJson: true },
  'helper-fact-check': { tools: false, strictJson: true },
  'helper-translate': { tools: false, strictJson: false },
  'helper-tone': { tools: false, strictJson: false },
  'helper-summarise': { tools: false, strictJson: false },
};

/** Why a model can't run a job, as the builder's list shows it. */
export type FitReason = 'large_tool_schema' | 'bad_json';

export type Fit =
  | { status: 'passed'; evidence: string }
  | { status: 'failed'; reason: FitReason; evidence: string }
  | { status: 'untested' };

/** Model (OpenRouter id) -> job -> what is known. A missing pair reads `untested`. */
export const MODEL_JOB_FIT: Readonly<
  Record<string, Readonly<Record<string, Fit>>>
> = {
  'anthropic/claude-haiku-5.5': {
    'whatsapp-agent-step': {
      status: 'failed',
      reason: 'large_tool_schema',
      evidence:
        'T20-1 (20 Dec): every routed turn 400 "compiled grammar is too large… simplify your tool schemas" (14 calls)',
    },
  },
  'openai/gpt-5.4-mini': {
    'whatsapp-agent-step': {
      status: 'passed',
      evidence:
        "Ally's default for the agent step (direct). T20-1's routed JSON failures were OpenRouter serving a provider that ignored response_format: fixed by B3 (require_parameters)",
    },
  },
};

/** What is known about a model on a job. */
export function fitOf(model: string, jobId: string): Fit {
  return (
    MODEL_JOB_FIT[toOpenRouterModel(model)]?.[jobId] ?? { status: 'untested' }
  );
}

/** Why a model can't run this job, or null. */
export function cannotRunJob(model: string, jobId: string): FitReason | null {
  const fit = fitOf(model, jobId);
  return fit.status === 'failed' ? fit.reason : null;
}

/** Why a model can't run any of these jobs (a part's), or null. */
export function cannotRunJobs(
  model: string,
  jobIds: readonly string[],
): FitReason | null {
  for (const id of jobIds) {
    const reason = cannotRunJob(model, id);
    if (reason) return reason;
  }
  return null;
}

/** Every job a builder picks a model for, part by part, for the parity spec. */
export const choosableJobIds = (): string[] => [
  ...new Set(Object.values(PART_JOBS).flat()),
];

/** Allowlisted models x choosable jobs with nothing recorded (the parity spec reports these). */
export function untestedPairs(
  allowlist: readonly string[] = BUILDER_MODEL_ALLOWLIST,
): string[] {
  const out: string[] = [];
  for (const model of allowlist)
    for (const job of choosableJobIds())
      if (fitOf(model, job).status === 'untested')
        out.push(`${model} × ${job}`);
  return out;
}
