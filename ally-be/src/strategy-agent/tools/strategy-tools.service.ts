import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  BUILDER_WIKI_REPO,
  isBuilderReadableRepo,
} from 'src/builder/constants/builder-repos.constants';
import { BuilderEvidenceService } from 'src/builder/service/builder-evidence.service';
import { CodeToolsService } from 'src/builder/service/code-tools.service';
import { CostReportService } from 'src/billing/service/cost-report.service';
import { ClUseCase } from 'src/context-library/enum/context-library.enum';
import {
  ContextToolNames,
  ContextToolsService,
  contextToolDefinitions,
} from 'src/context-library/service/context-tools.service';
import { AgentLoopToolOutcome } from 'src/llm-agent/runtime/agent-tool-loop';
import { AgentToolDefinition } from 'src/llm-agent/type/agent-llm.type';
import { LoggerService } from 'src/logger/logger.service';
import { ManualPageService } from 'src/product-manual/service/manual-page.service';
import { ManualSearchService } from 'src/product-manual/service/manual-search.service';
import {
  STRATEGY_BUDGET,
  STRATEGY_RUNTIME,
} from '../constants/strategy-agent.constants';
import {
  StrategyTargetOrgType,
  StrategyTargetRegion,
} from '../enum/strategy-agent.enum';
import { StrategyEvidenceService } from '../service/strategy-evidence.service';
import { StrategyTargetsService } from '../service/strategy-targets.service';
import { fenceScrub, fenceScrubDeep } from '../util/strategy-fence.util';

/** The Context Library's principle tools, under the strategy agent's own use case. */
export const STRATEGY_PRINCIPLE_TOOLS: ContextToolNames = {
  search: 'principles_search',
  get: 'principles_get',
  libraryLabel: "the team's first principles and product outcomes",
  noun: 'principle',
  nounPlural: 'principles',
  when:
    'Search when judging whether a strategy choice is sound (focus, trade-offs, what to measure, ' +
    'how to win) and before asking the owner anything a principle could settle.',
};

export interface StrategyToolContext {
  /** A user the shared services act as (the owner): analytics needs one. */
  userId: number | null;
  runId: string | null;
  /** Books spend billed outside llm_usage; false when the run's cap cannot take it. */
  charge(usd: number): boolean;
}

const str = (value: unknown, max = 300) =>
  String(value ?? '')
    .trim()
    .slice(0, max);

const bound = (value: unknown): string => {
  const text = JSON.stringify(value ?? { ok: true });
  return text.length <= STRATEGY_RUNTIME.TOOL_RESULT_MAX_CHARS
    ? text
    : `${text.slice(0, STRATEGY_RUNTIME.TOOL_RESULT_MAX_CHARS)}… [truncated: narrow the lookup]`;
};

const count = (list: unknown, one: string, many = `${one}s`) => {
  const n = Array.isArray(list) ? list.length : 0;
  return n ? `${n} ${n === 1 ? one : many}` : `No ${many}`;
};

/**
 * The research tools (spec §5). Read-only, and every result passes the data fence: it is scrubbed
 * of contact details and secrets before a model sees it, and sources that hold personal data are
 * reached only through summary-level views (interview summaries without names or transcripts,
 * roleplay themes instead of session messages). A failed lookup returns `ok: false` with a reason
 * the model can read, never a throw, so a model does not mistake an error for an empty source.
 */
@Injectable()
export class StrategyToolsService {
  private readonly logger = LoggerService.getInstance(
    StrategyToolsService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly manualSearch: ManualSearchService,
    private readonly manualPages: ManualPageService,
    private readonly github: CodeToolsService,
    private readonly builderEvidence: BuilderEvidenceService,
    private readonly costs: CostReportService,
    private readonly principles: ContextToolsService,
    private readonly evidence: StrategyEvidenceService,
    private readonly targets: StrategyTargetsService,
  ) {}

  definitions(): AgentToolDefinition[] {
    const q = (description: string) => ({
      type: 'object',
      properties: { query: { type: 'string', description } },
      required: ['query'],
    });
    const repoPath = {
      type: 'object',
      properties: {
        repo: { type: 'string', description: 'Repository name, e.g. ally-be.' },
        path: {
          type: 'string',
          description: 'File or folder path inside the repository.',
        },
      },
      required: ['repo'],
    };
    return [
      {
        name: 'manual_search',
        description:
          "Search the Product Manual, Ally's plain-language guide to every screen and feature. Start here to learn what the product does.",
        input_schema: q(
          'A few words, e.g. "roleplay scoring" or "WhatsApp bot".',
        ),
      },
      {
        name: 'manual_read',
        description:
          'Read one Product Manual page by its slug (from manual_search).',
        input_schema: {
          type: 'object',
          properties: { slug: { type: 'string' } },
          required: ['slug'],
        },
      },
      {
        name: 'code_search',
        description:
          'Search the code of the Ally repositories for how something is built. Good for checking whether a capability really exists.',
        input_schema: {
          type: 'object',
          properties: {
            query: { type: 'string' },
            repo: {
              type: 'string',
              description: 'Optional repository name to narrow the search.',
            },
          },
          required: ['query'],
        },
      },
      {
        name: 'code_read',
        description: 'Read one file of a repository.',
        input_schema: { ...repoPath, required: ['repo', 'path'] },
      },
      {
        name: 'code_tree',
        description: 'List the files in a repository folder.',
        input_schema: repoPath,
      },
      {
        name: 'wiki_search',
        description:
          'Search the developer wiki (platform overview, architecture, concepts).',
        input_schema: q('A few words.'),
      },
      {
        name: 'wiki_read',
        description:
          'Read one developer wiki page by path, e.g. wiki/platform/overview.md.',
        input_schema: {
          type: 'object',
          properties: { path: { type: 'string' } },
          required: ['path'],
        },
      },
      {
        name: 'analytics_ask',
        description:
          'Ask the analytics agent one question about usage in plain words (per-partner usage, adoption, retention, volumes). It writes and runs the query. Costs money: ask specific, high-value questions only.',
        input_schema: {
          type: 'object',
          properties: { question: { type: 'string' } },
          required: ['question'],
        },
      },
      {
        name: 'ux_friction',
        description:
          'What telemetry says people struggle with: friction findings and suggestions.',
        input_schema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Optional area, e.g. "onboarding".',
            },
          },
        },
      },
      {
        name: 'known_bugs',
        description: 'Open bug findings, optionally for one repository.',
        input_schema: {
          type: 'object',
          properties: { repo: { type: 'string' } },
        },
      },
      {
        name: 'roadmap_search',
        description:
          'Search the product roadmap (ideas, planned and released work) by keyword. Shows what the team is building and has built.',
        input_schema: q('A few words.'),
      },
      {
        name: 'interview_summaries',
        description:
          'Summaries of customer and user interviews (no names, no transcripts). What customers said they need.',
        input_schema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Optional keyword.' },
          },
        },
      },
      {
        name: 'business_numbers',
        description:
          'Cost figures: monthly AI and messaging costs, cost per conversation. (Plans and seats were retired on 4 Dec 2026: credits are the only limit.)',
        input_schema: {
          type: 'object',
          properties: {
            view: { type: 'string', enum: ['overview', 'per_unit'] },
          },
          required: ['view'],
        },
      },
      ...(contextToolDefinitions(
        STRATEGY_PRINCIPLE_TOOLS,
      ) as AgentToolDefinition[]),
      {
        name: 'roleplay_themes',
        description:
          'De-identified themes from recent counsellor roleplay sessions across partners (what learners practise and struggle with). Counts only, no session text.',
        input_schema: { type: 'object', properties: {} },
      },
      {
        name: 'evidence_search',
        description:
          'Search what the agent has already found (the evidence ledger), before researching again.',
        input_schema: q('A few words.'),
      },
      {
        name: 'target_orgs',
        description:
          "The owner's list of organisations Ally wants as clients: organisation names and tags only. " +
          'view=segments counts them by type, region, size and whether they train counsellors, with the ' +
          "owner's focus segment; view=top lists the best fits researched so far; view=search finds one by name.",
        input_schema: {
          type: 'object',
          properties: {
            view: { type: 'string', enum: ['segments', 'top', 'search'] },
            query: {
              type: 'string',
              description: 'Part of a name (view=search).',
            },
            orgType: {
              type: 'string',
              enum: Object.values(StrategyTargetOrgType),
              description: 'Only this type (view=top).',
            },
            region: {
              type: 'string',
              enum: Object.values(StrategyTargetRegion),
              description: 'Only this region (view=top).',
            },
          },
          required: ['view'],
        },
      },
    ];
  }

  describe(name: string, input: Record<string, any>): string {
    const q = `"${str(input?.query ?? input?.question ?? input?.slug ?? input?.path, 80)}"`;
    switch (name) {
      case 'manual_search':
        return `Searching the Product Manual for ${q}`;
      case 'manual_read':
        return `Reading manual page ${q}`;
      case 'code_search':
        return `Searching the code for ${q}`;
      case 'code_read':
        return `Reading ${str(input?.repo, 40)}/${str(input?.path, 120)}`;
      case 'code_tree':
        return `Browsing ${str(input?.repo, 40)}`;
      case 'wiki_search':
        return `Searching the wiki for ${q}`;
      case 'wiki_read':
        return `Reading wiki page ${q}`;
      case 'analytics_ask':
        return `Asking analytics: ${str(input?.question, 140)}`;
      case 'ux_friction':
        return 'Checking UX friction signals';
      case 'known_bugs':
        return 'Checking known bugs';
      case 'roadmap_search':
        return `Searching the roadmap for ${q}`;
      case 'interview_summaries':
        return 'Reading interview summaries';
      case 'business_numbers':
        return 'Reading revenue and cost figures';
      case 'principles_search':
      case 'principles_get':
        return 'Looking up principles';
      case 'roleplay_themes':
        return 'Reading roleplay themes';
      case 'evidence_search':
        return `Checking what is already known about ${q}`;
      case 'target_orgs':
        return input?.view === 'search'
          ? `Looking for ${q} on the target list`
          : 'Reading the target organisation list';
      default:
        return `Running ${name}`;
    }
  }

  /**
   * One tool's fenced result as an object: what `execute` hands the in-process loop (before it
   * bounds it to a string), and what the agent gateway answers. Throws when the source throws.
   */
  async call(
    name: string,
    input: Record<string, any>,
    ctx: StrategyToolContext,
  ): Promise<{ result: any; summary: string; ok: boolean }> {
    const { result, summary } = await this.run(name, input ?? {}, ctx);
    const scrubbed = fenceScrubDeep(result);
    const ok = (scrubbed as { ok?: boolean })?.ok !== false;
    return {
      result: scrubbed,
      summary: ok
        ? summary
        : `Couldn't check: ${str((scrubbed as { error?: string })?.error, 160)}`,
      ok,
    };
  }

  async execute(
    name: string,
    input: Record<string, any>,
    ctx: StrategyToolContext,
  ): Promise<AgentLoopToolOutcome> {
    try {
      const { result, summary, ok } = await this.call(name, input, ctx);
      return { modelResult: bound(result), summary, ok };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[STRATEGY_AGENT] Tool ${name} failed: ${message}`);
      return {
        modelResult: JSON.stringify({
          ok: false,
          error: fenceScrub(message).slice(0, 300),
        }),
        summary: `Couldn't check: ${fenceScrub(message).slice(0, 160)}`,
        ok: false,
      };
    }
  }

  private async run(
    name: string,
    input: Record<string, any>,
    ctx: StrategyToolContext,
  ): Promise<{ result: any; summary: string }> {
    switch (name) {
      case 'manual_search': {
        const hits = await this.manualSearch.search(str(input.query), 8);
        return {
          result: {
            ok: true,
            hits: hits.map((h) => ({
              slug: h.slug,
              title: h.title,
              parent: h.parentTitle,
              snippet: h.snippet.replace(/<\/?mark>/g, ''),
            })),
          },
          summary: count(hits, 'manual page'),
        };
      }
      case 'manual_read': {
        const page = await this.manualPages.detail(str(input.slug, 200));
        if (!page)
          return {
            result: { ok: false, error: 'No page with that slug.' },
            summary: '',
          };
        return {
          result: {
            ok: true,
            slug: page.slug,
            title: page.title,
            body: page.body.slice(0, 9000),
            children: page.children.map((c) => ({
              slug: c.slug,
              title: c.title,
            })),
          },
          summary: `Read ${page.title}`,
        };
      }
      case 'code_search': {
        const repo = input.repo ? str(input.repo, 80) : undefined;
        const found = await this.github.searchCode(str(input.query), repo);
        return {
          result: found,
          summary: count(found?.results, 'matching file'),
        };
      }
      case 'code_read': {
        const repo = str(input.repo, 80);
        if (!isBuilderReadableRepo(repo)) {
          return {
            result: { ok: false, error: 'That repository is not readable.' },
            summary: '',
          };
        }
        return {
          result: await this.github.readFile(repo, str(input.path, 300)),
          summary: 'Read',
        };
      }
      case 'code_tree': {
        const repo = str(input.repo, 80);
        const tree = await this.github.repoTree(
          repo,
          input.path ? str(input.path, 300) : undefined,
        );
        return { result: tree, summary: count(tree?.files, 'file') };
      }
      case 'wiki_search': {
        const found = await this.github.searchCode(
          str(input.query),
          BUILDER_WIKI_REPO,
        );
        return { result: found, summary: count(found?.results, 'page') };
      }
      case 'wiki_read':
        return {
          result: await this.github.readFile(
            BUILDER_WIKI_REPO,
            str(input.path, 300),
          ),
          summary: 'Read',
        };
      case 'analytics_ask': {
        if (!ctx.userId) {
          return {
            result: {
              ok: false,
              error: 'Analytics needs an owner; none is set yet.',
            },
            summary: '',
          };
        }
        if (!ctx.charge(STRATEGY_BUDGET.ANALYTICS_ASK_USD)) {
          return {
            result: {
              ok: false,
              error: 'Not enough budget left in this run for analytics.',
            },
            summary: '',
          };
        }
        const answer = await this.builderEvidence.analyticsAsk(
          str(input.question, 600),
          ctx.userId,
        );
        return {
          result: {
            ok: answer?.ok !== false,
            outcome: answer?.outcome,
            answer: answer?.answer ?? null,
            message: answer?.message ?? null,
            rowCount: answer?.rowCount ?? 0,
            caveats: answer?.caveats ?? [],
            error: answer?.error,
          },
          summary: answer?.answer
            ? str(answer.answer, 160)
            : `Analytics: ${answer?.outcome ?? 'no answer'}`,
        };
      }
      case 'ux_friction': {
        const out = await this.builderEvidence.uxSignals(
          input.query ? str(input.query) : undefined,
        );
        return {
          result: out,
          summary: count(out?.findings, 'friction finding'),
        };
      }
      case 'known_bugs': {
        const out = await this.builderEvidence.openFindings(
          input.repo ? str(input.repo, 80) : undefined,
        );
        return { result: out, summary: count(out?.findings, 'open finding') };
      }
      case 'roadmap_search':
        return this.roadmapSearch(str(input.query));
      case 'interview_summaries':
        return this.interviewSummaries(input.query ? str(input.query) : '');
      case 'business_numbers':
        return this.businessNumbers(str(input.view, 20));
      case 'principles_search': {
        const out = await this.principles.runSearch(
          ClUseCase.STRATEGY_AGENT,
          STRATEGY_PRINCIPLE_TOOLS,
          input,
          {
            sessionId: `strategy:${ctx.runId ?? 'none'}`,
          },
        );
        return { result: out.modelResult, summary: out.summary };
      }
      case 'principles_get': {
        const out = await this.principles.runGet(
          ClUseCase.STRATEGY_AGENT,
          STRATEGY_PRINCIPLE_TOOLS,
          input,
          {
            sessionId: `strategy:${ctx.runId ?? 'none'}`,
          },
        );
        return { result: out.modelResult, summary: out.summary };
      }
      case 'roleplay_themes':
        return this.roleplayThemes();
      case 'target_orgs': {
        const result = await this.targets.forAgent(str(input.view, 20), {
          query: str(input.query, 100),
          orgType: str(input.orgType, 20),
          region: str(input.region, 20),
        });
        const list = (result as { organisations?: unknown[] }).organisations;
        return {
          result,
          summary: list
            ? count(list, 'organisation')
            : `${(result as { onList?: number }).onList ?? 0} organisations on the list`,
        };
      }
      case 'evidence_search': {
        const rows = await this.evidence.search(str(input.query), 10);
        return {
          result: {
            ok: true,
            evidence: rows.map((e) => ({
              id: e.id,
              sourceType: e.sourceType,
              claim: e.claim,
              confidence: Number(e.confidence),
              observedAt: e.observedAt,
            })),
          },
          summary: count(rows, 'known fact'),
        };
      }
      default:
        return {
          result: { ok: false, error: `Unknown tool "${name}".` },
          summary: '',
        };
    }
  }

  private async roadmapSearch(
    query: string,
  ): Promise<{ result: any; summary: string }> {
    const words = query
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .slice(0, 6);
    const params: unknown[] = [];
    const where = words.length
      ? words
          .map((w) => {
            params.push(`%${w}%`);
            return `(lower(o.description) LIKE $${params.length} OR lower(o.code) LIKE $${params.length} OR lower(o."productGoal") LIKE $${params.length})`;
          })
          .join(' OR ')
      : 'TRUE';
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT o.code, o.type, o.stage, o."productGoal", o."releasedAt", left(o.description, 400) AS description
         FROM roadmap_opportunities o
        WHERE o."deletedAt" IS NULL AND (${where})
        ORDER BY o."updatedAt" DESC LIMIT 15`,
      params,
    );
    return {
      result: {
        ok: true,
        matches: rows,
        ...(rows.length
          ? {}
          : {
              note: 'Nothing matched; try one shorter word before concluding.',
            }),
      },
      summary: count(rows, 'roadmap item'),
    };
  }

  /** Summary-level only (spec §5 fence): never the interviewee or the transcript. */
  private async interviewSummaries(
    query: string,
  ): Promise<{ result: any; summary: string }> {
    const params: unknown[] = [];
    let where = 'n."deletedAt" IS NULL';
    if (query) {
      params.push(`%${query.toLowerCase()}%`);
      where += ` AND (lower(n.title) LIKE $1 OR lower(n.summary) LIKE $1)`;
    }
    const rows: Array<{ title: string; summary: string; createdAt: Date }> =
      await this.dataSource.query(
        `SELECT n.title, left(n.summary, 1500) AS summary, n."createdAt"
         FROM roadmap_interview_notes n WHERE ${where}
        ORDER BY n."createdAt" DESC LIMIT 12`,
        params,
      );
    return {
      result: {
        ok: true,
        interviews: rows.map((r) => ({
          title: r.title,
          date: r.createdAt,
          summary: r.summary,
        })),
        ...(rows.length
          ? {}
          : {
              note: query
                ? 'Nothing matched that keyword.'
                : 'No interview notes yet.',
            }),
      },
      summary: count(rows, 'interview summary', 'interview summaries'),
    };
  }

  private async businessNumbers(
    view: string,
  ): Promise<{ result: any; summary: string }> {
    const now = new Date();
    const period = { from: new Date(now.getTime() - 90 * 86_400_000), to: now };
    if (view === 'plans') {
      // CR4: plans, seats and their prices are retired; credits are the only limit.
      return {
        result: {
          ok: true,
          note: 'Plans and seats were retired on 4 Dec 2026: credits are the only limit, so there are no plan prices or margins.',
        },
        summary: 'Plans are retired',
      };
    }
    if (view === 'per_unit') {
      return {
        result: {
          ok: true,
          periodDays: 90,
          ...(await this.costs.perUnit(period)),
        },
        summary: 'Read cost per conversation',
      };
    }
    const [overview, trend] = await Promise.all([
      this.costs.overview(now),
      this.costs.trend(90, now),
    ]);
    return {
      result: { ok: true, overview, trend },
      summary: 'Read cost overview',
    };
  }

  private async roleplayThemes(): Promise<{ result: any; summary: string }> {
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT theme, description, "sessionCount", "orgCount", "windowStart", "windowEnd"
         FROM strategy_roleplay_themes
        WHERE "createdAt" >= now() - interval '45 days'
        ORDER BY "sessionCount" DESC LIMIT 20`,
    );
    return {
      result: {
        ok: true,
        themes: rows,
        ...(rows.length ? {} : { note: 'No themes have been extracted yet.' }),
      },
      summary: count(rows, 'theme'),
    };
  }
}
