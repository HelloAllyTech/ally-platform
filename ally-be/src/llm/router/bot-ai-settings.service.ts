import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AI_SETTINGS_COPY } from 'src/billing/constants/wallet.copy';
import { BillingAuditService } from 'src/billing/service/billing-audit.service';
import { UsageGroup, usageGroupOf } from 'src/billing/util/usage-groups';
import {
  asModelChoice,
  ModelRouterSettingsService,
  ownAllowlist,
} from './model-router-settings.service';
import {
  BUILDER_MODEL_ALLOWLIST,
  isAllowedOwnModel,
  toOpenRouterModel,
} from './openrouter-model';
import { asPrivacyLevel, defaultPrivacyForPack } from './privacy';
import { builderMayChoose, ROUTER_TABLE } from './router-table.constants';
import { ModelChoice, PrivacyLevel } from './router.types';
import { recipeEnabled } from './recipe/recipe-switch';
import { allyModelFor } from './recipe/ally-model';
import { jobsForPart, parseRecipe, Recipe } from './recipe/recipe.types';

/** A group of jobs a builder may pick one model for. Never crisis or safety. */
export interface ChoosableGroup {
  group: UsageGroup;
  jobs: string[];
}

/** The job groups "Choose my own" lists: builder-choosable completion jobs on OpenRouter. */
export const CHOOSABLE_GROUPS: ChoosableGroup[] = (() => {
  const groups = new Map<UsageGroup, string[]>();
  for (const job of ROUTER_TABLE) {
    if (job.path !== 'openrouter' || !builderMayChoose(job)) continue;
    const group = usageGroupOf('', job.id);
    if (!group || group === 'safety') continue;
    groups.set(group, [...(groups.get(group) ?? []), job.id]);
  }
  return [...groups.entries()].map(([group, jobs]) => ({ group, jobs }));
})();

export interface BotAiSettingsView {
  privacy: PrivacyLevel;
  /** What the bot's safety pack starts it at ("Mental health bots start at Strict"). */
  packDefault: PrivacyLevel;
  safetyPack: string | null;
  modelChoice: {
    mode: 'standard' | 'own';
    /** The model picked per group (OpenRouter id); a group left out uses Ally's. */
    groups: Partial<Record<UsageGroup, string>>;
    /**
     * MESH3-FX C: where models are set. `parts` while the recipe is on: each part's AI and cost
     * block is the one home of its model, these groups are worked out from the parts, and a
     * write here is refused.
     */
    setBy: 'groups' | 'parts';
  };
  groups: ChoosableGroup[];
  /** The models this bot may use: Ally's list, narrowed by the account's own list. */
  models: string[];
  /**
   * MESH3-FX E (M3-8, M12-14): the model that answers most messages, the one the card's "about
   * $x a reply" is priced on: the one picked for answering, else Ally's. Never a guess from the
   * list (the card used to price the list's first, cheapest model).
   */
  answeringModel: string | null;
}

export interface BotAiSettingsInput {
  privacyLevel?: PrivacyLevel;
  /** Required with `open`: the builder ticked the plain warning. */
  acceptOpenWarning?: boolean;
  modelChoice?: {
    mode: 'standard' | 'own';
    groups?: Partial<Record<string, string | null>>;
  };
}

/** MESH2: the model picked per group, from the stored model per job. */
function groupsFromChoice(
  choice: ModelChoice,
): Partial<Record<UsageGroup, string>> {
  const groups: Partial<Record<UsageGroup, string>> = {};
  if (choice.mode !== 'own') return groups;
  for (const { group, jobs } of CHOOSABLE_GROUPS) {
    const picked = jobs.map((job) => choice.jobs?.[job]).find(Boolean);
    if (picked) groups[group] = toOpenRouterModel(picked);
  }
  return groups;
}

/**
 * MESH3-FX C: the groups worked out from the recipe's parts while it is on. A group shows the
 * model of the first part that routes one of its jobs, else what MESH2 stored for that job (the
 * part's "bot default"), so the card and the parts never disagree.
 */
export function groupsFromParts(
  recipe: Recipe,
  choice: ModelChoice,
): Partial<Record<UsageGroup, string>> {
  const fallback = groupsFromChoice(choice);
  const groups: Partial<Record<UsageGroup, string>> = {};
  for (const { group, jobs } of CHOOSABLE_GROUPS) {
    const part = Object.entries(recipe.parts).find(
      ([ref, setting]) =>
        setting?.model && jobsForPart(ref).some((job) => jobs.includes(job)),
    );
    const model = part?.[1]?.model ?? fallback[group];
    if (model) groups[group] = toOpenRouterModel(model);
  }
  return groups;
}

/**
 * MESH2: a bot's privacy level and model choice, set by its builder (MESH1 stored both with no
 * builder screen). Safety and crisis jobs are never choosable: they keep Ally's models. The
 * router's cache for the bot is cleared on every change.
 */
@Injectable()
export class BotAiSettingsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: ModelRouterSettingsService,
    @Optional() private readonly audit?: BillingAuditService,
  ) {}

  async view(chatbotId: string): Promise<BotAiSettingsView> {
    const [row] = await this.dataSource.query(
      `SELECT privacy_level, model_choice, safety_pack, recipe FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const choice = asModelChoice(row?.model_choice);
    const byParts = recipeEnabled();
    const groups = byParts
      ? groupsFromParts(parseRecipe(row?.recipe), choice)
      : groupsFromChoice(choice);
    const mode = byParts
      ? Object.keys(groups).length
        ? 'own'
        : 'standard'
      : choice.mode;
    return {
      privacy: asPrivacyLevel(row?.privacy_level),
      packDefault: defaultPrivacyForPack(row?.safety_pack ?? null),
      safetyPack: row?.safety_pack ?? null,
      modelChoice: { mode, groups, setBy: byParts ? 'parts' : 'groups' },
      groups: CHOOSABLE_GROUPS,
      models: [...(await this.allowedModels(chatbotId))],
      answeringModel: await this.answeringModel(groups),
    };
  }

  async set(
    chatbotId: string,
    input: BotAiSettingsInput,
    userId: number,
  ): Promise<BotAiSettingsView> {
    const before = await this.view(chatbotId);
    const changes: string[] = [];
    const params: unknown[] = [chatbotId];
    if (input.privacyLevel !== undefined) {
      const level = input.privacyLevel;
      if (!Object.values(PrivacyLevel).includes(level)) {
        throw new BadRequestException(AI_SETTINGS_COPY.choosePrivacy);
      }
      if (level === PrivacyLevel.OPEN && input.acceptOpenWarning !== true) {
        throw new BadRequestException({
          errorCode: 'open_warning_required',
          message: AI_SETTINGS_COPY.openWarning,
        });
      }
      params.push(level);
      changes.push(`privacy_level = $${params.length}`);
    }
    if (input.modelChoice !== undefined && recipeEnabled()) {
      throw new BadRequestException({
        errorCode: 'models_set_per_part',
        message: AI_SETTINGS_COPY.modelsPerPart,
      });
    }
    if (input.modelChoice !== undefined) {
      const choice = await this.toChoice(chatbotId, input.modelChoice);
      params.push(JSON.stringify(choice));
      changes.push(`model_choice = $${params.length}::jsonb`);
    }
    if (!changes.length) return before;
    await this.dataSource.query(
      `UPDATE chatbots SET ${changes.join(', ')} WHERE id = $1`,
      params,
    );
    this.settings.forget(chatbotId);
    const after = await this.view(chatbotId);
    await this.audit?.record({
      subjectType: 'chatbot',
      subjectId: chatbotId,
      action: 'ai_settings',
      before: { privacy: before.privacy, modelChoice: before.modelChoice },
      after: { privacy: after.privacy, modelChoice: after.modelChoice },
      note: 'Builder changed AI settings',
      actorUserId: userId,
    });
    return after;
  }

  /** The stored shape (a model per job id) from a model per group; refuses anything not allowed. */
  private async toChoice(
    chatbotId: string,
    input: NonNullable<BotAiSettingsInput['modelChoice']>,
  ): Promise<ModelChoice> {
    if (input.mode === 'standard') return { mode: 'standard' };
    if (input.mode !== 'own') {
      throw new BadRequestException(AI_SETTINGS_COPY.chooseMode);
    }
    const allowed = await this.allowedModels(chatbotId);
    const jobs: Record<string, string> = {};
    for (const [group, model] of Object.entries(input.groups ?? {})) {
      if (!model) continue;
      const entry = CHOOSABLE_GROUPS.find((g) => g.group === group);
      if (!entry) {
        throw new BadRequestException(AI_SETTINGS_COPY.notChoosable);
      }
      const id = toOpenRouterModel(model);
      if (!isAllowedOwnModel(id, allowed)) {
        throw new BadRequestException(AI_SETTINGS_COPY.modelNotAllowed);
      }
      for (const job of entry.jobs) jobs[job] = id;
    }
    return { mode: 'own', jobs };
  }

  private async answeringModel(
    groups: Partial<Record<UsageGroup, string>>,
  ): Promise<string | null> {
    if (groups.answering) return groups.answering;
    const job = CHOOSABLE_GROUPS.find((g) => g.group === 'answering')?.jobs[0];
    if (!job) return null;
    const state = await this.settings.routing().catch(() => null);
    return allyModelFor(job, state?.table);
  }

  private async allowedModels(chatbotId: string): Promise<readonly string[]> {
    const state = await this.settings.routing().catch(() => null);
    const own = await this.settings.ownKeyFor(chatbotId).catch(() => null);
    return (
      ownAllowlist(state?.allowlist ?? BUILDER_MODEL_ALLOWLIST, own) ??
      BUILDER_MODEL_ALLOWLIST
    );
  }
}
