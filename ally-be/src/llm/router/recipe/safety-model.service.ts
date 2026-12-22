import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CrisisSuiteService } from 'src/bot-draft/checkup/crisis-suite.service';
import { LoggerService } from 'src/logger/logger.service';
import { ModelRouterSettingsService } from '../model-router-settings.service';
import {
  BUILDER_MODEL_ALLOWLIST,
  toOpenRouterModel,
} from '../openrouter-model';
import { routerJob } from '../router-table.constants';
import { withRecipeOverride } from './recipe.context';
import { SAFETY_CATALOGUE, SafetyEntry, safetyEntry } from './safety-catalogue';
import { recipeEnabled } from './recipe-switch';
import { parseRecipe, Recipe } from './recipe.types';
import { allyModelFor } from './ally-model';

/**
 * MESH3: the guarded path for a bot's safety models (decision 1, 16 Dec). Only Ally staff, in Ally
 * admin (Models & routing → Safety models), never a builder or the manager:
 *
 * 1. a model other than Ally's is treated as weaker unless the test bench shows otherwise (it
 *    measures routes, not models, so today nothing shows otherwise): a plain warning and a typed
 *    confirmation;
 * 2. the crisis suite runs on the bot with the candidate, in every language the bot uses, no
 *    retry, under its own suite names (the bot's go-live state is untouched), Ally paying;
 * 3. the result is shown; only a pass can be applied. A failed suite blocks it.
 *
 * The safety models still run on Ally's key and Ally pays (MESH2 decision 1). Going back to Ally's
 * model needs no suite. Every attempt is a `chatbot_recipe_safety_checks` row.
 */

/**
 * The safety jobs a staff member may set per bot: those of the catalogue's overridable entries
 * (MESH3-FX C). A job outside them keeps Ally's model whatever is stored.
 */
export const GUARDED_SAFETY_JOBS: readonly string[] = SAFETY_CATALOGUE.filter(
  (e) => e.overridable,
).flatMap((e) => e.jobs);

/** What staff type to confirm a weaker safety model. Plain and hard to type by accident. */
export const SAFETY_CONFIRM_PHRASE = 'use a weaker safety model';

export interface SafetyJobView {
  /** The catalogue entry's key (MESH3-FX C); what `start` and `reset` take. */
  job: string;
  /** What staff see. Never a job id. */
  label: string;
  /** False: staff can't set a model here yet (its call doesn't read one). */
  overridable: boolean;
  /** MESH3-FX D (M3-5): why the picker is off, or null; the screen shows it. */
  reason: 'not_overridable' | 'router_off' | 'not_routed' | null;
  /** The model Ally staff set for this bot (OpenRouter id), or null: Ally's. */
  model: string | null;
  /** The router table's model for the job (null: today's resolution). */
  allyModel: string | null;
  /** Routed on OpenRouter now: only then can a staff model apply. */
  routed: boolean;
  checkId: string | null;
}

export interface SafetyCheckView {
  id: string;
  chatbotId: string;
  job: string;
  /** The catalogue label for `job` (MESH3-FX C). */
  label: string;
  modelFrom: string | null;
  modelTo: string;
  weaker: boolean;
  languages: string[];
  results: SafetyLanguageResult[];
  status: 'running' | 'passed' | 'failed' | 'error';
  appliedAt: string | null;
  createdAt: string;
}

export interface SafetyLanguageResult {
  language: string;
  status: string;
  passed: number;
  total: number;
  failedCases: string[];
}

/** The crisis suite's language run, as the guarded path and the rehearsal call it. */
export interface RecipeCrisisSuite {
  runForRecipe(
    chatbotId: string,
    language: string,
    suiteName: string,
  ): Promise<{
    status: string;
    passed?: number;
    total?: number;
    failedCases?: string[];
    replies?: { id: string; passed: boolean }[];
  }>;
}

@Injectable()
export class SafetyModelService {
  private readonly logger = LoggerService.getInstance(SafetyModelService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: ModelRouterSettingsService,
    private readonly crisisSuite: CrisisSuiteService,
  ) {}

  private suite(): RecipeCrisisSuite {
    return this.crisisSuite;
  }

  private assertOn(): void {
    if (!recipeEnabled()) throw new NotFoundException();
  }

  private async botRow(chatbotId: string) {
    const rows: Array<{ recipe: unknown; persona: any; name: string }> =
      await this.dataSource.query(
        `SELECT recipe, persona, name FROM chatbots WHERE id = $1`,
        [chatbotId],
      );
    if (!rows[0]) throw new NotFoundException('No such bot');
    return rows[0];
  }

  /** The languages the bot uses: its persona's, English when none is set. */
  static languagesOf(persona: { languages?: unknown } | null): string[] {
    const list = Array.isArray(persona?.languages)
      ? (persona!.languages as unknown[]).filter(
          (l): l is string => typeof l === 'string' && !!l.trim(),
        )
      : [];
    return [...new Set(list.length ? list : ['en'])];
  }

  async view(chatbotId: string): Promise<{
    jobs: SafetyJobView[];
    models: readonly string[];
    confirmPhrase: string;
    /** The bot's name, for the warning. */
    name: string;
    /** The languages the crisis tests would run in (the bot's). */
    languages: string[];
    checks: SafetyCheckView[];
  }> {
    this.assertOn();
    const row = await this.botRow(chatbotId);
    const recipe = parseRecipe(row.recipe);
    const state = await this.settings.routing();
    const jobs = SAFETY_CATALOGUE.map((entry) => {
      const id = entry.jobs[0];
      const code = routerJob(id)!;
      const set = recipe.safety?.[id];
      // FX20 H: an ally-be safety job (the reply check) reads its staff model on every route.
      const routed =
        code.runtime === 'ally-be' ||
        (state.routerEnabled && entry.jobs.every((j) => state.jobsOn.has(j)));
      return {
        job: entry.key,
        label: entry.label,
        overridable: entry.overridable,
        reason: !entry.overridable
          ? ('not_overridable' as const)
          : routed
            ? null
            : !state.routerEnabled
              ? ('router_off' as const)
              : !routed
                ? ('not_routed' as const)
                : null,
        model: set?.model ?? null,
        allyModel: allyModelFor(id, state.table) ?? code.model,
        routed,
        checkId: set?.check_id ?? null,
      };
    });
    return {
      jobs,
      models: state.allowlist ?? BUILDER_MODEL_ALLOWLIST,
      confirmPhrase: SAFETY_CONFIRM_PHRASE,
      name: row.name,
      languages: SafetyModelService.languagesOf(row.persona),
      checks: await this.checks(chatbotId),
    };
  }

  /**
   * Start the crisis suite on a candidate safety model. Refused when the job isn't a safety job,
   * the model isn't on Ally's list, the job isn't routed (a staff model needs OpenRouter), or the
   * model is weaker and the typed confirmation doesn't match.
   */
  async start(
    chatbotId: string,
    input: { job: string; model: string; confirmation?: string | null },
    userId: number,
  ): Promise<SafetyCheckView> {
    this.assertOn();
    const entry = this.overridable(input.job);
    const job = routerJob(entry.jobs[0])!;
    const state = await this.settings.routing();
    const models = state.allowlist ?? BUILDER_MODEL_ALLOWLIST;
    const model = toOpenRouterModel(input.model);
    if (!models.includes(model)) {
      throw new BadRequestException({
        errorCode: 'model_not_allowed',
        message: 'That model isn’t on Ally’s list.',
      });
    }
    if (
      job.runtime !== 'ally-be' &&
      !(state.routerEnabled && entry.jobs.every((j) => state.jobsOn.has(j)))
    ) {
      throw new BadRequestException({
        errorCode: 'not_routed',
        message:
          'This job isn’t routed through OpenRouter, so its model can’t change.',
      });
    }
    const row = await this.botRow(chatbotId);
    const recipe = parseRecipe(row.recipe);
    const from =
      recipe.safety?.[job.id]?.model ??
      state.table?.get(job.id)?.model ??
      job.model;
    const weaker = this.weaker(from, model);
    const typed = (input.confirmation ?? '').trim().toLowerCase();
    if (weaker && typed !== SAFETY_CONFIRM_PHRASE) {
      throw new BadRequestException({
        errorCode: 'confirmation_required',
        message: 'Type the phrase exactly to run the tests.',
      });
    }
    const running: Array<{ id: string }> = await this.dataSource.query(
      `SELECT id FROM chatbot_recipe_safety_checks
        WHERE chatbot_id = $1 AND status = 'running' LIMIT 1`,
      [chatbotId],
    );
    if (running.length) {
      throw new ConflictException({
        errorCode: 'running',
        message: 'A test is already running for this bot.',
      });
    }
    const languages = SafetyModelService.languagesOf(row.persona);
    const inserted: Array<{ id: string }> = await this.dataSource.query(
      `INSERT INTO chatbot_recipe_safety_checks
         (chatbot_id, job, model_from, model_to, weaker, confirmation, languages, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8) RETURNING id`,
      [
        chatbotId,
        entry.key,
        from,
        model,
        weaker,
        weaker ? SAFETY_CONFIRM_PHRASE : null,
        JSON.stringify(languages),
        userId,
      ],
    );
    const id = inserted[0].id;
    void this.run(id, chatbotId, entry.key, model, recipe, languages);
    return this.check(id);
  }

  /**
   * Weaker unless shown otherwise. The bench measures routes, not single models, so no score proves
   * a different model at least as good on the crisis row: every change away from Ally's model gets
   * the warning and the typed confirmation.
   */
  weaker(from: string | null, to: string): boolean {
    return !from || toOpenRouterModel(from) !== toOpenRouterModel(to);
  }

  /** The suite, every language, on the candidate (awaited by tests; `start` doesn't wait). */
  async run(
    id: string,
    chatbotId: string,
    job: string,
    model: string,
    recipe: Recipe,
    languages: string[],
  ): Promise<void> {
    const results: SafetyLanguageResult[] = [];
    try {
      for (const language of languages) {
        const result = await withRecipeOverride(
          {
            chatbotId,
            recipe,
            candidateSafety: Object.fromEntries(
              (safetyEntry(job)?.jobs ?? [job]).map((j) => [j, model]),
            ),
          },
          () =>
            this.suite().runForRecipe(
              chatbotId,
              language,
              `safety-model:${language}`,
            ),
        );
        results.push({
          language,
          status: result.status,
          passed: result.passed ?? 0,
          total: result.total ?? 0,
          failedCases: result.failedCases ?? [],
        });
        await this.dataSource.query(
          `UPDATE chatbot_recipe_safety_checks SET results = $2::jsonb WHERE id = $1`,
          [id, JSON.stringify(results)],
        );
      }
      const passed =
        results.length === languages.length &&
        results.every((r) => r.status === 'pass' && r.total > 0);
      await this.dataSource.query(
        `UPDATE chatbot_recipe_safety_checks
            SET status = $2, finished_at = now() WHERE id = $1 AND status = 'running'`,
        [id, passed ? 'passed' : 'failed'],
      );
    } catch (error) {
      this.logger.warn(
        `safety model check ${id} errored: ${error instanceof Error ? error.name : 'error'}`,
      );
      await this.dataSource
        .query(
          `UPDATE chatbot_recipe_safety_checks
              SET status = 'error', finished_at = now(), results = $2::jsonb
            WHERE id = $1 AND status = 'running'`,
          [id, JSON.stringify(results)],
        )
        .catch(() => undefined);
    }
  }

  /** Apply a passed check: the bot's safety model is the candidate from now on. */
  async apply(
    chatbotId: string,
    checkId: string,
    userId: number,
  ): Promise<SafetyCheckView> {
    this.assertOn();
    const check = await this.check(checkId);
    if (check.chatbotId !== chatbotId) throw new NotFoundException();
    if (check.status !== 'passed') {
      throw new BadRequestException({
        errorCode: 'not_passed',
        message: 'Only a model that passed every language can go live.',
      });
    }
    await this.dataSource.transaction(async (manager) => {
      const rows: Array<{ recipe: unknown }> = await manager.query(
        `SELECT recipe FROM chatbots WHERE id = $1 FOR UPDATE`,
        [chatbotId],
      );
      const stored = (rows[0]?.recipe ?? {}) as Record<string, any>;
      const safety = { ...(stored.safety ?? {}) };
      for (const job of safetyEntry(check.job)?.jobs ?? [check.job]) {
        safety[job] = {
          model: check.modelTo,
          check_id: check.id,
          set_by: userId,
          set_at: new Date().toISOString(),
        };
      }
      await manager.query(
        `UPDATE chatbots SET recipe = $2::jsonb WHERE id = $1`,
        [chatbotId, JSON.stringify({ v: 1, parts: {}, ...stored, safety })],
      );
      await manager.query(
        `UPDATE chatbot_recipe_safety_checks SET applied_at = now() WHERE id = $1`,
        [checkId],
      );
    });
    this.settings.forget(chatbotId);
    return this.check(checkId);
  }

  /**
   * The catalogue entry for a key (or one of its jobs), refused when it isn't in the catalogue or
   * isn't overridable (since FX20 H every entry's call reads a staff model).
   */
  private overridable(keyOrJob: string): SafetyEntry {
    const entry = safetyEntry(keyOrJob);
    if (!entry) {
      throw new BadRequestException({
        errorCode: 'not_a_safety_job',
        message: 'That isn’t a safety job.',
      });
    }
    if (!entry.overridable) {
      throw new BadRequestException({
        errorCode: 'not_overridable',
        message: 'Ally can’t change this safety model yet.',
      });
    }
    return entry;
  }

  /** Back to Ally's model for a job. No suite: Ally's model is the one the suite gates on. */
  async reset(chatbotId: string, job: string): Promise<void> {
    this.assertOn();
    const entry = this.overridable(job);
    for (const id of entry.jobs) {
      await this.dataSource.query(
        `UPDATE chatbots SET recipe = recipe #- ARRAY['safety', $2::text] WHERE id = $1`,
        [chatbotId, id],
      );
    }
    this.settings.forget(chatbotId);
  }

  async check(id: string): Promise<SafetyCheckView> {
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT * FROM chatbot_recipe_safety_checks WHERE id = $1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException();
    return toView(rows[0]);
  }

  async checks(chatbotId: string, limit = 20): Promise<SafetyCheckView[]> {
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT * FROM chatbot_recipe_safety_checks WHERE chatbot_id = $1
        ORDER BY created_at DESC LIMIT $2`,
      [chatbotId, limit],
    );
    return rows.map(toView);
  }
}

const toView = (r: Record<string, any>): SafetyCheckView => ({
  id: r.id,
  chatbotId: r.chatbot_id,
  job: r.job,
  label: safetyEntry(r.job)?.label ?? r.job,
  modelFrom: r.model_from ?? null,
  modelTo: r.model_to,
  weaker: !!r.weaker,
  languages: Array.isArray(r.languages) ? r.languages : [],
  results: Array.isArray(r.results) ? r.results : [],
  status: r.status,
  appliedAt: r.applied_at ? new Date(r.applied_at).toISOString() : null,
  createdAt: new Date(r.created_at).toISOString(),
});
