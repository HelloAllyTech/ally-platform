/**
 * AF2 Part C: the verify loop's three model roles (chunk-af2 §3 AF2-V 1). The orchestrator plans
 * and fixes, the judge rates conversations, the simulator plays people. The judge is always from a
 * different family than the orchestrator, so a model never grades its own family's work.
 *
 * The defaults hold UNTIL STOP 2: the model bench on OpenRouter picks each role, and the pick is
 * set with the env overrides below (or here, in the PR that follows Stop 2).
 */

export type VerifyRole = 'orchestrator' | 'judge' | 'simulator';

export interface VerifyModel {
  provider: string;
  model: string;
}

/**
 * Picked at Stop 2 (23 Dec 2026, OpenRouter bench): orchestrator gpt-6.1-terra (19/20 yardstick
 * cases), judge Gemini 3.7 Flash through OpenRouter (another family; 93% on the checkable labels),
 * simulator gpt-6-luna (18/20 turns passed the code checks).
 */
export const VERIFY_MODEL_DEFAULTS: Readonly<Record<VerifyRole, VerifyModel>> =
  {
    orchestrator: { provider: 'openai', model: 'gpt-6.1-terra' },
    judge: { provider: 'openrouter', model: 'google/gemini-3.7-flash' },
    simulator: { provider: 'openai', model: 'gpt-6-luna' },
  };

const ENV: Readonly<Record<VerifyRole, string>> = {
  orchestrator: 'COPILOT_VERIFY_ORCHESTRATOR',
  judge: 'COPILOT_VERIFY_JUDGE',
  simulator: 'COPILOT_VERIFY_SIMULATOR',
};

/**
 * A model's family, for the different-family rule: the vendor, read from an OpenRouter id's prefix
 * (`google/gemini-…`) or the direct provider (`gemini` and `google` are one family).
 */
export function familyOf(m: VerifyModel): string {
  const vendor = m.model.includes('/') ? m.model.split('/')[0] : m.provider;
  const v = vendor.toLowerCase();
  if (v === 'gemini' || v === 'google' || v === 'vertex') return 'google';
  if (v === 'openai' || v === 'azure') return 'openai';
  if (v === 'anthropic' || v === 'claude') return 'anthropic';
  return v;
}

/** `<ENV>_PROVIDER` and `<ENV>_MODEL` win over the default; both or neither. */
export function verifyModel(
  role: VerifyRole,
  env: NodeJS.ProcessEnv = process.env,
): VerifyModel {
  const provider = env[`${ENV[role]}_PROVIDER`]?.trim();
  const model = env[`${ENV[role]}_MODEL`]?.trim();
  return provider && model ? { provider, model } : VERIFY_MODEL_DEFAULTS[role];
}

/**
 * The judge, refused when it is the orchestrator's family (chunk-af2: "a different family from
 * the orchestrator"). A wrong env setting fails loudly instead of judging its own work.
 */
export function verifyJudgeModel(
  env: NodeJS.ProcessEnv = process.env,
): VerifyModel {
  const judge = verifyModel('judge', env);
  const orchestrator = verifyModel('orchestrator', env);
  if (familyOf(judge) === familyOf(orchestrator)) {
    throw new Error(
      `verify: the judge (${judge.model}) must not be the orchestrator's family (${familyOf(orchestrator)})`,
    );
  }
  return judge;
}
