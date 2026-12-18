import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { GlobalSettingsRepository } from 'src/settings/repository/global-settings.repository';
import { LoggerService } from 'src/logger/logger.service';
import { StrictProvider, strictProvidersFrom } from './model-router-check.util';
import { ModelRouterConfigService } from './model-router-config.service';
import { ModelRouterKeyService } from './model-router-key.service';
import { asPrivacyLevel } from './privacy';
import { walletEnabled } from 'src/billing/service/spend-caps';
import { BUILDER_MODEL_ALLOWLIST } from './openrouter-model';
import type { RouteDecision } from './route-decision';
import {
  ModelChoice,
  PrivacyLevel,
  RouterJob,
  STANDARD_MODEL_CHOICE,
} from './router.types';
import { recipeEnabled } from './recipe/recipe-switch';
import { parseRecipe, Recipe } from './recipe/recipe.types';

/** The `global_settings` row holding the emergency switch. */
export const MODEL_ROUTER_SETTING = 'model_router';

/** The `global_settings` row the daily model check writes (models the router stops sending). */
export const MODEL_ROUTER_MODELS_SETTING = 'model_router_models';

/**
 * Models the router must not send, as the daily check found them (OpenRouter ids). An own
 * model in either list is refused for the call; an expired standard model moves to the job's
 * fallback.
 */
export interface UnavailableModels {
  /** Past OpenRouter's expiration date, or gone from its list. */
  expired: ReadonlySet<string>;
  /** No zero-retention provider left: never sent for a Strict bot. */
  noStrictProvider: ReadonlySet<string>;
  /**
   * RO1 D: model id → the providers a Strict call to it is pinned to (OpenRouter's `only`).
   * A model not here is never sent through OpenRouter for a Strict bot.
   */
  strictProviders?: ReadonlyMap<string, readonly StrictProvider[]>;
}

export const NO_UNAVAILABLE_MODELS: UnavailableModels = {
  expired: new Set(),
  noStrictProvider: new Set(),
};

export interface ModelRouterGlobalSettings {
  /** Emergency: every routed Good Bots call goes straight to its vendor. Off by default. */
  sendAllDirect: boolean;
  /** Who last changed it, and when (audit). */
  updatedBy?: number | null;
  updatedAt?: string | null;
}

/** MESH2: the account whose own OpenRouter key pays, and the builder's own model list. */
export interface OwnKeyRoute {
  accountId: string;
  /** Narrows Ally's list (never widens it); null: everything Ally allows. */
  allowlist: string[] | null;
}

/** MESH2: Ally's model list, narrowed to the builder's own when they set one. */
export const ownAllowlist = (
  ally: readonly string[] | undefined,
  own: OwnKeyRoute | null,
): readonly string[] | undefined =>
  own?.allowlist
    ? (ally ?? BUILDER_MODEL_ALLOWLIST).filter((m) =>
        own.allowlist!.includes(m),
      )
    : ally;

/** What the router needs to know about one bot. */
export interface BotRouteSettings {
  chatbotId: string;
  /** The bot's publisher (its creator), as the Costs page counts accounts. */
  accountId: number | null;
  privacy: PrivacyLevel;
  modelChoice: ModelChoice;
  language: string | null;
  template: string | null;
  /** MESH3: the bot's recipe (empty while `MESH_RECIPE_ENABLED` is off). */
  recipe?: Recipe;
  /** MESH3: the safety-model checks that passed and were applied, for `recipe.safety`. */
  passedSafetyChecks?: ReadonlySet<string>;
}

/**
 * Everything a routing decision reads besides the bot, in one read per call. While the router
 * is off nothing past the env switch is read, so today's path does no new work.
 */
export interface RouterState {
  /** `MODEL_ROUTER_ENABLED` is on and an OpenRouter key is set (screen or env). */
  routerEnabled: boolean;
  jobsOn: ReadonlySet<string>;
  sendAllDirect: boolean;
  unavailable?: UnavailableModels;
  /** The effective router table (code rows with Assistants admin's overrides), by job id. */
  table?: ReadonlyMap<string, RouterJob>;
  /** Jobs whose standard model was set on the screen: it then wins over the prompt row. */
  mapped?: ReadonlySet<string>;
  /** The model list admins may map and builders may choose (OpenRouter ids). */
  allowlist?: readonly string[];
}

const ROUTER_OFF: RouterState = {
  routerEnabled: false,
  jobsOn: new Set(),
  sendAllDirect: false,
};

const CACHE_MS = 60_000;

/**
 * MESH1: the switches and the per-bot settings the router obeys.
 *
 * - `MODEL_ROUTER_ENABLED` (env, off) and `MODEL_ROUTER_JOBS` (env, comma list):
 *   the rollout switches. Off, every call takes today's path.
 * - The emergency switch: a `global_settings` row the Ally admin sets. Read at
 *   most once a minute per process, so a change reaches every call within 60 s.
 * - A bot's privacy level, model choice, language and template: read at most
 *   once a minute per bot.
 *
 * A read that fails keeps the safe answer: the router stays as configured, and
 * an unknown bot is treated as Strict.
 */
@Injectable()
export class ModelRouterSettingsService {
  private readonly logger = LoggerService.getInstance(
    ModelRouterSettingsService.name,
  );
  private globalCache?: { at: number; value: ModelRouterGlobalSettings };
  private modelsCache?: { at: number; value: UnavailableModels };
  private readonly botCache = new Map<
    string,
    { at: number; value: BotRouteSettings | null }
  >();
  /** MESH2: which account's own key pays, per chatbot (and payer hint). */
  private readonly ownKeyCache = new Map<
    string,
    { at: number; value: OwnKeyRoute | null }
  >();
  /** MESH2: decrypted own keys, in memory only, per account. Never logged. */
  private readonly ownKeyPlain = new Map<
    string,
    { at: number; enc: string; plain: string | undefined }
  >();

  constructor(
    private readonly config: ConfigService,
    private readonly globalSettings: GlobalSettingsRepository,
    private readonly dataSource: DataSource,
    // Optional so a spec can build this service alone; the module always provides both.
    @Optional() private readonly routerConfig?: ModelRouterConfigService,
    @Optional() private readonly keys?: ModelRouterKeyService,
  ) {}

  /** Whether the router may route anything at all (the rollout switch). */
  enabled(): boolean {
    const raw = this.config.get<string | boolean>('MODEL_ROUTER_ENABLED');
    const text = String(raw ?? '')
      .trim()
      .toLowerCase();
    return text === 'true' || text === '1' || text === 'on';
  }

  /**
   * The jobs switched on for OpenRouter: Assistants admin's list once saved, else
   * `MODEL_ROUTER_JOBS`. Empty when the router is off.
   */
  async jobsOn(): Promise<Set<string>> {
    if (!this.enabled()) return new Set();
    if (this.routerConfig) return this.routerConfig.jobsOn();
    const raw = String(this.config.get<string>('MODEL_ROUTER_JOBS') ?? '');
    return new Set(
      raw
        .split(',')
        .map((job) => job.trim())
        .filter(Boolean),
    );
  }

  /**
   * The OpenRouter key (Assistants admin's, else `OPENROUTER_API_KEY`) and base URL.
   * Never logged, never returned by an endpoint, never put in a ticket.
   */
  async openRouter(): Promise<{ apiKey?: string; baseUrl: string }> {
    const baseUrl =
      this.config.get<string>('OPENROUTER_BASE_URL') ||
      'https://openrouter.ai/api/v1';
    if (this.keys) return { apiKey: await this.keys.apiKey(), baseUrl };
    return {
      apiKey: this.config.get<string>('OPENROUTER_API_KEY') || undefined,
      baseUrl,
    };
  }

  /** Everything a routing decision reads besides the bot. Off: nothing past the env switch. */
  async routing(): Promise<RouterState> {
    if (!this.enabled()) return ROUTER_OFF;
    const [key, jobsOn, sendAllDirect, unavailable, config, allowlist] =
      await Promise.all([
        this.openRouter().then((o) => o.apiKey),
        this.jobsOn(),
        this.sendAllDirect(),
        this.unavailableModels(),
        this.routerConfig?.config(),
        this.routerConfig?.allowlist(),
      ]);
    const table = config
      ? new Map((await this.routerConfig!.table()).map((job) => [job.id, job]))
      : undefined;
    const mapped = config
      ? new Set(
          [...config.overrides.entries()]
            .filter(([, o]) => !!o.model)
            .map(([id]) => id),
        )
      : undefined;
    return {
      // No key: today's path rather than a call that can only fail.
      routerEnabled: !!key,
      jobsOn,
      sendAllDirect,
      unavailable,
      table,
      mapped,
      allowlist,
    };
  }

  async global(): Promise<ModelRouterGlobalSettings> {
    const now = Date.now();
    if (this.globalCache && now - this.globalCache.at < CACHE_MS) {
      return this.globalCache.value;
    }
    try {
      const row = await this.globalSettings.findOne({
        where: { name: MODEL_ROUTER_SETTING },
      });
      const value = this.mergeGlobal(row?.value);
      this.globalCache = { at: now, value };
      return value;
    } catch (error) {
      this.logger.warn(
        `Model router settings unavailable; keeping the last known: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return this.globalCache?.value ?? { sendAllDirect: false };
    }
  }

  async sendAllDirect(): Promise<boolean> {
    return (await this.global()).sendAllDirect;
  }

  async setSendAllDirect(
    on: boolean,
    userId: number,
  ): Promise<ModelRouterGlobalSettings> {
    const value: ModelRouterGlobalSettings = {
      sendAllDirect: on,
      updatedBy: userId,
      updatedAt: new Date().toISOString(),
    };
    const existing = await this.globalSettings.findOne({
      where: { name: MODEL_ROUTER_SETTING },
    });
    if (existing) {
      await this.globalSettings.update(
        { id: existing.id },
        { value: value as unknown as Record<string, any>, updatedBy: userId },
      );
    } else {
      await this.globalSettings.save(
        this.globalSettings.create({
          name: MODEL_ROUTER_SETTING,
          value: value as unknown as Record<string, any>,
          createdBy: userId,
          updatedBy: userId,
        }),
      );
    }
    this.globalCache = { at: Date.now(), value };
    this.logger.warn(
      `Model router emergency switch turned ${on ? 'ON: every Good Bots call goes direct' : 'off'} (user ${userId})`,
    );
    return value;
  }

  /**
   * The models the daily check found the router must not send. Read at most once a minute;
   * a failed read keeps the last known lists (none at first, so nothing is refused).
   */
  async unavailableModels(): Promise<UnavailableModels> {
    const now = Date.now();
    if (this.modelsCache && now - this.modelsCache.at < CACHE_MS) {
      return this.modelsCache.value;
    }
    try {
      const row = await this.globalSettings.findOne({
        where: { name: MODEL_ROUTER_MODELS_SETTING },
      });
      const value = asUnavailableModels(row?.value);
      this.modelsCache = { at: now, value };
      return value;
    } catch (error) {
      this.logger.warn(
        `Router model lists unavailable; keeping the last known: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return this.modelsCache?.value ?? NO_UNAVAILABLE_MODELS;
    }
  }

  /** Written by the daily model check. Replaces both lists. */
  async setUnavailableModels(lists: {
    expired: string[];
    noStrictProvider: string[];
    strictProviders?: Record<string, StrictProvider[]>;
  }): Promise<UnavailableModels> {
    const stored = {
      expired: [...new Set(lists.expired)].sort(),
      noStrictProvider: [...new Set(lists.noStrictProvider)].sort(),
      ...(lists.strictProviders
        ? { strictProviders: lists.strictProviders }
        : {}),
      checkedAt: new Date().toISOString(),
    };
    const existing = await this.globalSettings.findOne({
      where: { name: MODEL_ROUTER_MODELS_SETTING },
    });
    if (existing) {
      await this.globalSettings.update(
        { id: existing.id },
        // 0: written by the system (the daily check), as other system jobs do.
        { value: stored as unknown as Record<string, any>, updatedBy: 0 },
      );
    } else {
      await this.globalSettings.save(
        this.globalSettings.create({
          name: MODEL_ROUTER_MODELS_SETTING,
          value: stored as unknown as Record<string, any>,
          createdBy: 0,
          updatedBy: 0,
        }),
      );
    }
    const value = asUnavailableModels(stored);
    this.modelsCache = { at: Date.now(), value };
    return value;
  }

  /** A bot's route settings, or null when the bot doesn't exist. */
  async bot(
    chatbotId: string | null | undefined,
  ): Promise<BotRouteSettings | null> {
    if (!chatbotId) return null;
    const now = Date.now();
    const hit = this.botCache.get(chatbotId);
    if (hit && now - hit.at < CACHE_MS) return hit.value;
    try {
      // MESH3: the recipe is read only while its switch is on, so a database without the column
      // (or a bot without a recipe) routes exactly as before.
      const recipeOn = recipeEnabled();
      const rows: Array<Record<string, any>> = await this.dataSource.query(
        `SELECT c.id, c.created_by, c.privacy_level, c.model_choice, c.persona,
                (SELECT i.template_id FROM chatbot_template_installs i
                  WHERE i.chatbot_id = c.id ORDER BY i.installed_at DESC LIMIT 1) AS template_id${
                    recipeOn
                      ? `,
                c.recipe,
                (SELECT coalesce(jsonb_agg(s.id::text), '[]'::jsonb) FROM chatbot_recipe_safety_checks s
                  WHERE s.chatbot_id = c.id AND s.status = 'passed'
                    AND s.applied_at IS NOT NULL) AS passed_safety_checks`
                      : ''
                  }
           FROM chatbots c WHERE c.id = $1`,
        [chatbotId],
      );
      const row = rows[0];
      const value: BotRouteSettings | null = row
        ? {
            chatbotId: row.id,
            accountId: row.created_by ?? null,
            privacy: asPrivacyLevel(row.privacy_level),
            modelChoice: asModelChoice(row.model_choice),
            language: (row.persona?.languages?.[0] as string) ?? null,
            template: row.template_id ?? null,
            ...(recipeOn
              ? {
                  recipe: parseRecipe(row.recipe),
                  passedSafetyChecks: new Set<string>(
                    Array.isArray(row.passed_safety_checks)
                      ? row.passed_safety_checks
                      : [],
                  ),
                }
              : {}),
          }
        : null;
      this.botCache.set(chatbotId, { at: now, value });
      return value;
    } catch (error) {
      this.logger.warn(
        `Bot route settings unavailable for ${chatbotId}; treating it as Strict: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return {
        chatbotId,
        accountId: null,
        privacy: PrivacyLevel.STRICT,
        modelChoice: STANDARD_MODEL_CHOICE,
        language: null,
        template: null,
      };
    }
  }

  /** Drop a bot's cached settings, after its privacy level or model choice changes. */
  forget(chatbotId: string): void {
    this.botCache.delete(chatbotId);
    for (const key of this.ownKeyCache.keys()) {
      if (key.startsWith(`${chatbotId}|`)) this.ownKeyCache.delete(key);
    }
  }

  /** MESH2: drop every cached own-key answer (a key saved, removed, refused, or a switch). */
  forgetOwnKeys(): void {
    this.ownKeyCache.clear();
    this.ownKeyPlain.clear();
  }

  /**
   * MESH2: the account whose own OpenRouter key pays for this chatbot's model calls, or null
   * (Ally credits). Only with the wallet and the env router on (decision 2: hidden, and never
   * used, where `MODEL_ROUTER_ENABLED` is off), a saved key that OpenRouter hasn't refused, and
   * the account switched to it. The payer is the run's (`payerAccountId`), else the account
   * holding the bot's budget, else its creator's, as the ledger picks it.
   */
  async ownKeyFor(
    chatbotId: string | null | undefined,
    payerAccountId?: string | null,
  ): Promise<OwnKeyRoute | null> {
    if (!walletEnabled() || !this.enabled()) return null;
    if (!chatbotId && !payerAccountId) return null;
    const cacheKey = `${chatbotId ?? ''}|${payerAccountId ?? ''}`;
    const now = Date.now();
    const hit = this.ownKeyCache.get(cacheKey);
    if (hit && now - hit.at < CACHE_MS) return hit.value;
    let value: OwnKeyRoute | null = null;
    try {
      const rows: Array<Record<string, any>> = await this.dataSource.query(
        `WITH payer AS (
           SELECT coalesce(
             $2::uuid,
             (SELECT b.account_id FROM chatbot_budgets b
               WHERE b.chatbot_id = $1::uuid AND b.archived_at IS NULL LIMIT 1),
             (SELECT a.id FROM billing_accounts a JOIN chatbots c ON c.created_by = a.owner_user_id
               WHERE c.id = $1::uuid)) AS id)
         SELECT a.id, k.allowlist FROM payer p
           JOIN billing_accounts a ON a.id = p.id
           JOIN account_model_keys k ON k.account_id = a.id
          WHERE a.funding_mode = 'own_key' AND k.failing_since IS NULL`,
        [chatbotId ?? null, payerAccountId ?? null],
      );
      const row = rows[0];
      value = row
        ? {
            accountId: String(row.id),
            allowlist: Array.isArray(row.allowlist)
              ? (row.allowlist as unknown[]).filter(
                  (m): m is string => typeof m === 'string',
                )
              : null,
          }
        : null;
    } catch (error) {
      // Unreadable: Ally's key and credits, today's behaviour, never a call that can't run.
      this.logger.warn(
        `Own key lookup failed; using Ally's key: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
    this.ownKeyCache.set(cacheKey, { at: now, value });
    return value;
  }

  /** MESH2: an account's own key, decrypted in memory. Never logged, never returned by an API. */
  async ownKeyPlainFor(accountId: string): Promise<string | undefined> {
    const [row] = await this.dataSource.query(
      `SELECT key_enc FROM account_model_keys WHERE account_id = $1`,
      [accountId],
    );
    if (!row?.key_enc || !this.keys) return undefined;
    const hit = this.ownKeyPlain.get(accountId);
    if (hit && hit.enc === row.key_enc && Date.now() - hit.at < CACHE_MS) {
      return hit.plain;
    }
    const plain = await this.keys.decryptKey(String(row.key_enc));
    this.ownKeyPlain.set(accountId, {
      at: Date.now(),
      enc: String(row.key_enc),
      plain,
    });
    return plain;
  }

  /** The key and base URL for one routed call: the builder's own when the decision says so. */
  async openRouterFor(
    decision: Pick<RouteDecision, 'keySource'>,
    ownKey: OwnKeyRoute | null,
  ): Promise<{ apiKey?: string; baseUrl: string }> {
    const ally = await this.openRouter();
    if (decision.keySource !== 'own' || !ownKey) return ally;
    const apiKey = await this.ownKeyPlainFor(ownKey.accountId);
    if (!apiKey) {
      // Never Ally's key in its place: an own-key call that can't read the key is refused.
      const error = new Error('own key unavailable');
      (error as any).status = 401;
      throw error;
    }
    return { apiKey, baseUrl: ally.baseUrl };
  }

  private mergeGlobal(
    stored: Record<string, any> | null | undefined,
  ): ModelRouterGlobalSettings {
    return {
      sendAllDirect: stored?.sendAllDirect === true,
      updatedBy:
        typeof stored?.updatedBy === 'number' ? stored.updatedBy : null,
      updatedAt:
        typeof stored?.updatedAt === 'string' ? stored.updatedAt : null,
    };
  }
}

/** A stored model choice, read defensively: anything malformed is Standard. */
export const asModelChoice = (value: unknown): ModelChoice => {
  const v = value as Partial<ModelChoice> | null | undefined;
  if (!v || v.mode !== 'own') return STANDARD_MODEL_CHOICE;
  const jobs: Record<string, string> = {};
  for (const [job, model] of Object.entries(v.jobs ?? {})) {
    if (typeof model === 'string' && model.trim()) jobs[job] = model.trim();
  }
  return { mode: 'own', jobs };
};

/** The stored model lists, read defensively: anything malformed is an empty list. */
export const asUnavailableModels = (value: unknown): UnavailableModels => {
  const v = (value ?? {}) as Record<string, unknown>;
  const list = (raw: unknown) =>
    new Set(
      Array.isArray(raw)
        ? raw.filter((m): m is string => typeof m === 'string' && !!m.trim())
        : [],
    );
  const strict = new Map<string, StrictProvider[]>();
  const raw = v.strictProviders;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [model, providers] of Object.entries(raw)) {
      if (!Array.isArray(providers)) continue;
      const ok = strictProvidersFrom(
        providers.map((p) => ({
          model_id: model,
          tag: p?.tag,
          provider_name: p?.name,
          safety_retention: false,
        })),
      ).get(model);
      if (ok?.length) strict.set(model, ok);
    }
  }
  return {
    expired: list(v.expired),
    noStrictProvider: list(v.noStrictProvider),
    ...(raw !== undefined ? { strictProviders: strict } : {}),
  };
};
