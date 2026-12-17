import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import {
  canonicalProvider,
  LlmRuntime,
} from 'src/llm/constants/llm-model-registry.constants';
import { LlmModelService } from 'src/llm/service/llm-model.service';
import { sameModel } from 'src/llm/router/openrouter-model';
import { LlmTargetResolverService } from 'src/llm/service/llm-target-resolver.service';

import { ProductHubSettings } from './entity/product-hub-settings.entity';

/**
 * The Hub's models when nobody has picked one (Settings › Models is `{}`). These are the models the
 * Hub ran on before 12-17, kept so an empty setting changes nothing:
 *
 *  - DRAFTER: the interview's question drafters and researchers, the composer's classifier and
 *    agent, capture's "what I understood", the Hub agent, the weekly generator and the old Roadmap
 *    grader.
 *  - CRITIC: the grading judge, a different model from the drafter (ally-ai's
 *    `critic_independence: model`).
 *  - BACKUP: the one retry.
 *
 * Gemini 3 and later reject a custom temperature: none of these calls sends one.
 */
export const HUB_GOOGLE_MODELS = {
  DRAFTER: 'gemini-3-flash-preview',
  CRITIC: 'gemini-2.5-flash',
  BACKUP: 'gemini-2.5-flash',
} as const;

/** A Hub role whose model Settings › Models picks. */
export type HubModelRole = 'drafter' | 'critic' | 'backup';
export const HUB_MODEL_ROLES: readonly HubModelRole[] = [
  'drafter',
  'critic',
  'backup',
];

export type HubModels = Record<HubModelRole, string>;

export const HUB_MODEL_DEFAULTS: HubModels = {
  drafter: HUB_GOOGLE_MODELS.DRAFTER,
  critic: HUB_GOOGLE_MODELS.CRITIC,
  backup: HUB_GOOGLE_MODELS.BACKUP,
};

/**
 * Providers a Hub model may come from. Direct Anthropic is left out: its credits are not topped
 * up, so a Claude pick would fail every call (owner, 12-10, still true after 12-16). 12-17:
 * OpenRouter joins, with any of its catalog models (Claude included, billed to OpenRouter).
 */
export const HUB_MODEL_PROVIDERS: readonly string[] = [
  'gemini',
  'openai',
  'openrouter',
];

export class HubModelRuleError extends Error {}

/** The stored setting, read leniently: only known roles with a non-empty string survive. */
export const storedHubModels = (raw: unknown): Partial<HubModels> => {
  const out: Partial<HubModels> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const role of HUB_MODEL_ROLES) {
    const value = (raw as Record<string, unknown>)[role];
    if (typeof value === 'string' && value.trim()) out[role] = value.trim();
  }
  return out;
};

/** Each role's model: the stored pick, else today's default. */
export const hubModels = (raw: unknown): HubModels => ({
  ...HUB_MODEL_DEFAULTS,
  ...storedHubModels(raw),
});

/**
 * A patch to Settings › Models. `null` or `''` clears a role back to its default. Every model must
 * be one of `choices`; the critic must differ from the drafter (the grader's independence is by
 * model). Returns the new stored value.
 */
export const patchHubModels = (
  before: unknown,
  patch: Record<string, unknown>,
  choices: ReadonlySet<string>,
): Partial<HubModels> => {
  const next: Partial<HubModels> = { ...storedHubModels(before) };
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (!HUB_MODEL_ROLES.includes(key as HubModelRole)) {
      throw new HubModelRuleError(`There is no Hub model called "${key}".`);
    }
    const role = key as HubModelRole;
    if (value === null || value === '') {
      delete next[role];
      continue;
    }
    if (typeof value !== 'string' || !choices.has(value.trim())) {
      throw new HubModelRuleError(
        `Pick the ${role} model from the Language Models list: only active, priced models the Hub can run are offered.`,
      );
    }
    next[role] = value.trim();
  }
  const resolved = hubModels(next);
  // One model reached two ways (`google/gemini-2.5-flash`, `gemini-2.5-flash`) is still one grader.
  if (sameModel(resolved.critic, resolved.drafter)) {
    throw new HubModelRuleError(
      'The critic must be a different model from the drafter, so grading stays independent of writing.',
    );
  }
  return next;
};

export interface HubModelChoice {
  model: string;
  label: string;
  provider: string;
}

/** The model a Hub call runs on, and its one retry (null when there is none to fall back to). */
export interface HubModelPick {
  model: string;
  backup: string | null;
}

/**
 * Which model each Hub call uses, in three layers, the latest winning:
 *
 *  1. the call's code default (`HUB_MODEL_DEFAULTS`, or the call's own when it had one before);
 *  2. the Hub role in Settings › Models, when someone picked one;
 *  3. the Hub prompt's own model in the Skills Store, for that one step.
 *
 * Layer 3 comes from the shared resolver: the role's model is passed as the fallback, never as the
 * call's own, so a prompt's model wins exactly as it does everywhere else.
 */
@Injectable()
export class HubModelsService {
  private readonly logger = new Logger(HubModelsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly resolver: LlmTargetResolverService,
    private readonly catalog: LlmModelService,
  ) {}

  /** The stored picks (only roles someone set). A failed read is `{}`: today's models. */
  async stored(): Promise<Partial<HubModels>> {
    try {
      const row = await this.dataSource
        .getRepository(ProductHubSettings)
        .findOne({ where: { id: 1 } });
      return storedHubModels(row?.models);
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_MODELS] settings read failed, using today's models: ${(e as Error).message}`,
      );
      return {};
    }
  }

  /** Each role's model, defaults filled in. */
  async roles(): Promise<HubModels> {
    return { ...HUB_MODEL_DEFAULTS, ...(await this.stored()) };
  }

  /**
   * The model for one Hub call. `codeDefault` is the call's own default when it differs from its
   * role's (the PRD writer and the opportunity chat ran on gemini-2.5-flash before 12-17); it is
   * used only while the role has no pick. `backup: false` for calls that never retried.
   */
  async pick(options: {
    taskId: string;
    role: HubModelRole;
    promptCode?: string;
    codeDefault?: string;
    backup?: boolean;
  }): Promise<HubModelPick> {
    const stored = await this.stored();
    const roleModel =
      stored[options.role] ??
      options.codeDefault ??
      HUB_MODEL_DEFAULTS[options.role];
    let model = roleModel;
    if (options.promptCode) {
      try {
        const target = await this.resolver.resolve({
          taskId: options.taskId,
          promptCode: options.promptCode,
          fallbackModel: roleModel,
        });
        model = target.model;
      } catch (e) {
        this.logger.warn(
          `[PRODUCT_HUB_MODELS] ${options.taskId}: prompt model read failed, using ${roleModel}: ${(e as Error).message}`,
        );
      }
    }
    const backupModel = stored.backup ?? HUB_MODEL_DEFAULTS.backup;
    return {
      model,
      backup:
        options.backup === false || backupModel === model ? null : backupModel,
    };
  }

  /**
   * The models Settings › Models offers: active in the Language Models catalog, runnable by both
   * ally-be and ally-ai (the Hub calls models from both), from a provider the Hub may use, and
   * priced (the run guard never runs an unpriced model).
   */
  async choices(): Promise<HubModelChoice[]> {
    const [be, ai] = await Promise.all([
      this.catalog.getModels(LlmRuntime.ALLY_BE),
      this.catalog.getModels(LlmRuntime.ALLY_AI),
    ]);
    const inAi = new Set(ai.map((m) => m.model));
    const seen = new Set<string>();
    const out: HubModelChoice[] = [];
    for (const m of be) {
      const provider = canonicalProvider(m.provider);
      if (
        seen.has(m.model) ||
        !inAi.has(m.model) ||
        !HUB_MODEL_PROVIDERS.includes(provider) ||
        !computeCostUsd(m.model, 1_000_000, 0).priced
      ) {
        continue;
      }
      seen.add(m.model);
      out.push({ model: m.model, label: m.label, provider });
    }
    return out;
  }
}

/**
 * `HubModelsService.pick`, or today's model when the service is absent (older specs build the
 * Hub's services by hand without it).
 */
export async function pickHubModel(
  models: HubModelsService | undefined | null,
  options: Parameters<HubModelsService['pick']>[0],
): Promise<HubModelPick> {
  if (models) return models.pick(options);
  const model = options.codeDefault ?? HUB_MODEL_DEFAULTS[options.role];
  return {
    model,
    backup:
      options.backup === false || HUB_MODEL_DEFAULTS.backup === model
        ? null
        : HUB_MODEL_DEFAULTS.backup,
  };
}
