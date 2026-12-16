import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { WalletService } from 'src/billing/service/wallet.service';
import { asModelChoice } from '../model-router-settings.service';
import { ModelRouterSettingsService } from '../model-router-settings.service';
import {
  BUILDER_MODEL_ALLOWLIST,
  isAllowedOwnModel,
  toOpenRouterModel,
} from '../openrouter-model';
import { routerJob } from '../router-table.constants';
import { recipeEnabled } from './recipe-switch';
import {
  DEFAULT_EMBEDDING_MODEL,
  jobsForPart,
  PartAi,
  PartRef,
  parseRecipe,
  Recipe,
  RECIPE_LIMITS,
} from './recipe.types';
import { GUARDED_SAFETY_JOBS } from './safety-model.service';

/**
 * The parts of today's bot document as the edit screen's part list shows them (FX15 F8), and the
 * recipe ref each one's `ai-and-cost` slot reads and writes. A part kind added later (RL1, PR1, FL1)
 * adds a line here and gets the slot; the recipe needs no migration.
 */
export type ScreenPart =
  | 'knowledge'
  | 'instructions'
  | 'lists'
  | 'flows'
  | 'safety'
  | 'languages'
  | 'channels'
  | 'memory'
  | 'rules';

export interface PartAiView {
  ref: PartRef;
  screenPart: ScreenPart;
  /** A list's own name, for "Lists"; null for the others. */
  label: string | null;
  /** False: the part makes no call of its own (tone, rules, channels): no model to choose. */
  hasModel: boolean;
  /** The safety part: read-only, with a lock. Only Ally staff change it, elsewhere. */
  locked: boolean;
  setting: PartAi | null;
  /** The model that writes this part's calls: its own, else the bot's default, else Ally's. */
  effective: { model: string | null; source: 'part' | 'bot' | 'ally' };
  /** About this much a reply when this part leads (micros), and the date of the price. */
  costPerReplyMicros: number | null;
  pricedOn: string;
}

export interface RecipeView {
  enabled: true;
  readOnly: boolean;
  parts: PartAiView[];
  bot: { time_s: number | null; maxTimeS: number; minTimeS: number };
  /** How it reads its knowledge; a re-read in progress, with passages done; the last one that stopped. */
  embedding: {
    model: string;
    pending: string | null;
    done: number | null;
    total: number | null;
    failedAt: string | null;
  };
  /** The models a part may use (Ally's list, as MESH2's bot settings narrow it), with a price. */
  models: Array<{ model: string; costPerReplyMicros: number | null }>;
}

@Injectable()
export class RecipeViewService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: ModelRouterSettingsService,
    private readonly moduleRef: ModuleRef,
  ) {}

  private wallet(): WalletService {
    return this.moduleRef.get(WalletService, { strict: false });
  }

  async view(chatbotId: string, readOnly: boolean): Promise<RecipeView> {
    if (!recipeEnabled()) throw new NotFoundException();
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT c.recipe, c.model_choice, c.settings,
              coalesce((SELECT jsonb_agg(jsonb_build_object('key', l.key, 'name', l.name)
                                         ORDER BY l.name)
                          FROM collections l
                         WHERE l.chatbot_id = c.id AND l.deleted_at IS NULL AND l.kind = 'list'),
                       '[]'::jsonb) AS lists
         FROM chatbots c WHERE c.id = $1`,
      [chatbotId],
    );
    const row = rows[0];
    if (!row) throw new NotFoundException();
    const recipe = parseRecipe(row.recipe);
    const choice = asModelChoice(row.model_choice);
    const state = await this.settings.routing();
    const pricedOn = new Date().toISOString().slice(0, 10);
    const priceCache = new Map<string, number | null>();
    const price = async (model: string | null) => {
      if (!model) return null;
      const id = toOpenRouterModel(model);
      if (!priceCache.has(id)) {
        priceCache.set(
          id,
          await this.wallet()
            .pricePerReplyMicros(id)
            .catch(() => null),
        );
      }
      return priceCache.get(id) ?? null;
    };

    const effective = (ref: PartRef): PartAiView['effective'] => {
      const own = recipe.parts[ref]?.model;
      if (own) return { model: own, source: 'part' };
      const job = jobsForPart(ref)[0];
      const bot = job && choice.mode === 'own' ? choice.jobs?.[job] : undefined;
      if (bot) return { model: bot, source: 'bot' };
      const ally = job
        ? (state.table?.get(job)?.model ?? routerJob(job)?.model ?? null)
        : null;
      return { model: ally, source: 'ally' };
    };

    const part = async (
      ref: PartRef,
      screenPart: ScreenPart,
      label: string | null = null,
    ): Promise<PartAiView> => {
      const has = jobsForPart(ref).length > 0;
      const eff = has
        ? effective(ref)
        : { model: null, source: 'ally' as const };
      return {
        ref,
        screenPart,
        label,
        hasModel: has,
        locked: false,
        setting: recipe.parts[ref] ?? null,
        effective: eff,
        costPerReplyMicros: has ? await price(eff.model) : null,
        pricedOn,
      };
    };

    const lists = (row.lists ?? []) as Array<{ key: string; name: string }>;
    const parts: PartAiView[] = [
      await part('knowledge', 'knowledge'),
      await part('bot', 'instructions'),
      ...(await Promise.all(
        lists.map((l) => part(`tables:${l.key}`, 'lists', l.name)),
      )),
      ...(row.settings?.session
        ? [await part('procedures:session', 'flows')]
        : []),
      await part('memory', 'memory'),
      await part('settings:translation', 'languages'),
      await part('settings:tone', 'instructions'),
    ];
    // Safety: read-only with a lock, showing the models that run (Ally's, or staff's).
    for (const job of GUARDED_SAFETY_JOBS) {
      const staff = recipe.safety?.[job]?.model ?? null;
      const ally =
        state.table?.get(job)?.model ?? routerJob(job)?.model ?? null;
      parts.push({
        ref: `safety:${job}`,
        screenPart: 'safety',
        label: job,
        hasModel: true,
        locked: true,
        setting: null,
        effective: { model: staff ?? ally, source: staff ? 'part' : 'ally' },
        costPerReplyMicros: null,
        pricedOn,
      });
    }

    const allowed = state.allowlist ?? BUILDER_MODEL_ALLOWLIST;
    return {
      enabled: true,
      readOnly,
      parts,
      bot: {
        time_s: recipe.bot?.time_s ?? null,
        maxTimeS: RECIPE_LIMITS.maxTimeStreamedS,
        minTimeS: RECIPE_LIMITS.minTimeS,
      },
      embedding: {
        model: recipe.embedding?.model ?? DEFAULT_EMBEDDING_MODEL,
        pending: recipe.embedding?.pending?.model ?? null,
        done: recipe.embedding?.pending?.done ?? null,
        total: recipe.embedding?.pending?.total ?? null,
        failedAt: recipe.embedding?.failed_at ?? null,
      },
      models: await Promise.all(
        allowed.map(async (model) => ({
          model,
          costPerReplyMicros: await price(model),
        })),
      ),
    };
  }

  /**
   * A builder's recipe as the working copy stages it: parts and the bot's limits only. `safety`,
   * `embedding` and `converted` are never taken from a builder (they keep the live bot's), a part
   * with no call of its own can't have a model, and every model must be on the bot's list.
   */
  static builderValue(
    input: unknown,
    allowlist: readonly string[] = BUILDER_MODEL_ALLOWLIST,
    /** On Apply: drop what is no longer allowed instead of refusing the whole change. */
    lenient = false,
  ): Pick<Recipe, 'parts' | 'bot'> {
    const parsed = parseRecipe(input);
    const parts: Record<PartRef, PartAi> = {};
    for (const [ref, setting] of Object.entries(parsed.parts)) {
      if (ref.startsWith('safety')) {
        if (lenient) continue;
        throw new BadRequestException({
          errorCode: 'safety_locked',
          message: 'Safety models are set by Ally and can’t be changed here.',
        });
      }
      const next: PartAi = { ...setting };
      if (next.model) {
        if (!jobsForPart(ref).length) delete next.model;
        else if (!isAllowedOwnModel(next.model, allowlist)) {
          if (lenient) delete next.model;
          else
            throw new BadRequestException({
              errorCode: 'model_not_allowed',
              message: 'That model isn’t on this bot’s list.',
              details: { ref, model: next.model },
            });
        }
      }
      if (Object.keys(next).length) parts[ref] = next;
    }
    return { parts, ...(parsed.bot ? { bot: parsed.bot } : {}) };
  }

  /**
   * The live recipe with a builder's staged parts and limits applied (on Apply). Lenient: a model
   * taken off Ally's list since it was staged falls back to the bot's default, and the live
   * safety, embedding and conversion settings are always kept.
   */
  static merge(
    live: unknown,
    staged: unknown,
    allowlist: readonly string[] = BUILDER_MODEL_ALLOWLIST,
  ): Recipe {
    const current = parseRecipe(live);
    const next = RecipeViewService.builderValue(staged, allowlist, true);
    const out: Recipe = { ...current, v: 1, parts: next.parts };
    if (next.bot) out.bot = next.bot;
    else delete out.bot;
    return out;
  }
}
