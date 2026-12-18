import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerService } from 'src/logger/logger.service';
import { GlobalSettingsRepository } from 'src/settings/repository/global-settings.repository';
import {
  BUILDER_MODEL_ALLOWLIST,
  OPENROUTER_AUTO,
  toOpenRouterModel,
} from './openrouter-model';
import { ROUTER_TABLE, routerJob } from './router-table.constants';
import { RouterJob } from './router.types';
import { mayRoute } from './recipe/safety-catalogue';

/** Per-job model overrides set from Assistants admin → Models & routing. */
export const MODEL_ROUTER_MAP_SETTING = 'model_router_map';
/** The jobs on OpenRouter, set from the screen (replaces `MODEL_ROUTER_JOBS` once written). */
export const MODEL_ROUTER_JOBS_SETTING = 'model_router_jobs';
/** The models admins may map and builders may choose. */
export const MODEL_ROUTER_ALLOWLIST_SETTING = 'model_router_allowlist';

const CACHE_MS = 60_000;

export interface JobOverride {
  model?: string | null;
  fallbackModel?: string | null;
  setBy: number;
  setAt: string;
}

/** MESH5: why Ally's default for a job changed (its history row). */
export interface DefaultChange {
  why: 'manual' | 'proposal' | 'rollback';
  proposalId?: string | null;
}

/** Who last changed a list, and when. */
export interface Changed {
  setBy: number | null;
  setAt: string | null;
}

export interface RouterConfig {
  overrides: ReadonlyMap<string, JobOverride>;
  /** Null until the screen first saves it: the env list applies. */
  jobsOn: ReadonlySet<string> | null;
  jobsChanged: Changed;
  /** Null until the screen first saves it: the code's allowlist applies. */
  allowlist: readonly string[] | null;
  allowlistChanged: Changed;
}

const EMPTY: RouterConfig = {
  overrides: new Map(),
  jobsOn: null,
  jobsChanged: { setBy: null, setAt: null },
  allowlist: null,
  allowlistChanged: { setBy: null, setAt: null },
};

/** A job as the router uses it: the code row with the screen's override applied. */
export const effectiveJob = (
  job: RouterJob,
  overrides: ReadonlyMap<string, JobOverride>,
): RouterJob => {
  // Crisis and safety models change only in code (after the crisis suite).
  if (job.crisis || job.safety || job.path !== 'openrouter') return job;
  const o = overrides.get(job.id);
  if (!o) return job;
  // Null or absent: the code's model (the screen's "Code default").
  return {
    ...job,
    model: o.model ?? job.model,
    fallbackModel: o.fallbackModel ?? job.fallbackModel,
  };
};

/** Whether the screen may change this job's models. */
export const jobEditable = (job: RouterJob): boolean =>
  job.path === 'openrouter' && !job.crisis && !job.safety;

const isRoutable = (model: string): boolean => {
  const id = toOpenRouterModel(model);
  return id !== OPENROUTER_AUTO && !id.startsWith('openrouter/');
};

/**
 * MESH1: the router settings Ally admins change from Assistants admin → Models & routing,
 * kept in `global_settings` with who and when. The code (`ROUTER_TABLE`,
 * `BUILDER_MODEL_ALLOWLIST`, `MODEL_ROUTER_JOBS`) is the default and the reset point.
 * Read at most once a minute per process, so a change reaches every call within 60 s.
 * A failed read keeps the last known settings (the code defaults at first).
 */
@Injectable()
export class ModelRouterConfigService {
  private readonly logger = LoggerService.getInstance(
    ModelRouterConfigService.name,
  );
  private cache?: { at: number; value: RouterConfig };

  constructor(
    private readonly env: ConfigService,
    private readonly globalSettings: GlobalSettingsRepository,
  ) {}

  async config(): Promise<RouterConfig> {
    const now = Date.now();
    if (this.cache && now - this.cache.at < CACHE_MS) return this.cache.value;
    try {
      const rows = await this.globalSettings.find({
        where: [
          { name: MODEL_ROUTER_MAP_SETTING },
          { name: MODEL_ROUTER_JOBS_SETTING },
          { name: MODEL_ROUTER_ALLOWLIST_SETTING },
        ],
      });
      const by = new Map(rows.map((row) => [row.name, row.value]));
      const value = parseRouterConfig(
        by.get(MODEL_ROUTER_MAP_SETTING),
        by.get(MODEL_ROUTER_JOBS_SETTING),
        by.get(MODEL_ROUTER_ALLOWLIST_SETTING),
      );
      this.cache = { at: now, value };
      return value;
    } catch (error) {
      this.logger.warn(
        `Router settings unavailable; keeping the last known (${
          error instanceof Error ? error.name : 'error'
        })`,
      );
      return this.cache?.value ?? EMPTY;
    }
  }

  /** The effective router table: code rows with the screen's overrides. */
  async table(): Promise<RouterJob[]> {
    const { overrides } = await this.config();
    return ROUTER_TABLE.map((job) => effectiveJob(job, overrides));
  }

  async job(id: string): Promise<RouterJob | undefined> {
    const job = routerJob(id);
    return job ? effectiveJob(job, (await this.config()).overrides) : undefined;
  }

  /** The jobs on OpenRouter: the screen's list once saved, else `MODEL_ROUTER_JOBS`. */
  async jobsOn(): Promise<Set<string>> {
    const saved = (await this.config()).jobsOn;
    if (saved) return new Set(saved);
    return new Set(
      String(this.env.get<string>('MODEL_ROUTER_JOBS') ?? '')
        .split(',')
        .map((job) => job.trim())
        .filter(Boolean),
    );
  }

  /** The model list: the screen's once saved, else the code's. OpenRouter ids. */
  async allowlist(): Promise<readonly string[]> {
    return (await this.config()).allowlist ?? BUILDER_MODEL_ALLOWLIST;
  }

  async setJobModels(
    jobId: string,
    models: { model?: string | null; fallbackModel?: string | null },
    userId: number,
    /** MESH5: why the default changed, for its history (an approved proposal, a roll back). */
    because: DefaultChange = { why: 'manual' },
  ): Promise<RouterJob> {
    const job = this.editableJob(jobId);
    const allowlist = await this.allowlist();
    for (const model of [models.model, models.fallbackModel]) {
      if (model && !allowlist.includes(toOpenRouterModel(model))) {
        throw new BadRequestException(
          `${model} is not on the model list. Add it to the list first.`,
        );
      }
    }
    const { overrides } = await this.config();
    const next = new Map(overrides);
    const current = next.get(jobId);
    const entry: JobOverride = {
      ...(current ?? {}),
      ...(models.model !== undefined
        ? { model: models.model ? toOpenRouterModel(models.model) : null }
        : {}),
      ...(models.fallbackModel !== undefined
        ? {
            fallbackModel: models.fallbackModel
              ? toOpenRouterModel(models.fallbackModel)
              : null,
          }
        : {}),
      setBy: userId,
      setAt: new Date().toISOString(),
    };
    next.set(jobId, entry);
    await this.write(
      MODEL_ROUTER_MAP_SETTING,
      Object.fromEntries(next),
      userId,
    );
    if (models.model !== undefined) {
      await this.history(
        jobId,
        current?.model ?? null,
        entry.model ?? null,
        userId,
        because,
      );
    }
    this.logger.warn(
      `Router map: ${jobId} → model ${entry.model ?? 'code default'}, fallback ${
        entry.fallbackModel ?? 'code default'
      } (was ${current?.model ?? 'code default'} / ${
        current?.fallbackModel ?? 'code default'
      }; user ${userId})`,
    );
    return effectiveJob(job, next);
  }

  async resetJob(jobId: string, userId: number): Promise<RouterJob> {
    const job = this.editableJob(jobId);
    const { overrides } = await this.config();
    if (!overrides.has(jobId)) return job;
    const next = new Map(overrides);
    next.delete(jobId);
    await this.write(
      MODEL_ROUTER_MAP_SETTING,
      Object.fromEntries(next),
      userId,
    );
    const before = overrides.get(jobId)?.model ?? null;
    if (before) await this.history(jobId, before, null, userId);
    this.logger.warn(
      `Router map: ${jobId} reset to code default (user ${userId})`,
    );
    return job;
  }

  async setJobOn(
    jobId: string,
    on: boolean,
    userId: number,
  ): Promise<Set<string>> {
    const job = routerJob(jobId);
    if (!job || job.path !== 'openrouter') {
      throw new BadRequestException(
        `${jobId} is not an Assistants job that can go through OpenRouter.`,
      );
    }
    // RO1 C: a crisis or safety job is never switched on here; only the safety catalogue routes it.
    if (on && !mayRoute(jobId)) {
      throw new BadRequestException({
        errorCode: 'crisis_always_direct',
        message: `${jobId} is a crisis or safety job: it always goes direct.`,
      });
    }
    const jobs = await this.jobsOn();
    if (on) jobs.add(jobId);
    else jobs.delete(jobId);
    await this.write(
      MODEL_ROUTER_JOBS_SETTING,
      {
        jobs: [...jobs].sort(),
        setBy: userId,
        setAt: new Date().toISOString(),
      },
      userId,
    );
    this.logger.warn(
      `Router jobs: ${jobId} ${on ? 'on OpenRouter' : 'direct'} (user ${userId})`,
    );
    return jobs;
  }

  async setAllowlist(
    models: string[],
    userId: number,
  ): Promise<readonly string[]> {
    const list = [...new Set(models.map((m) => toOpenRouterModel(m.trim())))]
      .filter(Boolean)
      .sort();
    const refused = list.filter((m) => !isRoutable(m));
    if (refused.length) {
      throw new BadRequestException(
        `${refused.join(', ')} can't be on the list: OpenRouter's own picks are for the test bench only.`,
      );
    }
    if (!list.length) {
      throw new BadRequestException('The model list needs at least one model.');
    }
    const { overrides } = await this.config();
    const inUse = [...overrides.entries()].flatMap(([job, o]) =>
      [o.model, o.fallbackModel]
        .filter((m): m is string => !!m && !list.includes(m))
        .map((m) => `${m} (${job})`),
    );
    if (inUse.length) {
      throw new BadRequestException(
        `Move these jobs to another model first: ${inUse.join(', ')}.`,
      );
    }
    await this.write(
      MODEL_ROUTER_ALLOWLIST_SETTING,
      { models: list, setBy: userId, setAt: new Date().toISOString() },
      userId,
    );
    this.logger.warn(
      `Router model list saved: ${list.join(', ')} (user ${userId})`,
    );
    return list;
  }

  private editableJob(jobId: string): RouterJob {
    const job = routerJob(jobId);
    if (!job) {
      throw new BadRequestException(`${jobId} is not an Assistants job.`);
    }
    if (!jobEditable(job)) {
      throw new BadRequestException(
        job.path !== 'openrouter'
          ? `${jobId} always stays with its vendor.`
          : `${jobId} is a crisis or safety job: its model changes only in code, after the crisis suite passes.`,
      );
    }
    return job;
  }

  /**
   * MESH5 §2e: one row per change of Ally's default model for a job (null: the code's model), so
   * any change can be seen and an approved proposal rolled back. A failed write is logged, never
   * thrown: the change itself is already saved.
   */
  private async history(
    jobId: string,
    before: string | null,
    after: string | null,
    userId: number,
    because: DefaultChange = { why: 'manual' },
  ): Promise<void> {
    if (before === after) return;
    try {
      await this.globalSettings.manager?.query(
        `INSERT INTO model_router_default_history (job, before_model, after_model, why, proposal_id, by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [jobId, before, after, because.why, because.proposalId ?? null, userId],
      );
    } catch (error) {
      this.logger.warn(
        `Router map history: ${jobId} not recorded (${error instanceof Error ? error.name : 'error'})`,
      );
    }
  }

  private async write(
    name: string,
    value: Record<string, unknown>,
    userId: number,
  ): Promise<void> {
    const existing = await this.globalSettings.findOne({ where: { name } });
    const stored = value as Record<string, any>;
    if (existing) {
      await this.globalSettings.update(
        { id: existing.id },
        { value: stored, updatedBy: userId },
      );
    } else {
      await this.globalSettings.save(
        this.globalSettings.create({
          name,
          value: stored,
          createdBy: userId,
          updatedBy: userId,
        }),
      );
    }
    this.cache = undefined;
  }
}

/** The stored rows, read defensively: anything malformed is ignored. */
export const parseRouterConfig = (
  map: unknown,
  jobs: unknown,
  allowlist: unknown,
): RouterConfig => {
  const overrides = new Map<string, JobOverride>();
  for (const [jobId, raw] of Object.entries(
    (map ?? {}) as Record<string, any>,
  )) {
    const job = routerJob(jobId);
    if (!job || !jobEditable(job) || !raw || typeof raw !== 'object') continue;
    const model = (v: unknown) =>
      typeof v === 'string' && v.trim() && isRoutable(v)
        ? v.trim()
        : v === null
          ? null
          : undefined;
    overrides.set(jobId, {
      model: model(raw.model),
      fallbackModel: model(raw.fallbackModel),
      setBy: Number(raw.setBy ?? 0),
      setAt: String(raw.setAt ?? ''),
    });
  }
  const j = jobs as { jobs?: unknown; setBy?: unknown; setAt?: unknown } | null;
  const a = allowlist as {
    models?: unknown;
    setBy?: unknown;
    setAt?: unknown;
  } | null;
  const strings = (v: unknown) =>
    Array.isArray(v)
      ? v.filter((s): s is string => typeof s === 'string' && !!s.trim())
      : null;
  const jobList = strings(j?.jobs);
  const modelList = strings(a?.models)?.filter(isRoutable) ?? null;
  const changed = (row: { setBy?: unknown; setAt?: unknown } | null) => ({
    setBy: typeof row?.setBy === 'number' ? row.setBy : null,
    setAt: typeof row?.setAt === 'string' ? row.setAt : null,
  });
  return {
    overrides,
    jobsOn: jobList ? new Set(jobList) : null,
    jobsChanged: changed(j),
    allowlist: modelList && modelList.length ? modelList : null,
    allowlistChanged: changed(a),
  };
};
