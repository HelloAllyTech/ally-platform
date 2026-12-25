import { randomUUID } from 'crypto';
import { Inject, Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { AgentGatewayRegistry } from 'src/agent-gateway/agent-gateway.service';
import {
  AgentGatewayRefusal,
  type AgentGatewayCallContext,
  type AgentGatewayCallRecord,
  type AgentGatewayTool,
} from 'src/agent-gateway/agent-gateway.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { CodeToolsService } from 'src/builder/service/code-tools.service';
import { LoggerService } from 'src/logger/logger.service';
import { fenceScrubDeep } from 'src/strategy-agent/util/strategy-fence.util';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';
import type { ModelVerdict } from '../old-roadmap/old-roadmap.rules';
import { PieceStateService } from '../pieces/piece-state.service';
import {
  DEMOTED_CONFIRM_REASON,
  HUB_GATEWAY_AGENT,
  HUB_STRATEGY_CONFLICT_TOOL,
  HUB_SOURCE_TOOLS,
  HUB_CATALOG_TOOL,
  HUB_PROMPT_EDITS_TOOL,
  HUB_STRATEGY_OVERVIEW_TOOL,
  HUB_STRATEGY_READ_TOOL,
  HUB_KEEP_LOOKING_TOOL,
  HUB_WEB_PLAN_TOOL,
  HUB_WEB_RESULTS_TOOL,
  HUB_RECENT_CHANGES_TOOL,
  HUB_SWEEP,
  INTERVIEW_AGENT_SPECS,
  INTERVIEW_LIMITS,
  isInterviewAgent,
  type InterviewAgent,
} from './interview.constants';
import { factsLine, webFacts, type WebFact } from './web-need.rules';
import {
  buildSources,
  cardsOf,
  checkQuestion,
  cleanFindings,
  askAgainSince,
  reopensAsTakeBacks,
  findingsOf,
  heldByBetDecision,
  heldByConflict,
  researchedKeys,
  evidencePlanKeys,
  evidencePlanAsked,
  askedEnough,
  awaitingGrade,
  passedOut,
  sourceHits,
  setAside,
  wordsSinceLastRun,
  strategyLabel,
} from './interview.rules';
import {
  INTERVIEW_STORE,
  type InterviewStorePort,
  routeCard,
  type RunRow,
} from './interview.store';
import type { PieceView } from './interview.service';
import { INTERVIEW_WRITER, type InterviewWriterPort } from './interview-writer';
import {
  agentKeysOf,
  askedTheMost,
  type Asking,
  isShortInterview,
} from './short-interview.rules';
import { endStep, hasStepLine, startStep } from './research-steps';
import { STRATEGY_LINK, type StrategyLinkPort } from './strategy-link.service';
import { BetDecisionService } from './bet-decision.service';
import { HubResearchSources } from './research-sources.service';
import { HubAnswerFirstReads } from './answer-first-reads.service';
import {
  ANSWER_FIRST,
  batchRefusal,
  belowSettleBar,
  confirmKeys,
  HUB_CONFIRM_FORMAT,
  linkForPrimary,
  linkedAnswers,
  planLog,
  settlePlan,
  impliedByWords,
  linkForTwin,
  dropStrategyForOutside,
  OUTSIDE_BETS_OPTION,
  shapeCard,
  type OptionCatalog,
} from './answer-first.rules';
import {
  SOURCE_CLASS,
  WEB_RESULTS_PER_RUN,
  webItems,
} from './research-sources';

/** The source tools the researcher may call: their text as the model reads it. */
export const HUB_RESEARCH_TOOL_DEFS = [
  {
    name: 'code_knowledge',
    description:
      "Quick lookup of what exists in Ally's product: capability catalogue, AI tasks, modules, tables, routes, screens and repo knowledge packs. No GitHub call. Start here.",
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'What to look up, in a few words.',
        },
        repo: {
          type: 'string',
          description: 'Optional: one repo, e.g. ally-be.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'search_code',
    description:
      "Search Ally's code across its repos (or one). Returns files and matching lines.",
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        repo: { type: 'string' },
      },
      required: ['query'],
    },
  },
  {
    name: 'wiki_search',
    description:
      "Search Ally's developer wiki (architecture, features, how things work).",
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: HUB_RECENT_CHANGES_TOOL,
    description:
      "Merged pull requests in Ally's code from the last few months whose title or description matches a few words: what changed recently in an area, and whether part of the idea already shipped. Titles, numbers and dates only. Cite an item's title.",
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'A few words.' },
      },
      required: ['query'],
    },
  },
] as const;

const RANGE_SCHEMA = {
  type: 'object',
  properties: {
    range: {
      type: 'string',
      enum: ['30d', '90d', '12m'],
      description: 'The window; 90d when left out.',
    },
  },
} as const;
const QUERY_SCHEMA = (description: string, required: boolean) =>
  ({
    type: 'object',
    properties: { query: { type: 'string', description } },
    ...(required ? { required: ['query'] } : {}),
  }) as const;

/**
 * Chunk 10o: the checkable sources beyond the code. Every answer is `items`, each with a `title`,
 * its `text` and a `sourceRef` whose prefix is the source's class (analytics:, manual:,
 * interviews:, bugs:, roadmap:; chunk 10r: context: for the Context Library's general guidance). Aggregates and titles only, test organisations excluded, and
 * every analytics answer states its window. No LLM call behind any of them.
 */
export const HUB_SOURCE_TOOL_DEFS = [
  {
    name: 'analytics_usage',
    description:
      "Ally's platform-wide usage from the admin Analytics page: active learners (people who practised a roleplay), completed roleplays over time, and completed roleplays by language by month. Aggregates only, test organisations excluded; every item states its window. Cite an item's title and sourceRef.",
    input_schema: RANGE_SCHEMA,
  },
  {
    name: 'analytics_language_quality',
    description:
      "Roleplay language quality from the language judge: severity-weighted errors per 100 judged AI turns, overall, for each language (e.g. Hindi, Kannada: one item each) and by dimension (the admin Analytics Language tab). When the idea is about particular languages, pass them in `languages` to get their figures beside the overall rate. Aggregates only, test organisations excluded; every item states its window and judge version. Cite an item's title and sourceRef.",
    input_schema: {
      type: 'object',
      properties: {
        ...RANGE_SCHEMA.properties,
        languages: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Optional: languages to narrow to, by name or code (Hindi, kn). Left out: every language.',
        },
      },
    },
  },
  {
    name: 'analytics_ai_spend',
    description:
      "Estimated AI spend by AI task (the admin Analytics AI cost tab): the total, and each task's dollars, calls and share. Aggregates only; every item states its window.",
    input_schema: RANGE_SCHEMA,
  },
  {
    name: 'manual_search',
    description:
      "Search the Product Manual, Ally's plain-language guide to what the product does today, screen by screen. Returns pages with a snippet; read one with manual_read.",
    input_schema: QUERY_SCHEMA('A few words.', true),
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
    name: 'user_interviews',
    description:
      "Summaries of the team's user and customer interviews (the Hub's Interviews; no names, no transcripts): what people said they need.",
    input_schema: QUERY_SCHEMA('Optional keyword.', false),
  },
  {
    name: 'bug_reports',
    description:
      "Bug reports: how many there are by stage and the latest titles (no reporters), plus Bug Hunter's open findings. Test organisations excluded.",
    input_schema: QUERY_SCHEMA('Optional keyword.', false),
  },
  {
    name: 'roadmap_search',
    description:
      'Search the old Roadmap (ideas, planned and released work, bugs) by keyword: what the team planned and built.',
    input_schema: QUERY_SCHEMA('A few words.', true),
  },
  {
    name: 'ux_friction',
    description:
      'What product telemetry says people struggle with: UX friction findings and suggestions, with the scan window.',
    input_schema: QUERY_SCHEMA('Optional area.', false),
  },
  {
    name: 'context_library_search',
    description:
      "Search Ally's Context Library: product, UX, engineering and learning-design guidance, plus Builder and Bug Hunter lessons. Use it to settle how something should be done (the approach, the scope, how to measure success, the risks) and to back an answer you propose. Pass several short situational searches (\"measuring adoption of a new admin screen\"), not the idea's title. Each item is general practice with a code (FP-0142) and a band (strong, good). It is never evidence that Ally's users need something: it cannot settle the evidence check on its own. Cite an item's title and sourceRef. An empty result says nothing about what the library holds.",
    input_schema: {
      type: 'object',
      properties: {
        queries: {
          type: 'array',
          items: { type: 'string' },
          description: '1 to 4 short situational searches.',
        },
      },
      required: ['queries'],
    },
  },
] as const;

/**
 * Chunk 10o: what the web researcher is told about its results (ally-ai puts it in its brief).
 * The web is for outside facts, never for what Ally's users need.
 */
export const HUB_WEB_RESEARCH_NOTE =
  'Use web search only for facts outside Ally: what a vendor or competitor offers, prices, ' +
  "standards, regulations, published research. A web page is never evidence that Ally's users " +
  'need something; leave those checks to the other sources. Cite each finding with the page ' +
  'title as sourceLabel and its URL as sourceRef.';

/** 12-23: sent after the researcher's own prompt: it says when the web is worth a search. */
export const HUB_OUTSIDE_FACTS_NOTE =
  'You cannot search the web yourself. Before you submit, ask what this idea depends on outside Ally: ' +
  'a law, rule or standard, another product, a price, or what an outside tool or service allows. ' +
  'If there is one and no lookup gave it, name it in outsideFacts and it is searched for you. ' +
  'When it depends on the country and the idea names none, say India. ' +
  'If the idea only changes Ally itself, send outsideFacts empty.';

/** Chunk 09: the Strategy fit agent's read of the Strategy Agent's model (research only). */
export const HUB_STRATEGY_TOOL_DEF = {
  name: HUB_STRATEGY_READ_TOOL,
  description:
    "Read Ally's current product strategy (the Strategy Agent's model): every statement with its section and state. decided = the strategy owner decided it; hypothesis = a working guess; unknown = an open question. Read-only. Start here for Strategy fit.",
  input_schema: { type: 'object', properties: {}, required: [] },
} as const;

/**
 * Chunk 10q: what lets the interview propose answers instead of asking. Every agent's researcher
 * and drafter may read them.
 */
export const HUB_ANSWER_FIRST_TOOL_DEFS = [
  {
    name: HUB_STRATEGY_OVERVIEW_TOOL,
    description:
      "Ally's strategy in one read: the strategy summary, the bets, what we won't do, who we serve, how we measure success, the strategy and product goals, and (for an idea from the old Roadmap) its stored goal impact. Read-only. Use it to propose the goal, bet or won't-do an idea serves.",
    input_schema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: HUB_CATALOG_TOOL,
    description:
      "Names only: Ally's roles (with how many people hold each) and the kinds of organisation Ally serves (with how many target organisations are of each). No people, no organisation names. Use it to propose who an idea affects.",
    input_schema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: HUB_PROMPT_EDITS_TOOL,
    description:
      "Counts only, no people: the Skills Store's prompts and the edits people made to them in the last N days (default 90), per product area, and how many editors hold each role. Use it for ideas about prompts or skills: who edits them, how often, which areas.",
    input_schema: {
      type: 'object',
      properties: { days: { type: 'number' } },
      required: [],
    },
  },
] as const;

const text = (v: unknown, max = 500): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

const SWEEP_STOP = new Set(
  'a an and are as at be by for from has have how in into is it its of on or our so that the their them then this to was we what when where which who why will with without make let add allow better new more should can need needs want'.split(
    ' ',
  ),
);

/** 12-15: the sweep's keyword query, from the title first, then the idea's words. */
export function sweepQuery(title: string, words: string, max: number): string {
  const picked: string[] = [];
  for (const w of `${title} ${words}`.toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length < 3 || SWEEP_STOP.has(w) || picked.includes(w)) continue;
    picked.push(w);
    if (picked.length >= max) break;
  }
  return picked.join(' ');
}

/** 12-15: the reads every deep pass makes, in the tools' own input shapes. */
export function sweepCalls(
  query: string,
  title: string,
): [string, Record<string, unknown>][] {
  const short = query.split(' ').slice(0, 3).join(' ');
  return [
    ['roadmap_search', { query }],
    ['bug_reports', { query: short }],
    ['user_interviews', { query: short }],
    ['manual_search', { query }],
    ['ux_friction', { query: short }],
    ['analytics_usage', { range: '90d' }],
    ['context_library_search', { queries: [title.slice(0, 120)] }],
    ['code_knowledge', { query }],
    ['search_code', { query: short }],
    [HUB_RECENT_CHANGES_TOOL, { query: short }],
  ];
}

/**
 * The Idea agent's tools on the shared agent gateway (chunk 06; port-langgraph.md §3). The
 * allowlist is this list and nothing else (rule 2):
 *
 *  - reads: the idea, its linked Hub ideas and its pinned Opportunity case criteria with verdicts
 *    (`hub_interview_context`), and the shared code tools (catalogue, code search, wiki);
 *  - writes, to `product_hub_*` only: research findings, the grading judge's verdicts (through
 *    chunk 05's `recordJudgeResult`, where code checks every quote and decides the lock), a
 *    reopening proposal (never a reopen), and one question card.
 *
 * No tool reads a user, a tenant, learner or end-person data, Report an issue context, helpline or
 * chat content, roleplay transcripts or CRM contacts. Every tool acts on the token's run, whose
 * idea and piece ally-be chose; nothing in a tool's input can point it elsewhere. A run whose
 * starter lost the PRODUCT_HUB toggle is not running.
 */
@Injectable()
export class InterviewGatewayTools implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    InterviewGatewayTools.name,
  );

  constructor(
    private readonly registry: AgentGatewayRegistry,
    @Inject(INTERVIEW_STORE) private readonly store: InterviewStorePort,
    private readonly pieces: PieceStateService,
    private readonly code: CodeToolsService,
    private readonly toggles: FeatureToggleService,
    @Inject(STRATEGY_LINK) private readonly strategy: StrategyLinkPort,
    /** "Outside the strategy bets" decisions (absent in older specs: none). */
    @Optional() private readonly bets?: BetDecisionService,
    /** Chunk 10o: analytics, the Manual, interviews, bugs, the old Roadmap (absent in older specs). */
    @Optional() private readonly sources?: HubResearchSources,
    /** Chunk 10q: the role and org-type catalog and the strategy read (absent in older specs). */
    @Optional() private readonly reads?: HubAnswerFirstReads,
    /** 12-16: end users' names too, beyond emails and phones (absent in older specs). */
    @Optional() private readonly privacy?: HubPrivacyFence,
    /** 12-22: bound when the agent writes what the person isn't asked (absent: all is asked). */
    @Optional()
    @Inject(INTERVIEW_WRITER)
    private readonly writer?: InterviewWriterPort,
  ) {}

  /**
   * 12-22, the short interview: this piece's checks its person is never asked (the agent writes
   * them). Research and grading still look at them; no card may.
   */
  private agentWrites(
    ideaState: string,
    view: PieceView,
    piece: PieceView['pieces'][number],
    m: {
      reopened: { ideaPieceId: string; criterionKey: string }[];
      asking: Asking | null;
    },
  ): string[] {
    if (!this.writer) return [];
    return (
      agentKeysOf(ideaState, view.pieces, m.reopened, m.asking)?.get(
        piece.id,
      ) ?? []
    );
  }

  /**
   * 12-25: the short interview has asked as many questions as Settings allows, so no new card on
   * these checks. One the person sent back is still asked: they asked for it.
   */
  private pastTheMost(
    ideaState: string,
    view: PieceView,
    m: {
      reopened: { ideaPieceId: string; criterionKey: string }[];
      asking: Asking | null;
    },
    keys: string[],
  ): string[] {
    if (
      !this.writer ||
      !m.asking ||
      !isShortInterview(ideaState, view.pieces) ||
      !askedTheMost(m.asking)
    )
      return [];
    return keys.filter((k) => !m.reopened.some((r) => r.criterionKey === k));
  }

  onModuleInit(): void {
    this.registry.register({
      agent: HUB_GATEWAY_AGENT,
      tools: this.tools(),
      isRunning: (runId) => this.isRunning(runId),
      fence: (value) =>
        this.privacy ? this.privacy.scrubDeep(value) : fenceScrubDeep(value),
      record: (runId, call) => this.record(runId, call),
    });
  }

  tools(): AgentGatewayTool[] {
    return this.untraced().map((t) => this.traced(t));
  }

  private untraced(): AgentGatewayTool[] {
    return [
      {
        name: 'hub_interview_context',
        kind: 'read',
        run: (i, c) => this.context(c, i.wordsOnly === true),
      },
      {
        name: 'code_knowledge',
        kind: 'read',
        run: (i, c) =>
          this.looked(c, () =>
            this.code.knowledge(
              text(i.query, 200),
              text(i.repo, 60) || undefined,
            ),
          ),
      },
      {
        name: 'search_code',
        kind: 'read',
        run: (i, c) =>
          this.looked(c, () =>
            this.code.searchCode(
              text(i.query, 200),
              text(i.repo, 60) || undefined,
            ),
          ),
      },
      {
        name: 'wiki_search',
        kind: 'read',
        run: (i, c) =>
          this.looked(c, () => this.code.wikiSearch(text(i.query, 200))),
      },
      {
        name: HUB_RECENT_CHANGES_TOOL,
        kind: 'read',
        run: (i, c) =>
          this.looked(c, () => this.recentChanges(text(i.query, 200))),
      },
      {
        name: HUB_STRATEGY_READ_TOOL,
        kind: 'read',
        run: (_i, c) => this.strategyStatements(c),
      },
      {
        name: HUB_STRATEGY_OVERVIEW_TOOL,
        kind: 'read',
        run: (_i, c) => this.looked(c, () => this.strategyOverview(c)),
      },
      {
        name: HUB_CATALOG_TOOL,
        kind: 'read',
        run: (_i, c) => this.looked(c, () => this.catalog(c)),
      },
      {
        name: HUB_PROMPT_EDITS_TOOL,
        kind: 'read',
        run: (i, c) =>
          this.looked(c, () =>
            this.promptEdits(c, typeof i.days === 'number' ? i.days : 90),
          ),
      },
      // Chunk 10o: each source answers through the service that already defines it.
      ...HUB_SOURCE_TOOLS.map(
        (name): AgentGatewayTool => ({
          name,
          kind: 'read',
          run: (i, c) =>
            this.looked(c, () => {
              if (!this.sources)
                throw new AgentGatewayRefusal('source_unavailable');
              return this.sources.run(name, i, c.runId);
            }),
        }),
      ),
      {
        name: HUB_KEEP_LOOKING_TOOL,
        kind: 'write',
        run: async (_i, c) => {
          await this.store.keepLooking?.(c.runId);
          return { ok: true };
        },
      },
      {
        name: HUB_WEB_PLAN_TOOL,
        kind: 'write',
        run: (i, c) => this.planWebSearch(i, c),
      },
      {
        name: HUB_WEB_RESULTS_TOOL,
        kind: 'write',
        run: (i, c) => this.recordWebResults(i, c),
      },
      {
        name: 'hub_record_research',
        kind: 'write',
        run: (i, c) => this.recordResearch(i, c),
      },
      {
        name: HUB_STRATEGY_CONFLICT_TOOL,
        kind: 'write',
        run: (i, c) => this.flagConflict(i, c),
      },
      {
        name: 'hub_submit_grades',
        kind: 'write',
        run: (i, c) => this.submitGrades(i, c),
      },
      {
        name: 'hub_propose_reopen',
        kind: 'write',
        run: (i, c) => this.proposeReopen(i, c),
      },
      {
        name: 'hub_ask_question',
        kind: 'write',
        run: (i, c) => this.askQuestion(i, c),
      },
    ];
  }

  /**
   * Board I: a tool with a step line writes it on the run as it starts and as it ends, so the
   * page can show research as it happens. The line comes from the tool's name and its answer's
   * shape only (`research-steps.ts`). Writing it never changes or fails the call.
   */
  private traced(tool: AgentGatewayTool): AgentGatewayTool {
    if (!hasStepLine(tool.name) || !this.store.startStep) return tool;
    return {
      ...tool,
      run: async (input, ctx) => {
        const id = randomUUID();
        await this.store
          .startStep?.(ctx.runId, startStep(id, tool.name, new Date()))
          .catch((e) => this.stepWarn(ctx.runId, e));
        const end = (answer: Record<string, unknown> | null) =>
          this.store
            .endStep?.(ctx.runId, id, endStep(tool.name, answer, new Date()))
            .catch((e) => this.stepWarn(ctx.runId, e));
        try {
          const answer = await tool.run(input, ctx);
          await end(answer);
          return answer;
        } catch (error) {
          await end(null);
          throw error;
        }
      },
    };
  }

  private stepWarn(runId: string, error: unknown) {
    this.logger.warn(
      `[PRODUCT_HUB_INTERVIEW] research step not written run=${runId}: ${(error as Error)?.message ?? error}`,
    );
  }

  // ── Run checks ───────────────────────────────────────────────────────────────

  async isRunning(runId: string): Promise<boolean> {
    const run = await this.store.run(runId).catch(() => null);
    if (!run || !run.startedByUserId) return false;
    if (run.status !== 'running' && run.status !== 'researching') return false;
    return this.toggles
      .hasToggle(run.startedByUserId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }

  private async record(
    runId: string,
    call: AgentGatewayCallRecord,
  ): Promise<void> {
    await this.store.appendToolCall(runId, {
      ...call,
      at: new Date().toISOString(),
    });
  }

  /** The run's idea and the piece it interviews, as of now (chunk 09: any piece we run). */
  private async scope(ctx: AgentGatewayCallContext) {
    const run = await this.store.run(ctx.runId);
    if (!run) throw new AgentGatewayRefusal('run_not_found');
    const idea = await this.store.idea(run.ideaId);
    if (!idea) throw new AgentGatewayRefusal('idea_not_found');
    const view = (await this.pieces.view(
      idea.ownerUserId,
      idea.id,
    )) as unknown as PieceView;
    const piece = view.pieces.find((p) => p.id === run.ideaPieceId);
    const agent = piece?.piece.agent ?? (piece ? 'idea' : null);
    if (!piece || !isInterviewAgent(agent)) {
      throw new AgentGatewayRefusal('piece_not_found');
    }
    return { run, idea, piece, agent, view };
  }

  /**
   * What the run reads: the idea's material, with this piece's own cards, findings and
   * conflicts. Every answer and finding on the idea stays quotable (an Opportunity case answer
   * can show a PRD check), but gaps and repeats are counted on this piece only.
   */
  private async material(
    run: RunRow,
    idea: {
      id: string;
      title: string;
      words: string;
      ownerUserId?: number;
      createdAt?: Date | string | null;
    },
    piece: PieceView['pieces'][number],
    agent: InterviewAgent,
  ) {
    const [linked, questions, research, conflicts, decisions, takeBacks] =
      await Promise.all([
        this.store.linked(idea.id),
        this.store.questions(idea.id),
        this.store.research(idea.id),
        this.store.conflicts(idea.id),
        this.bets ? this.bets.forIdea(idea.id) : Promise.resolve([]),
        this.store.takeBacks?.(idea.id) ?? Promise.resolve([]),
      ]);
    const reopens = (await this.store.reopens?.(idea.id).catch(() => [])) ?? [];
    const limits = (await this.store.questionLimits?.()) ?? null;
    // Chunk 10q: what the owner typed to the Hub about this idea, read against every check.
    const composer =
      (await this.store
        .composerWords?.(idea.id, idea.ownerUserId)
        .catch(() => [])) ?? [];
    const strategy =
      agent === 'strategy'
        ? ((await this.strategy.statements().catch(() => null))?.statements ??
          [])
        : [];
    const keys = piece.criteria.map((c) => c.key);
    const mine = conflicts.filter((c) => c.ideaPieceId === piece.id);
    return {
      linked,
      questions: cardsOf(questions, piece.id),
      research: findingsOf(research, piece.id, keys),
      conflicts: mine,
      /** Held by a strategy conflict: no grade meets it meanwhile. */
      conflictHeld: heldByConflict(conflicts, piece.id),
      /** Not asked of the owner now: a conflict, or the product owner deciding "outside the bets". */
      held: [
        ...new Set([
          ...heldByConflict(conflicts, piece.id),
          ...heldByBetDecision(decisions, piece.id),
        ]),
      ],
      /**
       * Per check, the last decline of "outside the bets", or the last time the owner took it
       * back to answer themselves (chunk 10m): earlier asks don't count.
       */
      since: askAgainSince(
        decisions,
        // A "Not quite" restarts the check's asks, like a take-back (prod 12-11).
        [...takeBacks, ...reopensAsTakeBacks(reopens)],
        piece.id,
      ),
      sources: buildSources({
        idea,
        composer,
        linked,
        questions,
        research,
        ownerUserId: idea.ownerUserId,
        strategy,
        conflicts: mine,
      }),
      /** Every card on the idea (any piece): linked checks read the primary's answer. */
      allQuestions: questions,
      /** 12-25: Settings' least and most questions, and what counts towards them. */
      asking: limits
        ? { limits, questions, lastRunAt: run.createdAt ?? null }
        : null,
      /** Chunk 10q: checks a person sent back with "Not quite" on this piece, and when. */
      reopened: reopens.filter((r) => r.ideaPieceId === piece.id),
      runId: run.id,
    };
  }

  /**
   * Chunk 10q: what settles each open check before anyone is asked, and the catalog the cards
   * propose answers from. One log line per run step: every decision with its confidence.
   */
  private async answerFirst(
    view: PieceView,
    piece: PieceView['pieces'][number],
    m: Awaited<ReturnType<InterviewGatewayTools['material']>>,
    log: boolean,
  ) {
    const keyOf = (id: string | undefined) =>
      view.pieces.find((p) => p.id === id)?.piece.key ?? null;
    const labelOf = (key: string) =>
      view.pieces.flatMap((p) => p.criteria).find((c) => c.key === key)
        ?.label ?? key;
    const linked = linkedAnswers({
      pieceKey: piece.piece.key,
      keys: piece.criteria.map((c) => c.key),
      questions: m.allQuestions,
      pieceKeyOf: keyOf,
      labelOf,
    });
    // A check sent back with "Not quite" proposes nothing from research until a person answers.
    const reopened = m.reopened.map((r) => r.criterionKey);
    const plan = settlePlan({
      criteria: piece.criteria,
      research: m.research.filter((r) => !reopened.includes(r.criterionKey)),
      held: m.held,
      linked: linked.filter((l) => !reopened.includes(l.key)),
      // Words written elsewhere that imply a check; not the answer to that check's own card,
      // which the grader already found short (that check is asked again, differently).
      implied: impliedByWords(piece.criteria).filter(
        (i) =>
          !reopened.includes(i.key) &&
          !m.allQuestions.some(
            (q) =>
              q.criterionKeys.includes(i.key) &&
              !!q.answer &&
              q.answer.includes(i.quote),
          ),
      ),
      // Chunk 10q: a confirm on this piece already answered for the check (since any reopen).
      confirmedOnce: piece.criteria
        .map((c) => c.key)
        .filter((key) =>
          m.questions.some(
            (q) =>
              q.status === 'answered' &&
              q.format === HUB_CONFIRM_FORMAT &&
              q.criterionKeys.includes(key) &&
              !reopened.includes(key),
          ),
        ),
    });
    if (log) {
      this.logger.info(
        `[PRODUCT_HUB_INTERVIEW] settle plan run=${m.runId} piece=${piece.piece.key} ${planLog(plan)}`,
      );
    }
    const catalog: OptionCatalog = this.reads
      ? await this.reads
          .optionCatalog()
          .catch(() => ({ roles: [], orgTypes: [], bets: [] }))
      : { roles: [], orgTypes: [], bets: [] };
    return { plan, linked, catalog };
  }

  // ── Reads ────────────────────────────────────────────────────────────────────

  /** `wordsOnly`: before the first question, which waits for no lookup (12-23). */
  private async context(ctx: AgentGatewayCallContext, wordsOnly = false) {
    const { run, idea, piece, agent, view } = await this.scope(ctx);
    if (!wordsOnly) await this.sweep(ctx, run, idea);
    const lookedUp = await this.lookedUp(run.id);
    const m = await this.material(run, idea, piece, agent);
    const af = await this.answerFirst(view, piece, m, true);
    // Chunk 10q: a check the plan proposes an answer for is asked only as a confirm card.
    const researched = [
      ...new Set([...researchedKeys(m.research), ...confirmKeys(af.plan)]),
    ];
    const gaps = piece.criteria
      .filter((c) => c.required && c.verdict !== 'met')
      .map((c) => c.key);
    // Gaps with no source whose evidence-plan card was never asked (owner, 12-10: missing
    // evidence never strands an idea, so these are askable even after ASKS_PER_CHECK asks).
    const planDue = evidencePlanKeys(piece.criteria, m.research).filter(
      (k) => gaps.includes(k) && !evidencePlanAsked(m.questions, k),
    );
    const spec = INTERVIEW_AGENT_SPECS[agent];
    // The pieces this one builds on (and reads when locked): what they settled, in their words.
    const builtOn = view.pieces
      .filter(
        (p) =>
          p.id !== piece.id &&
          p.state === 'locked' &&
          [...spec.buildsOn, ...spec.readsIfLocked].includes(
            (p.piece.agent ?? 'idea') as InterviewAgent,
          ),
      )
      .map((p) => ({
        piece: p.piece.name,
        settled: p.criteria
          .filter((c) => c.verdict === 'met')
          .map((c) => ({
            label: c.label,
            evidence:
              (c.evidence ?? []).find(
                (e) => !e.withdrawn && e.counts && e.grade === 'met' && e.quote,
              )?.quote ?? null,
          })),
      }));
    return {
      ok: true,
      pass: run.pass,
      trigger: run.trigger,
      agent,
      idea: { title: idea.title, words: idea.words },
      piece: { name: piece.piece.name, state: piece.state },
      builtOn,
      /**
       * 12-15: what this run has already looked up (the sweep on a deep pass, then each tool the
       * researcher called), each citable by its source and sourceRef. Look further from here.
       */
      lookedUp,
      /** Chunk 09: conflicts this piece raised with the strategy owner, and how they stand. */
      conflicts: m.conflicts.map((c) => ({
        criterionKey: c.criterionKey,
        statement: c.statement,
        status: c.status,
        answer: c.answer,
      })),
      criteria: piece.criteria.map((c) => ({
        key: c.key,
        label: c.label,
        check: c.check,
        required: c.required,
        evidenceRule: c.evidenceRule,
        verdict: c.verdict,
        shortfall: c.shortfall,
      })),
      gaps,
      /** Gaps research answered: only a confirm card may touch them. */
      researched: gaps.filter((k) => researched.includes(k)),
      /**
       * Chunk 10q, answer first: one decision per required check. settled = met; held = someone
       * else decides it; confirm = a source or an earlier answer proposes `statement` (ask only
       * "Is that right?" on a confirm card); ask = nothing to propose yet (a card with options).
       */
      plan: af.plan,
      /** Open gaps research has not looked at yet (every pass researches these first). */
      unresearched: gaps.filter(
        (k) =>
          !m.research.some((r) => r.criterionKey === k) &&
          !m.held.includes(k) &&
          !af.linked.some((l) => l.key === k),
      ),
      /** Checks asked once on another piece: their answer, to confirm here (never ask afresh). */
      linkedAnswers: af.linked.map((l) => ({
        criterionKey: l.key,
        answeredAs: l.from,
        answer: l.answer,
      })),
      /** Checks this piece settles for a later one too ("also Strategy fit"). */
      alsoSettles: piece.criteria
        .map((c) => ({
          key: c.key,
          link: linkForPrimary(piece.piece.key, c.key),
        }))
        .filter((x) => x.link)
        .map((x) => ({ criterionKey: x.key, also: x.link!.also })),
      /** What options can come from (names only). Use it to propose answers. */
      catalog: af.catalog,
      batch: {
        questions: ANSWER_FIRST.BATCH_QUESTIONS,
        confirms: ANSWER_FIRST.BATCH_CONFIRMS,
      },
      /**
       * Gaps with no source found: the card for them asks for the experiment that would show it
       * (code writes its words), never again for sources (owner, 12-09).
       */
      evidencePlan: planDue,
      /** Checks the owner answered Not sure or Skip to, with days since. */
      setAside: setAside(m.questions, new Date()),
      /**
       * Gaps not to ask the owner about now: asked ASKS_PER_CHECK times already (they wait for the
       * owner to pass them on), or out with someone on a passed card (chunk 07).
       */
      askedEnough: [
        ...new Set([
          // Chunk 10q: answered since the last grade; a grade reads the answer first.
          ...awaitingGrade(
            m.questions,
            gaps,
            this.store.lastGradedAt
              ? await this.store.lastGradedAt(idea.id, piece.id)
              : undefined,
            piece.id,
          ),
          // A check whose evidence-plan card is still due is asked it, asks used up or not.
          ...askedEnough(m.questions, gaps, m.since).filter(
            (k) => !planDue.includes(k),
          ),
          ...passedOut(m.questions).filter((k) => gaps.includes(k)),
          // Held by a conflict: the strategy owner decides it, not the idea's owner.
          ...m.held.filter((k) => gaps.includes(k)),
          // 12-22: the agent writes these itself.
          ...this.agentWrites(idea.state, view, piece, m).filter((k) =>
            gaps.includes(k),
          ),
          // 12-25: no more questions on this idea; the agent writes what is left.
          ...this.pastTheMost(idea.state, view, m, gaps),
        ]),
      ],
      linkedIdeas: m.linked.map((l) => ({ id: l.id, title: l.title })),
      questions: m.questions.map((q) => ({
        criterionKeys: q.criterionKeys,
        text: q.text,
        status: q.status,
        answer: q.answer,
      })),
      research: m.research.map((r) => ({
        criterionKey: r.criterionKey,
        text: r.text,
        sourceLabel: r.sourceLabel,
        outcome: r.outcome,
        ...(typeof r.confidence === 'number'
          ? { confidence: r.confidence }
          : {}),
      })),
      // `kind` tells the judge a person's answer from a checkable source: the evidence rules
      // (`source`, `answer_and_source`) count them apart.
      sources: m.sources.map((s) => ({
        id: s.id,
        kind: s.kind,
        label: s.label,
        text: s.text,
      })),
    };
  }

  // ── The sweep (12-15) ────────────────────────────────────────────────────────

  /** Runs swept (or sweeping) in this process: the sweep runs once per run. */
  private readonly swept = new Map<string, Promise<void>>();

  /**
   * A deep pass looks up every source before its researcher starts, whatever the researcher would
   * have chosen: the old Roadmap, bug reports, interviews, the Manual, UX friction, usage, the
   * Context Library, the code and recent merged pull requests. Each read goes through its own
   * tool (so it shows as a research step and its sources become citable). Reads only, no model;
   * a source that fails is skipped. Fast passes don't sweep.
   */
  private async sweep(
    ctx: AgentGatewayCallContext,
    run: RunRow,
    idea: { title: string; words: string },
  ): Promise<void> {
    if (run.pass !== 'deep') return;
    let job = this.swept.get(run.id);
    if (!job) {
      job = this.runSweep(ctx, idea).catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_INTERVIEW] sweep failed run=${run.id}: ${(e as Error)?.message ?? e}`,
        ),
      );
      this.swept.set(run.id, job);
      if (this.swept.size > HUB_SWEEP.REMEMBER_RUNS) {
        const oldest = this.swept.keys().next().value;
        if (oldest) this.swept.delete(oldest);
      }
    }
    await job;
  }

  private async runSweep(
    ctx: AgentGatewayCallContext,
    idea: { title: string; words: string },
  ): Promise<void> {
    const query = sweepQuery(idea.title, idea.words, HUB_SWEEP.QUERY_WORDS);
    if (!query) return;
    // A source this server has no reader for is left out, not shown as a failure.
    const code = this.code as unknown as Record<string, unknown>;
    const has: Record<string, boolean> = {
      code_knowledge: typeof code?.knowledge === 'function',
      search_code: typeof code?.searchCode === 'function',
      [HUB_RECENT_CHANGES_TOOL]: typeof code?.searchMergedPulls === 'function',
    };
    const calls = sweepCalls(query, idea.title).filter(([name]) =>
      name in has ? has[name] : !!this.sources,
    );
    const byName = new Map(this.tools().map((t) => [t.name, t]));
    const ran: string[] = [];
    await Promise.all(
      calls.map(async ([name, input]) => {
        const tool = byName.get(name);
        if (!tool) return;
        try {
          await tool.run(input, ctx);
          ran.push(name);
        } catch {
          // A source that fails or refuses is skipped; the researcher can still try it.
        }
      }),
    );
    await this.store
      .appendToolCall(ctx.runId, {
        tool: 'sweep',
        ran: ran.sort(),
        at: new Date().toISOString(),
      })
      .catch(() => undefined);
  }

  /** What the run has looked up so far, the most recent HUB_SWEEP.HITS, each cut short. */
  private async lookedUp(runId: string) {
    const hits = await this.store.seenSources(runId).catch(() => []);
    return hits.slice(-HUB_SWEEP.HITS).map((h) => ({
      source: h.source,
      text: (h.text ?? '').slice(0, HUB_SWEEP.TEXT_CHARS),
      ...(h.ref ? { sourceRef: h.ref } : {}),
    }));
  }

  /** Merged pull requests matching the words, as items a finding can cite by title. */
  private async recentChanges(query: string) {
    const out = await this.code.searchMergedPulls(
      query,
      HUB_SWEEP.RECENT_CHANGE_DAYS,
    );
    if (!out?.ok) return out;
    return {
      ok: true,
      totalCount: out.totalCount,
      items: (out.results ?? []).map(
        (r: {
          number: number | null;
          title: string;
          mergedAt: string | null;
          summary: string;
        }) => ({
          title: `Pull request #${r.number}: ${r.title}`,
          text: [r.mergedAt ? `Merged ${r.mergedAt}.` : '', r.summary]
            .filter(Boolean)
            .join(' '),
        }),
      ),
    };
  }

  // ── Writes ───────────────────────────────────────────────────────────────────

  /**
   * A lookup, remembering what it returned: a research finding later counts only when it cites
   * one of these sources (rule 5, made checkable: no finding from a source no lookup returned).
   */
  private async looked<T>(
    ctx: AgentGatewayCallContext,
    run: () => Promise<T>,
  ): Promise<T> {
    const out = await run();
    const hits = sourceHits(out);
    if (hits.length) {
      await this.store
        .appendToolCall(ctx.runId, {
          tool: 'seen',
          hits,
          at: new Date().toISOString(),
        })
        .catch(() => undefined);
    }
    return out;
  }

  /**
   * 12-23: which of the outside facts research named are worth a web search (`web-need.rules`).
   * None is a decision too: its step says no search was needed.
   */
  private async planWebSearch(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<{ ok: true; facts: WebFact[] }> {
    const { run, idea, piece } = await this.scope(ctx);
    const facts = webFacts({
      named: input.facts,
      words: await wordsSinceLastRun(this.store, idea, run),
      criterionKeys: piece.criteria.map((c) => c.key),
    });
    this.webPlans.set(run.id, facts);
    if (this.webPlans.size > HUB_SWEEP.REMEMBER_RUNS) {
      const oldest = this.webPlans.keys().next().value;
      if (oldest) this.webPlans.delete(oldest);
    }
    this.logger.info(
      `[PRODUCT_HUB_INTERVIEW] web plan run=${run.id} named=${Array.isArray(input.facts) ? input.facts.length : 0} searched=${facts.length} about=${facts.map((f) => f.about).join(',')}`,
    );
    return { ok: true, facts };
  }

  /** What each run in this process searches for, for its step line. */
  private readonly webPlans = new Map<string, WebFact[]>();

  /**
   * Chunk 10o: the pages a web search returned, as ally-ai's code read them from the provider's
   * own result blocks (the model never calls this). They become sources a finding may cite, with
   * `web:<url>` refs; nothing else is written. Capped per run.
   */
  private async recordWebResults(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ) {
    await this.scope(ctx);
    const before = (await this.store.seenSources(ctx.runId)).filter((h) =>
      (h.ref ?? '').startsWith(`${SOURCE_CLASS.WEB}:`),
    ).length;
    const room = Math.max(0, WEB_RESULTS_PER_RUN - before);
    const items = webItems(input.results, room);
    if (items.length) {
      await this.store.appendToolCall(ctx.runId, {
        tool: 'seen',
        hits: sourceHits({ items }),
        at: new Date().toISOString(),
      });
    }
    const searchedFor = factsLine(this.webPlans.get(ctx.runId));
    return {
      ok: true,
      recorded: items.length,
      ...(searchedFor ? { searchedFor } : {}),
    };
  }

  private async recordResearch(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ) {
    const { run, piece } = await this.scope(ctx);
    const before = await this.store.researchCount(run.id);
    const { kept, dropped, droppedReasons } = cleanFindings(
      run.id,
      before,
      input.findings,
      piece.criteria.map((c) => c.key),
      await this.store.seenSources(run.id),
    );
    await this.store.appendResearch(
      run.id,
      kept.map((f) => ({
        ...f,
        ideaPieceId: piece.id,
        at: new Date().toISOString(),
      })),
    );
    if (dropped) {
      // Why each finding was dropped (never its text): ally-ai puts this in the step's log too.
      this.logger.info(
        `[PRODUCT_HUB_INTERVIEW] research dropped run=${run.id} n=${dropped} ` +
          droppedReasons
            .map(
              (d) =>
                `${d.criterionKey || '?'}:${d.reason}:${(d.sourceLabel || '').slice(0, 60)}`,
            )
            .join(','),
      );
    }
    return {
      ok: true,
      recorded: kept.map((f) => f.id),
      dropped,
      droppedReasons,
    };
  }

  /**
   * The grading judge's answer (the shared critic, run in ally-ai) reaches chunk 05's
   * `recordJudgeResult`: code keeps only quotes found word for word in the source they name,
   * applies the evidence rule and decides the lock. The sources are rebuilt here from Hub rows,
   * never taken from the input.
   */
  private async submitGrades(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ) {
    const { run, idea, piece, agent } = await this.scope(ctx);
    const model = text(input.model, 60);
    if (!model) throw new AgentGatewayRefusal('needs_model');
    const verdicts: ModelVerdict[] = (
      Array.isArray(input.verdicts) ? input.verdicts : []
    )
      .slice(0, 40)
      .map((v: Record<string, unknown>) => ({
        criterion: text(v?.criterion, 80),
        verdict: (['met', 'partly_met', 'missing'] as const).includes(
          v?.verdict as never,
        )
          ? (v.verdict as ModelVerdict['verdict'])
          : 'missing',
        evidence: (Array.isArray(v?.evidence) ? v.evidence : [])
          .slice(0, 5)
          .map((e: Record<string, unknown>) => ({
            source: text(e?.source, 120),
            quote: text(e?.quote, INTERVIEW_LIMITS.FINDING_MAX),
          }))
          .filter((e) => e.source && e.quote),
        reason: text(v?.reason, 500),
      }))
      .filter((v) => v.criterion);
    const m = await this.material(run, idea, piece, agent);
    // A check held by a conflict waits for the strategy owner: no grade meets it meanwhile.
    for (const v of verdicts) {
      if (m.conflictHeld.includes(v.criterion) && v.verdict === 'met') {
        v.verdict = 'partly_met';
      }
    }
    // Chunk 10q, the threshold: research alone meets a source check only at SETTLE_CONFIDENCE.
    // A check a person sent back with "Not quite" waits for a newer answer of theirs.
    const weak = belowSettleBar({
      verdicts,
      rules: Object.fromEntries(
        piece.criteria.map((c) => [c.key, c.evidenceRule]),
      ),
      research: m.research,
    });
    const reopenedSince = (key: string) =>
      m.reopened.find((r) => r.criterionKey === key)?.createdAt ?? null;
    for (const key of dropStrategyForOutside(verdicts)) {
      this.logger.info(
        `[PRODUCT_HUB_INTERVIEW] outside the bets run=${run.id} check=${key}: strategy source dropped; the product owner decides`,
      );
    }
    for (const v of verdicts) {
      if (v.verdict !== 'met') continue;
      const since = reopenedSince(v.criterion);
      const answeredAfter =
        since &&
        m.questions.some(
          (q) =>
            q.status === 'answered' &&
            q.criterionKeys.includes(v.criterion) &&
            q.answeredAt &&
            new Date(q.answeredAt) > new Date(since),
        );
      if (weak.includes(v.criterion) || (since && !answeredAfter)) {
        v.verdict = 'partly_met';
        this.logger.info(
          `[PRODUCT_HUB_INTERVIEW] settle held run=${run.id} check=${v.criterion} reason=${weak.includes(v.criterion) ? 'below_settle_bar' : 'not_quite'}`,
        );
      }
    }
    const criteriaSetId = await this.pieces.pinnedCriteriaSetId(
      idea.id,
      piece.id,
    );
    const tally = await this.pieces.recordJudgeResult(
      idea.id,
      piece.id,
      criteriaSetId,
      m.sources,
      { verdicts, model },
    );
    // Chunk 10q: when this piece was last graded (answers after it wait for the next grade).
    await this.store
      .appendToolCall(run.id, {
        tool: 'graded',
        pieceId: piece.id,
        at: new Date().toISOString(),
      })
      .catch(() => undefined);
    // Strategy fit: an "outside the bets" answer goes to the product owner now, so this run's
    // questions step already treats the check as held.
    if (agent === 'strategy' && this.bets) {
      await this.bets
        .raiseAfterGrades(idea.id, piece.id, run.id)
        .catch((e) =>
          this.logger.warn(
            `[PRODUCT_HUB_BET_DECISION] not raised run=${run.id}: ${(e as Error)?.message}`,
          ),
        );
    }
    const after = (await this.pieces.view(
      idea.ownerUserId,
      idea.id,
    )) as unknown as PieceView;
    const now = after.pieces.find((p) => p.id === piece.id);
    if (now?.state === 'locked') {
      // The piece locked: its interview ends, and its waiting card is put away.
      await this.store.withdrawAsked(idea.id, piece.id);
    }
    return {
      ok: true,
      ...tally,
      state: now?.state ?? piece.state,
      gaps: (now?.criteria ?? [])
        .filter((c) => c.required && c.verdict !== 'met')
        .map((c) => c.key),
    };
  }

  private async proposeReopen(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ) {
    const { idea, piece } = await this.scope(ctx);
    const keys = (Array.isArray(input.criterionKeys) ? input.criterionKeys : [])
      .map((k) => text(k, 80))
      .filter((k) => piece.criteria.some((c) => c.key === k));
    const question = text(input.question, 1000);
    if (!keys.length || !question)
      throw new AgentGatewayRefusal('needs_checks_and_question');
    // People's answers win (rule 6): a proposal waits for a person; the agent never reopens.
    const id = await this.pieces.proposeReopen(idea.id, piece.id, {
      actor: 'agent',
      actorCheck: 'idea_agent',
      criterionKeys: keys,
      question,
    });
    if (!id) throw new AgentGatewayRefusal('piece_not_locked');
    return { ok: true, proposalId: id };
  }

  private async askQuestion(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ) {
    const { run, idea, piece, agent, view } = await this.scope(ctx);
    if (piece.state === 'locked') throw new AgentGatewayRefusal('piece_locked');
    const [all, m] = await Promise.all([
      this.store.questions(idea.id),
      this.material(run, idea, piece, agent),
    ]);
    // Chunk 10q: one round waits per idea: the cards one run asked, on one piece, at most
    // BATCH_QUESTIONS questions and BATCH_CONFIRMS confirms, one card per check.
    const waiting = all.filter((q) => q.status === 'asked');
    // 12-25: a check Settings gives to someone else goes to them, on a card of its own.
    const { keys: wantKeys, to: passTo } = await routeCard(
      this.store,
      (id) =>
        this.toggles
          .hasToggle(id, FeatureToggleKey.PRODUCT_HUB)
          .catch(() => false),
      {
        ideaPieceId: piece.id,
        ownerUserId: idea.ownerUserId,
        keys: Array.isArray(input.criterionKeys)
          ? input.criterionKeys.map((k) => text(k, 80))
          : [],
      },
    );
    input = { ...input, criterionKeys: wantKeys };
    const full = batchRefusal({
      waiting: waiting.map((q) => ({
        runId: q.runId,
        ideaPieceId: q.ideaPieceId,
        format: q.format,
        criterionKeys: q.criterionKeys,
      })),
      runId: run.id,
      ideaPieceId: piece.id,
      confirms: input.confirms === true,
      criterionKeys: wantKeys,
    });
    if (full)
      throw new AgentGatewayRefusal(full, {
        text: waiting[0]?.text ?? '',
        waiting: waiting.length,
      });
    const af = await this.answerFirst(view, piece, m, false);
    // A check out with someone on a passed card isn't asked of the owner meanwhile (chunk 07),
    // nor one held by a conflict with the strategy (chunk 09).
    const out = [...passedOut(m.questions), ...m.held];
    const gaps = piece.criteria
      .filter((c) => c.required && c.verdict !== 'met')
      .map((c) => c.key)
      .filter((k) => !out.includes(k));
    // Chunk 10q: a settled check is never asked (not a gap), nor one answered since the last grade.
    const awaiting = awaitingGrade(
      m.questions,
      gaps,
      this.store.lastGradedAt
        ? await this.store.lastGradedAt(idea.id, piece.id)
        : undefined,
      piece.id,
    );
    const askable = wantKeys.filter((k) => gaps.includes(k));
    // Chunk 10q: a check only a checkable source meets never gets a card (a yes can't meet it).
    const sourceOnly = piece.criteria
      .filter((c) => c.evidenceRule === 'source')
      .map((c) => c.key);
    if (wantKeys.some((k) => sourceOnly.includes(k))) {
      throw new AgentGatewayRefusal('source_only', {
        detail: `Only a checkable source meets ${wantKeys.filter((k) => sourceOnly.includes(k)).join(', ')}: record research or flag a conflict instead.`,
      });
    }
    const agentWrites = this.agentWrites(idea.state, view, piece, m);
    if (wantKeys.length && wantKeys.every((k) => agentWrites.includes(k))) {
      throw new AgentGatewayRefusal('agent_writes', {
        detail: `The person isn't asked about ${wantKeys.join(', ')}: the agent writes it.`,
      });
    }
    if (
      wantKeys.length &&
      this.pastTheMost(idea.state, view, m, wantKeys).length === wantKeys.length
    ) {
      throw new AgentGatewayRefusal('question_limit', {
        detail: `This idea has asked its ${m.asking!.limits.max} questions: the agent writes what is left.`,
      });
    }
    if (askable.length && askable.every((k) => awaiting.includes(k))) {
      throw new AgentGatewayRefusal('awaiting_grade', {
        detail: `Answered since the last grade: ${askable.join(', ')}.`,
      });
    }
    // A confirm card may serve a check research answered or a linked twin's earlier answer.
    const planned = af.plan.find(
      (s) => s.decision === 'confirm' && wantKeys.includes(s.key),
    );
    const checked = checkQuestion(
      planned && input.confirms === true && !text(input.researchNote, 10)
        ? { ...input, researchNote: planned.statement }
        : input,
      gaps,
      m.questions,
      [...new Set([...researchedKeys(m.research), ...confirmKeys(af.plan)])],
      m.since,
      evidencePlanKeys(piece.criteria, m.research),
    );
    if (!checked.ok) {
      throw new AgentGatewayRefusal(
        checked.refused,
        checked.detail ? { detail: checked.detail } : {},
      );
    }
    // Chunk 10q: every card proposes answers (options with one recommended, or a statement to
    // confirm); free text only with the reason nothing could be proposed.
    // A confirm draft checkQuestion asked as a plain question: its Yes/No are not answers to
    // the check, so the card proposes the system's options for it or asks for the person's words.
    const demoted = input.confirms === true && !checked.question.confirms;
    const shaped = shapeCard({
      raw: demoted
        ? {
            ...input,
            confirms: false,
            options: undefined,
            statement: undefined,
            noOptionsReason: DEMOTED_CONFIRM_REASON,
          }
        : input,
      checked: checked.question,
      plan: af.plan,
      catalog: af.catalog,
      ideaWords: `${idea.title} ${idea.words}`,
      // On this check, or on the check it is linked to (strategic_fit ↔ names_bet).
      outsideChosen: m.allQuestions.some(
        (q) =>
          q.status === 'answered' &&
          String(q.answer ?? '').startsWith(OUTSIDE_BETS_OPTION) &&
          q.criterionKeys.some(
            (k) =>
              wantKeys.includes(k) ||
              wantKeys.some(
                (w) => linkForTwin(piece.piece.key, w)?.primary.key === k,
              ),
          ),
      ),
    });
    if (!shaped.ok) {
      throw new AgentGatewayRefusal(
        shaped.refused,
        shaped.detail ? { detail: shaped.detail } : {},
      );
    }
    const card = shaped.card;
    const id = await this.store.insertQuestion({
      ideaId: idea.id,
      ideaPieceId: piece.id,
      runId: run.id,
      criterionKeys: checked.question.criterionKeys,
      text: checked.question.text,
      why: checked.question.why,
      researchNote: card.researchNote,
      format: card.format,
      options: card.options,
      multi: card.multi,
      sources: card.sources,
      noOptionsReason: card.noOptionsReason,
      passTo,
    });
    if (!id) throw new AgentGatewayRefusal('question_waiting');
    this.logger.info(
      `[PRODUCT_HUB_INTERVIEW] asked run=${run.id} idea=${idea.id} checks=${checked.question.criterionKeys.join(',')} format=${card.format} options=${card.options.length}${card.format === HUB_CONFIRM_FORMAT ? ' confirm' : ''}`,
    );
    return { ok: true, questionId: id, format: card.format };
  }

  // ── Chunk 09: the Strategy Agent's model ─────────────────────────────────────

  /** The Strategy fit agent's read of the strategy: statements with their state. Read-only. */
  private async strategyStatements(ctx: AgentGatewayCallContext) {
    const { agent } = await this.scope(ctx);
    // Chunk 10q: the idea agent reads it too, to propose the bet an idea serves.
    if (agent !== 'strategy' && agent !== 'idea')
      throw new AgentGatewayRefusal('not_strategy_fit');
    const out = await this.strategy.statements();
    return {
      ok: true,
      version: out.version,
      // `title` + `text` make each statement a source a finding may cite (sourceHits).
      statements: out.statements.map((st) => ({
        id: st.id,
        title: strategyLabel(st),
        status: st.status,
        text: st.statement,
      })),
    };
  }

  /** Chunk 10q: the strategy in one read (see HUB_ANSWER_FIRST_TOOL_DEFS). */
  private async strategyOverview(ctx: AgentGatewayCallContext) {
    const { idea } = await this.scope(ctx);
    if (!this.reads) throw new AgentGatewayRefusal('source_unavailable');
    const out = await this.reads.strategyOverview(idea.id);
    // `items` make each part a source a finding may cite (sourceHits).
    return {
      ...out,
      items: [
        ...(out.summary
          ? [
              {
                title: 'Strategy page',
                text: out.summary,
                sourceRef: 'strategy:summary',
              },
            ]
          : []),
        ...[...out.bets, ...out.wontDo, ...out.whoWeServe, ...out.measures].map(
          (s) => ({
            title: 'Strategy page',
            text: s.text,
            sourceRef: `strategy_element:${s.id}`,
          }),
        ),
        ...out.goalImpact.map((g) => ({
          title: 'Old Roadmap goal impact',
          text: `${g.goal}: ${g.helped ? 'helps' : 'does not help'}. ${g.reason ?? ''}`.trim(),
          sourceRef: 'roadmap:goal_impact',
        })),
      ],
    };
  }

  /** Chunk 10q: Ally's roles and org types, names and counts only. */
  private async catalog(ctx: AgentGatewayCallContext) {
    await this.scope(ctx);
    if (!this.reads) throw new AgentGatewayRefusal('source_unavailable');
    const out = await this.reads.catalog();
    return {
      ok: true,
      ...out,
      items: [
        {
          title: "Ally's roles",
          text: out.roles.map((r) => `${r.name} (${r.people})`).join(', '),
          sourceRef: 'catalog:roles',
        },
        {
          title: 'Org types Ally serves',
          text: out.orgTypes
            .map((o) => `${o.name} (${o.targetOrgs})`)
            .join(', '),
          sourceRef: 'catalog:org_types',
        },
      ],
    };
  }

  /** Chunk 10q: the Skills Store's edits, counts only (see HUB_PROMPT_EDITS_TOOL). */
  private async promptEdits(ctx: AgentGatewayCallContext, days: number) {
    await this.scope(ctx);
    if (!this.reads) throw new AgentGatewayRefusal('source_unavailable');
    const out = await this.reads.promptEdits(days);
    const active = out.areas.filter((a) => a.edits > 0);
    return {
      ok: true,
      ...out,
      items: [
        {
          title: `Skills Store edits, last ${out.days} days`,
          text:
            (active.length
              ? active
                  .map(
                    (a) =>
                      `${a.area}: ${a.edits} edits to ${a.prompts} prompts by ${a.editors} people`,
                  )
                  .join('; ')
              : 'No prompt was edited by a person') +
            `. Prompts per area: ${out.areas.map((a) => `${a.area} ${a.prompts}`).join(', ')}.`,
          sourceRef: `analytics:prompt-edits last ${out.days} days`,
        },
        {
          title: 'Skills Store editors by role',
          text: out.roles.length
            ? `Prompt editors in the last ${out.days} days hold these roles: ${out.roles.map((r) => `${r.role} (${r.editors})`).join(', ')}.`
            : `No person edited a prompt in the last ${out.days} days.`,
          sourceRef: `analytics:prompt-editors last ${out.days} days`,
        },
      ],
    };
  }

  /**
   * The idea seems to contradict a statement. Code decides what that means: only a *decided*
   * statement is a conflict, and the interview doesn't argue it. It files a card on the strategy
   * owner's feed (when that owner holds PRODUCT_HUB) and the criterion waits for their answer.
   * A hypothesis or an unknown is refused here: it is evidence, never a conflict.
   */
  private async flagConflict(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ) {
    const { run, idea, piece, agent } = await this.scope(ctx);
    if (agent !== 'strategy') throw new AgentGatewayRefusal('not_strategy_fit');
    if (piece.state === 'locked') throw new AgentGatewayRefusal('piece_locked');
    const criterionKey = text(input.criterionKey, 80);
    const elementId = text(input.elementId, 60);
    const reason = text(input.reason, INTERVIEW_LIMITS.CONFLICT_REASON_MAX);
    if (!piece.criteria.some((c) => c.key === criterionKey))
      throw new AgentGatewayRefusal('unknown_check');
    if (!reason) throw new AgentGatewayRefusal('needs_reason');
    const element = await this.strategy.element(elementId);
    if (!element || element.retired)
      throw new AgentGatewayRefusal('statement_not_found');
    if (element.status !== 'decided') {
      throw new AgentGatewayRefusal('not_decided', {
        detail:
          'Only a decided statement can conflict. Record this as research instead.',
      });
    }
    const mine = (await this.store.conflicts(idea.id)).filter(
      (c) => c.runId === run.id,
    );
    if (mine.length >= INTERVIEW_LIMITS.CONFLICTS_PER_RUN)
      throw new AgentGatewayRefusal('too_many_conflicts');
    const id = await this.store.insertConflict({
      ideaId: idea.id,
      ideaPieceId: piece.id,
      runId: run.id,
      criterionKey,
      elementId: element.id,
      sectionTitle: element.section ?? '',
      statement: element.statement,
      reason,
    });
    if (!id) throw new AgentGatewayRefusal('already_raised');

    // Nothing reaches anyone without the Hub toggle (rule 9): no owner, or an owner without
    // PRODUCT_HUB, leaves it unfiled. The criterion still waits.
    const owner = await this.strategy.owner().catch(() => null);
    const reachable =
      !!owner &&
      (await this.toggles
        .hasToggle(owner.userId, FeatureToggleKey.PRODUCT_HUB)
        .catch(() => false));
    if (!owner || !reachable) {
      await this.store.updateConflict(id, {
        status: 'not_filed',
        strategyOwnerUserId: owner?.userId ?? null,
      });
      this.logger.info(
        `[PRODUCT_HUB_INTERVIEW] conflict not filed run=${run.id} idea=${idea.id} element=${element.id}`,
      );
      return { ok: true, conflictId: id, filed: false };
    }
    let questionId: string;
    try {
      questionId = await this.strategy.fileCard({
        ideaTitle: idea.title,
        statement: element.statement,
        reason,
        elementId: element.id,
        conflictId: id,
      });
    } catch (e) {
      await this.store.updateConflict(id, {
        status: 'not_filed',
        strategyOwnerUserId: owner.userId,
      });
      this.logger.warn(
        `[PRODUCT_HUB_INTERVIEW] conflict card failed run=${run.id}: ${(e as Error)?.message}`,
      );
      return { ok: true, conflictId: id, filed: false };
    }
    await this.store.updateConflict(id, {
      status: 'open',
      strategyQuestionId: questionId,
      strategyOwnerUserId: owner.userId,
    });
    this.logger.info(
      `[PRODUCT_HUB_INTERVIEW] conflict filed run=${run.id} idea=${idea.id} element=${element.id} card=${questionId}`,
    );
    return { ok: true, conflictId: id, filed: true };
  }
}
