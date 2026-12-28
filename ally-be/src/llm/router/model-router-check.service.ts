import { Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { NotificationErrorType } from 'src/notification/type/notification.error.type';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  assessRouterModels,
  describeRouterFinding,
  failingJobs,
  modelsFrom,
  RouterModelFinding,
  RouterModelUse,
  servedByStrictProvider,
  StrictProvider,
  strictProvidersFrom,
} from './model-router-check.util';
import { FAILED_CALL_SQL, LIVE_CALL_SQL } from './model-call-sql';
import { RETIREMENT_ALERT_DAYS } from '../constants/model-retirement.constants';
import {
  assessRetirements,
  codeModelUses,
  describeRetirement,
  ModelUse,
  RetirementFinding,
} from './model-retirement.util';
import { ModelRouterConfigService } from './model-router-config.service';
import { ModelRouterSettingsService } from './model-router-settings.service';
import {
  bareModelId,
  BUILDER_MODEL_ALLOWLIST,
  toOpenRouterModel,
} from './openrouter-model';
import { asPrivacyLevel } from './privacy';
import { ROUTER_TABLE } from './router-table.constants';
import { PrivacyLevel } from './router.types';

const ALL_LEVELS = [
  PrivacyLevel.STRICT,
  PrivacyLevel.STANDARD,
  PrivacyLevel.OPEN,
];
/** The same alert is not posted again within this long. */
const REALERT_AFTER_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * MESH1: the model check for the router, on CM1's pattern (`ModelShutdownService`): it alerts
 * Ally's Slack channel and never fails a request.
 *
 * Daily, with an OpenRouter key set: every model the router may send (the router table, the
 * builder allowlist, and every model the call log saw in the last 7 days, at the levels it was
 * used at) against OpenRouter's public lists. 30 days before an `expiration_date` it alerts; a
 * model past its date, or gone from the list, is stored as expired, and the router stops sending
 * it (it moves to the fallback); a model used at Strict with no zero-retention provider left
 * alerts too.
 *
 * Hourly: a job failing 10% or more of at least 20 calls in the last hour alerts. Counts only.
 */
@Injectable()
export class ModelRouterCheckService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    ModelRouterCheckService.name,
  );
  private readonly lastAlert = new Map<string, number>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: ModelRouterSettingsService,
    private readonly events: EventEmitter2,
    // The screen's model list and job map; optional so a spec can leave it out.
    @Optional() private readonly routerConfig?: ModelRouterConfigService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('daily', 'model-router-check', () =>
      this.checkModels().then(() => undefined),
    );
    scheduledTaskRegistry.register('hourly', 'model-call-failure-rate', () =>
      this.checkFailures().then(() => undefined),
    );
    scheduledTaskRegistry.register('hourly', 'model-call-unpriced', () =>
      this.checkUnpriced().then(() => undefined),
    );
    // FX20 H: end dates from the code's catalogue. Needs no key and runs with the router off.
    scheduledTaskRegistry.register('hourly', 'model-retirement', () =>
      this.checkRetirements().then(() => undefined),
    );
    scheduledTaskRegistry.register(
      'hourly',
      'model-router-strict-providers',
      () => this.checkStrictProviders().then(() => undefined),
    );
  }

  async checkModels(now = new Date()): Promise<RouterModelFinding[]> {
    const openRouter = await this.settings.openRouter();
    if (!openRouter.apiKey) return [];
    let catalogue;
    try {
      catalogue = await this.fetchCatalogue(openRouter.baseUrl);
    } catch (error) {
      this.alert(
        'model-router-check',
        'Model router check failed',
        `Could not read OpenRouter's model lists (${
          error instanceof Error ? error.name : 'error'
        }); router models were not checked`,
        now,
      );
      return [];
    }
    const uses = await this.uses();
    const findings = assessRouterModels(uses, catalogue, now);
    // RO1 D: the Strict providers of every model the router may send at Strict.
    const strictProviders: Record<string, StrictProvider[]> = {};
    for (const use of uses) {
      const providers = catalogue.strictProviders.get(use.model);
      if (use.levels.has(PrivacyLevel.STRICT) && providers?.length)
        strictProviders[use.model] = providers;
    }
    await this.settings.setUnavailableModels({
      strictProviders,
      expired: findings.filter((f) => f.status === 'gone').map((f) => f.model),
      noStrictProvider: findings
        .filter((f) => f.status === 'no_provider')
        .map((f) => f.model),
    });
    if (findings.length) {
      this.alert(
        'model-router-check',
        'Router model needs moving',
        findings.map(describeRouterFinding).join('; '),
        now,
      );
    } else {
      this.logger.info('Model router check: every router model is current');
    }
    return findings;
  }

  /**
   * FX20 H (T20-22): every model Good Bots runs (job defaults, safety models, the allowlist, staff
   * mappings, bots' recipes, and what the call log saw in 7 days) against the code's end dates. 60
   * days before a date it alerts, once a day per model. Unlike `checkModels` it needs no OpenRouter
   * key, so a direct job on a retiring default is seen with the router off.
   */
  async checkRetirements(now = new Date()): Promise<RetirementFinding[]> {
    const uses = [...codeModelUses(), ...(await this.storedModelUses())];
    const findings = assessRetirements(uses, now, RETIREMENT_ALERT_DAYS);
    for (const f of findings) {
      this.alert(
        `model-retirement:${f.model}`,
        'Model retiring soon',
        describeRetirement(f),
        now,
        DAY_MS,
      );
    }
    return findings;
  }

  /** The models only the database knows: staff mappings, bots' recipes, the call log. */
  async storedModelUses(): Promise<ModelUse[]> {
    const out: ModelUse[] = [];
    const table = await this.routerConfig?.table().catch(() => null);
    for (const job of table ?? []) {
      if (job.model)
        out.push({
          model: job.model,
          where: `job ${job.id} (mapped)`,
          kind: 'job_default',
        });
    }
    const recipes: Array<{ id: string; model: string; part: string }> =
      await this.dataSource
        .query(
          `SELECT c.id, p.value->>'model' AS model, 'part ' || p.key AS part
             FROM chatbots c, jsonb_each(coalesce(c.recipe->'parts', '{}'::jsonb)) p
            WHERE p.value->>'model' IS NOT NULL
           UNION ALL
           SELECT c.id, s.value->>'model', 'safety ' || s.key
             FROM chatbots c, jsonb_each(coalesce(c.recipe->'safety', '{}'::jsonb)) s
            WHERE s.value->>'model' IS NOT NULL`,
        )
        .catch(() => []);
    for (const row of recipes) {
      out.push({
        model: row.model,
        where: `bot ${row.id} ${row.part}`,
        kind: 'recipe',
      });
    }
    const seen: Array<{ model: string; job: string }> = await this.dataSource
      .query(
        `SELECT DISTINCT coalesce(model_served, model_requested) AS model, job
           FROM model_calls
          WHERE occurred_at > now() - interval '7 days'
            AND coalesce(model_served, model_requested) IS NOT NULL`,
      )
      .catch(() => []);
    for (const row of seen) {
      out.push({
        model: row.model,
        where: `job ${row.job} (seen)`,
        kind: 'seen',
      });
    }
    return out.map((u) => ({ ...u, model: bareModelId(u.model) }));
  }

  async checkFailures(now = new Date()) {
    const rows: Array<{ job: string; calls: string; failed: string }> =
      await this.dataSource
        .query(
          // RO1 F (M12-4): live traffic only; a hedge's cancelled loser is not a failure.
          `SELECT job, count(*) AS calls, count(*) FILTER (WHERE ${FAILED_CALL_SQL}) AS failed
             FROM model_calls WHERE occurred_at > now() - interval '1 hour'
              AND ${LIVE_CALL_SQL}
            GROUP BY job`,
        )
        .catch(() => []);
    const failing = failingJobs(
      rows.map((row) => ({
        job: row.job,
        calls: Number(row.calls),
        failed: Number(row.failed),
      })),
    );
    for (const job of failing) {
      this.alert(
        `model-call-failures:${job.job}`,
        'Good Bots job failing',
        `${job.job}: ${job.failed} of ${job.calls} model calls failed in the last hour`,
        now,
      );
    }
    return failing;
  }

  /**
   * RO1 E (M12-9): a model call with no price is an alert, never a silent $0. Counts by route and
   * model for the last hour (completions that answered and used tokens); never a message.
   */
  async checkUnpriced(now = new Date()) {
    const rows: Array<{ route: string; model: string | null; calls: string }> =
      await this.dataSource
        .query(
          `SELECT route, coalesce(model_served, model_requested) AS model, count(*) AS calls
             FROM model_calls
            WHERE occurred_at > now() - interval '1 hour'
              AND kind = 'completion' AND ok AND cost_micros IS NULL
              AND input_tokens + output_tokens > 0
            GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 20`,
        )
        .catch(() => []);
    if (rows.length) {
      this.alert(
        'model-call-unpriced',
        'Model calls with no price',
        rows
          .map(
            (row) =>
              `${row.model ?? 'unknown model'} via ${row.route}: ${Number(row.calls)} calls`,
          )
          .join('; '),
        now,
      );
    }
    return rows;
  }

  /**
   * RO1 D (M12-6): every Strict call routed in the last hour was served by one of its model's
   * Strict providers, as the model check listed them. One alert names each model and provider
   * outside the list, with a count: never a message, a bot or a person.
   */
  async checkStrictProviders(now = new Date()) {
    const rows: Array<{
      model: string;
      provider: string | null;
      calls: string;
    }> = await this.dataSource
      .query(
        `SELECT coalesce(model_requested, model_served) AS model,
                  provider_served AS provider, count(*) AS calls
             FROM model_calls
            WHERE occurred_at > now() - interval '1 hour'
              AND route = 'openrouter' AND privacy_level = 'strict' AND ok
            GROUP BY 1, 2`,
      )
      .catch(() => []);
    if (!rows.length) return [];
    const pins =
      (await this.settings.unavailableModels()).strictProviders ??
      new Map<string, readonly StrictProvider[]>();
    const outside = rows.filter(
      (row) =>
        !servedByStrictProvider(
          row.provider,
          pins.get(toOpenRouterModel(row.model)) ?? [],
        ),
    );
    if (outside.length) {
      this.alert(
        'model-router-strict-providers',
        'Strict call served outside the Strict list',
        outside
          .map(
            (row) =>
              `${toOpenRouterModel(row.model)} served by ${row.provider ?? 'an unnamed provider'} (${Number(row.calls)} calls)`,
          )
          .join('; '),
        now,
      );
    }
    return outside;
  }

  /** Every model the router may send, and the levels each is used at. */
  async uses(): Promise<RouterModelUse[]> {
    const byModel = new Map<string, RouterModelUse>();
    const add = (model: string, levels: PrivacyLevel[], where: string) => {
      const id = toOpenRouterModel(model);
      const use = byModel.get(id) ?? {
        model: id,
        levels: new Set<PrivacyLevel>(),
        where: new Set<string>(),
      };
      levels.forEach((level) => use.levels.add(level));
      use.where.add(where);
      byModel.set(id, use);
    };
    const allowlist =
      (await this.routerConfig?.allowlist()) ?? BUILDER_MODEL_ALLOWLIST;
    for (const model of allowlist) {
      add(model, ALL_LEVELS, 'builder allowlist');
    }
    const table = (await this.routerConfig?.table()) ?? ROUTER_TABLE;
    for (const job of table) {
      if (job.path !== 'openrouter') continue;
      if (job.model) add(job.model, ALL_LEVELS, `job ${job.id}`);
      if (job.fallbackModel) {
        add(job.fallbackModel, ALL_LEVELS, `job ${job.id} fallback`);
      }
    }
    const seen: Array<{
      model: string;
      privacy_level: string | null;
      job: string;
    }> = await this.dataSource
      .query(
        `SELECT DISTINCT coalesce(model_requested, model_served) AS model, privacy_level, job
             FROM model_calls
            WHERE occurred_at > now() - interval '7 days' AND kind = 'completion'
              AND coalesce(model_requested, model_served) IS NOT NULL`,
      )
      .catch(() => []);
    for (const row of seen) {
      add(
        row.model,
        row.privacy_level ? [asPrivacyLevel(row.privacy_level)] : [],
        `job ${row.job}`,
      );
    }
    return [...byModel.values()];
  }

  private async fetchCatalogue(baseUrl: string) {
    const get = async (path: string) => {
      const response = await fetch(`${baseUrl}${path}`, {
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as { data?: any[] };
    };
    const [models, zdr] = await Promise.all([
      get('/models'),
      get('/endpoints/zdr'),
    ]);
    return {
      models: modelsFrom(models.data ?? []),
      zeroRetention: new Set<string>(
        (zdr.data ?? []).map(
          (row: { model_id?: string }) => row.model_id ?? '',
        ),
      ),
      strictProviders: strictProvidersFrom(zdr.data ?? []),
    };
  }

  private alert(
    key: string,
    type: string,
    message: string,
    now: Date,
    realertAfterMs = REALERT_AFTER_MS,
  ) {
    this.logger.error(`${type}: ${message}`);
    const last = this.lastAlert.get(key);
    if (last !== undefined && now.getTime() - last < realertAfterMs) return;
    this.lastAlert.set(key, now.getTime());
    this.events.emit('exception', {
      statusCode: 500,
      timestamp: now.toISOString(),
      path: key,
      message,
      type,
    } as NotificationErrorType);
  }
}
