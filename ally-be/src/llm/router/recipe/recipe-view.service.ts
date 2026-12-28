import { cannotRunJobs, type FitReason } from '../model-job-fit.constants';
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
import { recipeEnabled } from './recipe-switch';
import {
  ModelSource,
  partPickReason,
  partWaitsFor,
  PartWaitsFor,
  PickReason,
  resolvePartModel,
} from './recipe-resolve';
import {
  DEFAULT_EMBEDDING_MODEL,
  jobsForPart,
  PartAi,
  PartRef,
  HELPER_JOBS,
  parseRecipe,
  Recipe,
  RECIPE_HELPERS,
  RECIPE_LIMITS,
  RecipeHelper,
} from './recipe.types';
import {
  helpersEnabled,
  wisdomSuggestionsEnabled,
} from 'src/shelf/shelf-switch';
import { HELPER_DEFINITIONS } from 'src/shelf/helpers/helper-definitions';
import { SAFETY_CATALOGUE } from './safety-catalogue';
import { allyModelFor } from './ally-model';
import { latestRereadJob, RereadJobView } from './reread-jobs';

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
  effective: { model: string | null; source: ModelSource };
  /**
   * MESH3-FX D (M3-5): why its own model can't be chosen now (the router is off, or none of its
   * jobs is routed), or null. The picker shows the reason instead of greying out silently.
   */
  pickReason: PickReason | null;
  /**
   * FX20 B2: the bot's models this part can't run, each with the reason the picker shows ("can't
   * run this bot's booking tools"). Empty when every listed model can.
   */
  cannotRun?: Array<{ model: string; reason: FitReason; message: string }>;
  /**
   * FX17 D5: a model can be chosen and saved while the router is off; it takes effect once the
   * router is on ("routing"). Null when it takes effect now.
   */
  waitsFor: PartWaitsFor | null;
  /** About this much a reply when this part leads (micros), and the date of the price. */
  costPerReplyMicros: number | null;
  pricedOn: string;
  /**
   * MESH5 §2e: a model Ally approved for one of this part's jobs, shown when the builder chose
   * their own model for the part (a part on Ally's default already moved with the approval).
   * Only with model wisdom and the recipe on.
   */
  suggestion?: PartSuggestion | null;
}

export interface PartSuggestion {
  model: string;
  why: 'cheaper' | 'better';
  /** The newest day of the evidence it rests on. */
  testedOn: string;
  sources: Array<'live' | 'bench'>;
}

export interface RecipeView {
  enabled: true;
  readOnly: boolean;
  parts: PartAiView[];
  /** MESH5: only while the helpers switch is on. */
  helpers?: HelpersView;
  bot: { time_s: number | null; maxTimeS: number; minTimeS: number };
  /**
   * How it reads its knowledge, and its latest re-read job (MESH3-FX B): queued or running with
   * passages done, or how the last one ended and why.
   */
  embedding: {
    model: string;
    job: RereadJobView | null;
  };
  /** The models a part may use (Ally's list, as MESH2's bot settings narrow it), with a price. */
  /** Each model on the bot's list, whether it can be chosen, and why not (MESH3-FX D). */
  models: Array<{
    model: string;
    costPerReplyMicros: number | null;
    available: boolean;
    reason: PickReason | null;
  }>;
}

/**
 * MESH3-FX C: the parts a bot has, in screen order: the one list the AI and cost blocks and the
 * copilot's `recipe` schema (its part ids) are both built from.
 */
/**
 * MESH5 §2c: the helpers card. Each helper's added wait and cost per reply, shown before it is
 * turned on; amounts are the creator's only, as every other amount here.
 */
export interface HelpersView {
  on: RecipeHelper[];
  options: Array<{
    id: RecipeHelper;
    /** Seconds it may add to a reply; 0 for the summariser, which runs after the chat. */
    addsS: number;
    costPerReplyMicros: number | null;
  }>;
}

/** Seconds a helper may add to a reply (its time budget); the summariser adds none. */
export const helperAddsS = (id: RecipeHelper): number =>
  id === 'summarise' ? 0 : Math.round(HELPER_DEFINITIONS[id].budgetMs / 1000);

/**
 * MESH5 §2c: a helper's seconds and cost as the call log measured them, once its model has this
 * many calls in the last 30 days; until then the card shows its time budget and the model's price,
 * which are ceilings (the browser check found them about 10 times the measured figures).
 */
export const HELPER_MEASURED_MIN_CALLS = 20;

export interface HelperMeasure {
  job: string;
  model: string;
  calls: number;
  ms: number;
  micros: number;
}

/** The card's figures for one helper: measured when the log has enough, else the ceilings. */
export function helperFigures(
  id: RecipeHelper,
  model: string | null,
  measured: readonly HelperMeasure[],
  ceilingMicros: number | null,
): { addsS: number; costPerReplyMicros: number | null } {
  // The card names models as OpenRouter ids ("openai/gpt-5.4-mini"); the log as served.
  const bare = (m: string | null) => (m ?? '').split('/').pop() ?? '';
  const m = measured.find(
    (r) =>
      r.job === HELPER_JOBS[id] &&
      bare(r.model) === bare(model) &&
      r.calls >= HELPER_MEASURED_MIN_CALLS,
  );
  if (!m) return { addsS: helperAddsS(id), costPerReplyMicros: ceilingMicros };
  return {
    // Summarising runs after the chat, outside the person's wait.
    addsS: id === 'summarise' ? 0 : Math.max(1, Math.round(m.ms / 1000)),
    costPerReplyMicros: Math.round(m.micros),
  };
}

export function botParts(
  lists: ReadonlyArray<{ key: string }>,
  session: boolean,
): Array<{ ref: PartRef; screenPart: ScreenPart }> {
  return [
    { ref: 'knowledge', screenPart: 'knowledge' },
    { ref: 'bot', screenPart: 'instructions' },
    ...lists.map((l) => ({
      ref: `tables:${l.key}`,
      screenPart: 'lists' as ScreenPart,
    })),
    ...(session
      ? [{ ref: 'procedures:session', screenPart: 'flows' as ScreenPart }]
      : []),
    { ref: 'memory', screenPart: 'memory' },
    { ref: 'settings:translation', screenPart: 'languages' },
    { ref: 'settings:tone', screenPart: 'instructions' },
  ];
}

@Injectable()
export class RecipeViewService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: ModelRouterSettingsService,
    private readonly moduleRef: ModuleRef,
  ) {}

  /** MESH5 §2c: each helper job's measured seconds and cost per call, last 30 days, by model. */
  private async helperMeasures(): Promise<HelperMeasure[]> {
    const rows: any[] = await this.dataSource
      .query(
        `SELECT job, model_served AS model, count(*)::int AS calls,
                avg(latency_ms)::float AS ms, avg(cost_micros)::float AS micros
           FROM model_calls
          WHERE job = ANY($1) AND model_served IS NOT NULL
            AND occurred_at > now() - interval '30 days'
          GROUP BY job, model_served`,
        [Object.values(HELPER_JOBS)],
      )
      .catch(() => []);
    return rows.map((r) => ({
      job: String(r.job),
      model: String(r.model),
      calls: Number(r.calls),
      ms: Number(r.ms),
      micros: Number(r.micros),
    }));
  }

  /** MESH5 §2e: the approved proposals still standing, newest per job (empty while off). */
  private async approvedProposals(): Promise<ApprovedProposal[]> {
    if (!wisdomSuggestionsEnabled()) return [];
    const rows: any[] = await this.dataSource
      .query(
        `SELECT DISTINCT ON (job) job, to_model, why, evidence
           FROM model_wisdom_proposals WHERE status = 'approved'
          ORDER BY job, updated_at DESC`,
      )
      .catch(() => []);
    return rows.map((r) => ({
      job: r.job,
      toModel: r.to_model,
      why: r.why,
      evidence: Array.isArray(r.evidence) ? r.evidence : [],
    }));
  }

  private wallet(): WalletService {
    return this.moduleRef.get(WalletService, { strict: false });
  }

  /** The part ids a builder may set a model on for this bot (never a safety job). */
  async partRefs(chatbotId: string): Promise<PartRef[]> {
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT c.settings,
              coalesce((SELECT jsonb_agg(jsonb_build_object('key', l.key))
                          FROM collections l
                         WHERE l.chatbot_id = c.id AND l.deleted_at IS NULL AND l.kind = 'list'),
                       '[]'::jsonb) AS lists
         FROM chatbots c WHERE c.id = $1`,
      [chatbotId],
    );
    const row = rows[0];
    if (!row) return [];
    return botParts(row.lists ?? [], !!row.settings?.session)
      .map((p) => p.ref)
      .filter((ref) => jobsForPart(ref).length > 0);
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
          // FX20 G5 (T20-10): priced on this bot's measured tokens per reply (every call of a
          // reply, helpers included), the same estimate as the card and the Copilot. A price that
          // can't be worked out shows as none; it never fails the view, even if it throws at once.
          await Promise.resolve()
            .then(() =>
              this.wallet().costEstimate(id, chatbotId, { replies: 0 }),
            )
            .then((e) => e.perReplyMicros)
            .catch(() => null),
        );
      }
      return priceCache.get(id) ?? null;
    };

    const effective = (ref: PartRef): PartAiView['effective'] =>
      resolvePartModel(
        ref,
        recipe,
        choice.mode === 'own' ? choice.jobs : undefined,
        (job) => allyModelFor(job, state.table),
      );

    const approved = await this.approvedProposals();

    const part = async (
      ref: PartRef,
      screenPart: ScreenPart,
      label: string | null = null,
    ): Promise<PartAiView> => {
      const has = jobsForPart(ref).length > 0;
      const eff = has
        ? effective(ref)
        : { model: null, source: 'ally' as const };
      const suggestion = has ? suggestionFor(ref, eff, approved) : null;
      // FX20 B2: the bot's models this part can't run, with the picker's reason.
      const cannotRun = has
        ? (state.allowlist ?? BUILDER_MODEL_ALLOWLIST).flatMap((model) => {
            const reason = cannotRunJobs(model, jobsForPart(ref));
            return reason
              ? [{ model, reason, message: CANT_RUN_MESSAGE[reason] }]
              : [];
          })
        : [];
      return {
        ref,
        screenPart,
        label,
        hasModel: has,
        locked: false,
        cannotRun,
        setting: recipe.parts[ref] ?? null,
        effective: eff,
        pickReason: has ? partPickReason(ref, state) : null,
        waitsFor: has ? partWaitsFor(state, ref) : null,
        costPerReplyMicros: has ? await price(eff.model) : null,
        pricedOn,
        ...(suggestion ? { suggestion } : {}),
      };
    };

    const lists = (row.lists ?? []) as Array<{ key: string; name: string }>;
    const names = new Map(lists.map((l) => [`tables:${l.key}`, l.name]));
    const parts: PartAiView[] = [];
    for (const { ref, screenPart } of botParts(
      lists,
      !!row.settings?.session,
    )) {
      parts.push(await part(ref, screenPart, names.get(ref) ?? null));
    }
    // MESH5: a helper that is on gets its own model row, beside the bot's instructions.
    const helpersOn = helpersEnabled() ? (recipe.helpers ?? []) : [];
    for (const h of helpersOn) {
      parts.push(await part(`helpers:${h}`, 'instructions'));
    }
    // Safety: read-only with a lock, showing the models that run (Ally's, or staff's).
    // MESH3-FX C: one row per catalogue entry, with its label; never a job id.
    for (const entry of SAFETY_CATALOGUE) {
      const job = entry.jobs[0];
      const staff = recipe.safety?.[job]?.model ?? null;
      const ally = allyModelFor(job, state.table);
      parts.push({
        ref: `safety:${entry.key}`,
        screenPart: 'safety',
        label: entry.label,
        hasModel: true,
        locked: true,
        setting: null,
        effective: { model: staff ?? ally, source: staff ? 'part' : 'ally' },
        pickReason: null,
        waitsFor: null,
        costPerReplyMicros: null,
        pricedOn,
      });
    }

    const allowed = state.allowlist ?? BUILDER_MODEL_ALLOWLIST;
    const measured = helpersEnabled() ? await this.helperMeasures() : [];
    const helpers: HelpersView | undefined = helpersEnabled()
      ? {
          on: helpersOn,
          options: await Promise.all(
            RECIPE_HELPERS.map(async (id) => {
              const model =
                recipe.parts[`helpers:${id}`]?.model ??
                allyModelFor(HELPER_JOBS[id], state.table);
              return {
                id,
                ...helperFigures(id, model, measured, await price(model)),
              };
            }),
          ),
        }
      : undefined;
    return {
      enabled: true,
      readOnly,
      parts,
      ...(helpers ? { helpers } : {}),
      bot: {
        time_s: recipe.bot?.time_s ?? null,
        maxTimeS: RECIPE_LIMITS.maxTimeStreamedS,
        minTimeS: RECIPE_LIMITS.minTimeS,
      },
      embedding: {
        model: recipe.embedding?.model ?? DEFAULT_EMBEDDING_MODEL,
        job: await latestRereadJob(this.dataSource.manager, chatbotId),
      },
      models: await Promise.all(
        allowed.map(async (model) => {
          const cost = await price(model);
          // FX17 D5: the router being off doesn't stop a choice (`waitsFor` on the part says so).
          const reason: PickReason | null = cost === null ? 'unpriced' : null;
          return {
            model,
            costPerReplyMicros: cost,
            available: reason === null,
            reason,
          };
        }),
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
  ): Pick<Recipe, 'parts' | 'bot' | 'helpers'> {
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
        else if (cannotRunJobs(next.model, jobsForPart(ref))) {
          // FX20 B2: a model that failed this part's job never reaches a live bot.
          if (lenient) delete next.model;
          else
            throw new BadRequestException({
              errorCode: 'model_cant_run_part',
              message:
                CANT_RUN_MESSAGE[cannotRunJobs(next.model, jobsForPart(ref))!],
              details: { ref, model: next.model },
            });
        } else if (!isAllowedOwnModel(next.model, allowlist)) {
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
    return {
      parts,
      ...(parsed.bot ? { bot: parsed.bot } : {}),
      ...(parsed.helpers?.length ? { helpers: parsed.helpers } : {}),
    };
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
    // MESH5: the helpers are the builder's, staged with the parts.
    if (next.helpers?.length) out.helpers = next.helpers;
    else delete out.helpers;
    return out;
  }
}

interface ApprovedProposal {
  job: string;
  toModel: string;
  why: 'cheaper' | 'better';
  evidence: Array<{ day: string; source: string }>;
}

/**
 * MESH5 §2e: the suggestion for one part. Only when the builder chose its model (a part on Ally's
 * default already follows the approval), the approved model differs, and it is on Ally's list.
 */
export function suggestionFor(
  ref: PartRef,
  effective: { model: string | null; source: ModelSource },
  approved: ApprovedProposal[],
  allowlist: readonly string[] = BUILDER_MODEL_ALLOWLIST,
): PartSuggestion | null {
  if (effective.source === 'ally' || !approved.length) return null;
  const jobs = new Set(jobsForPart(ref));
  const allowed = new Set(allowlist.map(toOpenRouterModel));
  const current = effective.model ? toOpenRouterModel(effective.model) : null;
  for (const p of approved) {
    if (!jobs.has(p.job)) continue;
    const model = toOpenRouterModel(p.toModel);
    if (model === current || !allowed.has(model)) continue;
    const own = p.evidence.filter(
      (e): e is { day: string; source: 'live' | 'bench' } =>
        e.source === 'live' || e.source === 'bench',
    );
    if (!own.length) continue;
    return {
      model,
      why: p.why,
      testedOn: own
        .map((e) => e.day)
        .sort()
        .reverse()[0],
      sources: [...new Set(own.map((e) => e.source))],
    };
  }
  return null;
}

/** FX20 B2: the picker's reason for a model a part can't run. */
// COPY: proposed (TEXTS-FX20 B1, B2)
export const CANT_RUN_MESSAGE: Record<FitReason, string> = {
  large_tool_schema:
    "Can't run this bot's booking and list tools. Pick another model for this part.",
  bad_json:
    "Doesn't answer in the exact format this part needs. Pick another model for this part.",
};
