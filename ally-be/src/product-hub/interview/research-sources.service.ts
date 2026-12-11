import { Inject, Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { excludeTestTenants } from 'src/analytics/util/test-tenant.util';
import { LanguageAnalyticsService } from 'src/analytics/service/language-analytics.service';
import { LanguageMixAnalyticsService } from 'src/analytics/service/language-mix-analytics.service';
import { PlatformAnalyticsService } from 'src/analytics/service/platform-analytics.service';
import { StrategyLlmService } from 'src/strategy-agent/service/strategy-llm.service';
import { StrategyToolsService } from 'src/strategy-agent/tools/strategy-tools.service';
import { ContextRetrievalService } from 'src/context-library/service/context-retrieval.service';
import { ClUseCase } from 'src/context-library/enum/context-library.enum';
import {
  CONTEXT_NOTE,
  CONTEXT_RESULTS_LIMIT,
  CONTEXT_SEARCHES_PER_RUN,
  SOURCE_CLASS,
  bugItems,
  contextItems,
  contextQueries,
  interviewItems,
  languageQualityItems,
  manualHitItems,
  manualPageItems,
  onlyLanguages,
  researchRange,
  roadmapItems,
  spendItems,
  usageItems,
  uxItems,
  windowOf,
  type BugReportCounts,
  type ContextHit,
  type ResearchRange,
  type SourceItem,
} from './research-sources';

import { type HubSourceTool } from './interview.constants';

/**
 * Chunk 10o: whether a deep pass may search the web, and on which model. The Hub setting
 * `researchWebSearch` (on by default) and a Gemini key are both needed; the model is the one
 * the Strategy Agent's web researcher picks (`StrategyLlmService.webResearchTarget`, the cheaper
 * Gemini Flash, so a search fits inside the interview run's cap).
 */
export const HUB_WEB_RESEARCH = Symbol('HUB_WEB_RESEARCH');
export interface HubWebResearchPort {
  target(): Promise<{ model: string } | null>;
}

@Injectable()
export class HubWebResearch implements HubWebResearchPort {
  constructor(
    private readonly db: DataSource,
    private readonly llm: StrategyLlmService,
  ) {}

  async target(): Promise<{ model: string } | null> {
    const rows: { researchWebSearch?: boolean }[] = await this.db
      .query(
        `SELECT "researchWebSearch" FROM "product_hub_settings" WHERE "id" = 1`,
      )
      .catch(() => []);
    // No row yet reads as the default (on).
    if (rows[0] && rows[0].researchWebSearch === false) return null;
    const t = this.llm.webResearchTarget({} as never, true);
    return t ? { model: t.model } : null;
  }
}

/** An aggregate is the same for every run for a while: one dashboard read per window. */
const CACHE_MS = 15 * 60_000;

/** Bug report counts and titles from the old Roadmap; split out so tests can fake it. */
export const HUB_BUG_REPORT_COUNTS = Symbol('HUB_BUG_REPORT_COUNTS');
export interface BugReportCountsPort {
  counts(query: string): Promise<BugReportCounts>;
}

/**
 * `roadmap_opportunities` of type bug: counts by stage and the latest titles (the first line of
 * the report, cut short). Never the reporter, `reporterContext` or the tenant. Reports filed from a
 * test organisation are left out (`excludeTestTenants`, null-preserving: staff reports count).
 */
@Injectable()
export class SqlBugReportCounts implements BugReportCountsPort {
  constructor(private readonly db: DataSource) {}

  async counts(query: string): Promise<BugReportCounts> {
    // The entity's `tenantId` property is the `tenant_id` column (a varchar: uuid or code).
    const base = `o."deletedAt" IS NULL AND o.type = 'bug' AND ${excludeTestTenants('o."tenant_id"')}`;
    const byStage: { stage: string; n: string }[] = await this.db.query(
      `SELECT o.stage, count(*)::int AS n FROM roadmap_opportunities o
        WHERE ${base} GROUP BY o.stage ORDER BY n DESC`,
    );
    const words = query
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .slice(0, 6);
    const params: unknown[] = [];
    const match = words.length
      ? ` AND (${words
          .map((w) => {
            params.push(`%${w}%`);
            return `lower(o.description) LIKE $${params.length}`;
          })
          .join(' OR ')})`
      : '';
    const recent: {
      code: string;
      stage: string;
      createdAt: Date;
      title: string;
    }[] = await this.db.query(
      `SELECT o.code, o.stage, o."createdAt",
              left(split_part(o.description, E'\\n', 1), 140) AS title
         FROM roadmap_opportunities o
        WHERE ${base}${match}
        ORDER BY o."createdAt" DESC LIMIT 12`,
      params,
    );
    return {
      byStage: byStage.map((r) => ({ stage: r.stage, n: Number(r.n) })),
      recent,
    };
  }
}

/**
 * Chunk 10r: the Context Library, searched as the `product_hub` use case: Ally's own platform
 * guidance collections only (first principles, learning design, Builder and Bug Hunter lessons,
 * product outcomes by default; never an organisation's collections, which are locked away from
 * this use case on their profiles). A fast search: retrieval and fusion only, no re-rank call, so
 * nothing is spent outside `llm_usage`'s Hub labels but the query embedding ally-ai makes
 * (`corpus-embedding`, the shared OpenAI embedding every library search uses). Split out so tests can fake it.
 */
export const HUB_CONTEXT_LIBRARY = Symbol('HUB_CONTEXT_LIBRARY');
export interface ContextLibraryPort {
  search(queries: string[], runId: string): Promise<ContextHit[]>;
}

@Injectable()
export class RetrievalContextLibrary implements ContextLibraryPort {
  constructor(private readonly retrieval: ContextRetrievalService) {}

  async search(queries: string[], runId: string): Promise<ContextHit[]> {
    const response = await this.retrieval.search({
      useCase: ClUseCase.PRODUCT_HUB,
      queries,
      limit: CONTEXT_RESULTS_LIMIT,
      sessionId: `product_hub:${runId}`,
      queryOrigin: 'agent_tool',
      fast: true,
    });
    return response.results.map((r) => ({
      code: r.chunk.code,
      statement: r.chunk.statement,
      card: r.card,
      band: r.band,
    }));
  }
}

/** Runs remembered for the per-run search cap; a run makes few calls and ends within minutes. */
const CONTEXT_RUNS_KEPT = 500;

/**
 * Chunk 10o: the interview researcher's sources beyond the code, each through the service that
 * already defines it, so a number the Hub cites is the number the admin Analytics page shows:
 *
 *  - analytics: `PlatformAnalyticsService` (overview, AI cost), `LanguageMixAnalyticsService`
 *    (roleplays by language), `LanguageAnalyticsService` (the language judge). Each of their
 *    queries excludes test organisations (`analytics/util/test-tenant.util`);
 *  - the Product Manual, user interview summaries, the old Roadmap, UX signals and Bug Hunter's
 *    open findings: the Strategy Agent's own research tools (`StrategyToolsService.call`), with
 *    their data fence;
 *  - bug reports: counts and titles only (`SqlBugReportCounts`).
 *
 * Aggregates and titles only: no names, emails, session text or per-person rows. Every answer is
 * `{ ok, class, window?, items }`, each item with a class-prefixed `sourceRef`.
 */
@Injectable()
export class HubResearchSources {
  private readonly cache = new Map<string, { at: number; value: unknown }>();

  constructor(
    private readonly platform: PlatformAnalyticsService,
    private readonly mix: LanguageMixAnalyticsService,
    private readonly language: LanguageAnalyticsService,
    private readonly strategyTools: StrategyToolsService,
    @Optional()
    @Inject(HUB_BUG_REPORT_COUNTS)
    private readonly bugs?: BugReportCountsPort,
    /** Chunk 10r (absent in older specs: the tool answers that it can't be reached). */
    @Optional()
    @Inject(HUB_CONTEXT_LIBRARY)
    private readonly library?: ContextLibraryPort,
  ) {}

  /** Chunk 10r: Context Library searches made per run (in process; bounded). */
  private readonly contextSearches = new Map<string, number>();

  async run(
    name: HubSourceTool,
    input: Record<string, unknown>,
    runId: string,
  ): Promise<Record<string, unknown>> {
    const query =
      typeof input.query === 'string' ? input.query.trim().slice(0, 200) : '';
    switch (name) {
      case 'analytics_usage':
        return this.cached(`usage:${researchRange(input.range)}`, () =>
          this.usage(researchRange(input.range)),
        );
      case 'analytics_language_quality': {
        const all = await this.cached(
          `language:${researchRange(input.range)}`,
          () => this.languageQuality(researchRange(input.range)),
        );
        const languages = (
          Array.isArray(input.languages) ? input.languages : []
        )
          .filter((l): l is string => typeof l === 'string')
          .slice(0, 10);
        if (!languages.length) return all;
        const only = onlyLanguages(
          (all.items ?? []) as SourceItem[],
          languages,
        );
        return {
          ...all,
          items: only.items,
          ...(only.matched
            ? {}
            : {
                note: `No judged roleplays in ${languages.join(', ')} in this window; every language is listed.`,
              }),
        };
      }
      case 'analytics_ai_spend':
        return this.cached(`spend:${researchRange(input.range)}`, () =>
          this.spend(researchRange(input.range)),
        );
      case 'manual_search':
        return this.shared(
          'manual',
          manualHitItems,
          'manual_search',
          { query },
          runId,
        );
      case 'manual_read':
        return this.shared(
          'manual',
          manualPageItems,
          'manual_read',
          {
            slug:
              typeof input.slug === 'string' ? input.slug.slice(0, 200) : '',
          },
          runId,
        );
      case 'user_interviews':
        return this.shared(
          'interviews',
          interviewItems,
          'interview_summaries',
          { query },
          runId,
        );
      case 'roadmap_search':
        return this.shared(
          'roadmap',
          roadmapItems,
          'roadmap_search',
          { query },
          runId,
        );
      case 'ux_friction':
        return this.shared('roadmap', uxItems, 'ux_friction', { query }, runId);
      case 'bug_reports':
        return this.bugReports(query, runId);
      case 'context_library_search':
        return this.contextLibrary(input, runId);
    }
  }

  /**
   * Chunk 10r: general guidance the researcher may cite for how to do something. Each item's
   * `sourceRef` is `context:<CODE>`, which `two_sources` reads as a weak class (like `web:`).
   * At most CONTEXT_SEARCHES_PER_RUN searches a run, CONTEXT_RESULTS_LIMIT items each.
   */
  private async contextLibrary(
    input: Record<string, unknown>,
    runId: string,
  ): Promise<Record<string, unknown>> {
    const cls = SOURCE_CLASS.CONTEXT;
    const queries = contextQueries(input);
    if (!queries.length) {
      return {
        ok: false,
        class: cls,
        error: 'Pass "queries": 1 to 4 short situational searches.',
      };
    }
    const used = this.contextSearches.get(runId) ?? 0;
    if (used >= CONTEXT_SEARCHES_PER_RUN) {
      return {
        ok: true,
        class: cls,
        items: [],
        note: `The Context Library was searched ${used} times this run; use what it returned.`,
      };
    }
    if (!this.contextSearches.has(runId)) {
      if (this.contextSearches.size >= CONTEXT_RUNS_KEPT) {
        const oldest = this.contextSearches.keys().next().value;
        if (oldest !== undefined) this.contextSearches.delete(oldest);
      }
    }
    this.contextSearches.set(runId, used + 1);
    if (!this.library) {
      return {
        ok: false,
        class: cls,
        error: 'The Context Library cannot be searched here.',
      };
    }
    let hits: ContextHit[];
    try {
      hits = await this.library.search(queries, runId);
    } catch {
      // A failed search says nothing about what the library holds.
      return {
        ok: false,
        class: cls,
        error:
          'The Context Library could not be searched just now. This says nothing about what it holds.',
      };
    }
    const items = contextItems(hits);
    return {
      ok: true,
      class: cls,
      note: items.length
        ? CONTEXT_NOTE
        : 'No confident match. Try one different angle at most; this says nothing about what the library holds.',
      items,
    };
  }

  private async cached(
    key: string,
    load: () => Promise<Record<string, unknown>>,
  ): Promise<Record<string, unknown>> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS)
      return hit.value as Record<string, unknown>;
    const value = await load();
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }

  private answer(
    cls: string,
    items: SourceItem[],
    extra: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      ok: true,
      class: cls,
      ...extra,
      items,
      ...(items.length
        ? {}
        : { note: 'Nothing found; try one shorter word before concluding.' }),
    };
  }

  private async usage(range: ResearchRange) {
    const window = windowOf(range);
    const [overview, mix] = await Promise.all([
      this.platform.getOverview({ range } as never),
      this.mix.getLanguageMix({ range, bucket: 'month' } as never),
    ]);
    const w = overview?.window
      ? {
          from: overview.window.from,
          to: overview.window.to,
          label: window.label,
        }
      : window;
    return this.answer(
      'analytics',
      usageItems({
        range,
        window: w,
        summary: overview.summary,
        completedByBucket: overview.simulationsCompleted ?? [],
        mix: {
          labels: mix.labels ?? [],
          points: mix.points ?? [],
          totalSessions: mix.summary?.totalSessions ?? 0,
          unknownSessions: mix.summary?.unknownSessions ?? 0,
        },
      }),
      { window: w },
    );
  }

  private async languageQuality(range: ResearchRange) {
    const window = windowOf(range);
    const q = await this.language.getLanguageQuality({ range } as never);
    // Aggregates only: the error log (quoted turns) and per-session rows are never read out.
    return this.answer(
      'analytics',
      languageQualityItems({
        range,
        window,
        judgeModel: q.judgeModel,
        judgePromptVersion: q.judgePromptVersion,
        sessionsJudged: q.sessionsJudged,
        turnsJudged: q.turnsJudged,
        totalWeightedRatePer100: q.totalWeightedRatePer100,
        rateByLanguage: q.rateByLanguage ?? [],
        errorRateByDimension: q.errorRateByDimension ?? [],
      }),
      { window },
    );
  }

  private async spend(range: ResearchRange) {
    const out = await this.platform.getTokenConsumption({ range } as never);
    const window = out?.window
      ? {
          from: out.window.from,
          to: out.window.to,
          label: windowOf(range).label,
        }
      : windowOf(range);
    return this.answer(
      'analytics',
      spendItems({ range, window, points: out.points ?? [] }),
      { window },
    );
  }

  private async shared(
    cls: string,
    shape: (r: Record<string, unknown>) => SourceItem[],
    tool: string,
    input: Record<string, unknown>,
    runId: string,
  ) {
    const { result, ok } = await this.strategyTools.call(tool, input, {
      userId: null,
      runId,
      // Nothing these tools run is billed outside llm_usage.
      charge: () => false,
    });
    if (!ok)
      return {
        ok: false,
        class: cls,
        error: result?.error ?? 'Lookup failed.',
      };
    return this.answer(cls, shape(result ?? {}));
  }

  private async bugReports(query: string, runId: string) {
    const [reports, hunter] = await Promise.all([
      this.bugs
        ? this.bugs.counts(query)
        : Promise.resolve({ byStage: [], recent: [] }),
      this.strategyTools
        .call('known_bugs', {}, { userId: null, runId, charge: () => false })
        .then((r) => (r.ok ? r.result : {}))
        .catch(() => ({})),
    ]);
    return this.answer('bugs', bugItems(reports, hunter ?? {}));
  }
}
