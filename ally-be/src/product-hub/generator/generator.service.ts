import {
  manageInput,
  planOf,
  strategyPageOf,
  TRIED_READ,
} from './manage.rules';
import { asMeasured } from './connectors/quality-judges.connector';
import { fenceScrub } from 'src/strategy-agent/util/strategy-fence.util';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import type { EntityManager } from 'typeorm';
import { AgentGatewayTokenService } from 'src/agent-gateway/agent-gateway-token.service';
import {
  AgentGatewayRefusal,
  type AgentGatewayCallContext,
  type AgentGatewayCallRecord,
  type AgentGatewayTool,
} from 'src/agent-gateway/agent-gateway.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { AnalyticsAgentService } from 'src/analytics-agent/service/analytics-agent.service';
import { AgentsBudgetService } from 'src/llm-agent/service/agents-budget.service';
import { CodeToolsService } from 'src/builder/service/code-tools.service';
import { StrategyToolsService } from 'src/strategy-agent/tools/strategy-tools.service';
import { HubDefinitionsService } from '../decision-rules/hub-definitions.service';
import { HUB_AGENT_GATEWAY } from '../front-door/front-door.constants';
import {
  STRATEGY_LINK,
  type StrategyLinkPort,
} from '../interview/strategy-link.service';
import { contextQueries } from '../interview/research-sources';
import { HubResearchSources } from '../interview/research-sources.service';
import { waitedLongEnough } from '../needs-you/needs-you.rules';
import { type BatchNote, NotesService } from '../notes/notes.service';
import { CASE_PIECE_KEY } from '../opportunities/opportunities.constants';
import { HubBugQuestionsService } from '../bug-questions/bug-questions.service';
import type { PastBet } from '../outcomes/bet-result.rules';
import { HubBetResultsService } from '../outcomes/bet-result.service';
import { HubOutcomesService } from '../outcomes/outcomes.service';
import { HubPrdQuestionsService } from '../prd-questions/prd-questions.service';
import type { OwnerSaid } from '../prd-questions/prd-questions.rules';
import { HubReleaseAskService } from '../outcomes/release-ask.service';
import { PlanImportService } from '../plans/plan-import.service';
import { PrdDocumentService } from '../prd-document/prd-document.service';
import {
  HUB_SIGNAL_CONNECTORS,
  PackedSignal,
  SignalConnector,
  cleanSignal,
} from './signal-connectors';
import type { GeneratedDraftDecisionPort } from '../owner-decisions/owner-decisions.hook';
import {
  OWNER_DECISION_STORE,
  type OwnerDecisionStorePort,
} from '../owner-decisions/owner-decisions.store';
import { nextToAsk } from '../roles/hub-roles.rules';
import { ProductHubAccessService } from '../service/product-hub-access.service';
import {
  GENERATOR_AI,
  type GenerationRunRequest,
  type GeneratorAiPort,
} from './generator-ai.client';
import { AnalyticsDesk } from './analytics-desk';
import {
  CODEBASE_PLACES,
  lookUpCodebase,
  lookUpManual,
  type CodebasePlace,
} from './codebase-lookup';
import type { HubGeneratorGatewayPort } from './generator-gateway.port';
import { GENERATOR_WEB, type GeneratorWebPort } from './generator-web';
import { HubWatchListService } from '../watch-list/watch.service';
import {
  ANALYTICS_NOT_YET,
  GENERATOR_LIMITS as L,
  GENERATOR_CASE_DRAFTS,
  GENERATOR_FIGURES,
  GENERATOR_PRD_SECTIONS,
  GENERATOR_TICK,
  GENERATOR_TOOLS,
  GENERATOR_CRITIC_MODELS,
  GENERATOR_DESK_MODEL,
  GENERATOR_WRITER_MODEL,
  GENERATOR_MODEL_ROLES,
  GENERATOR_TOOL_DEFS,
  SOURCE_REF_PREFIX,
  toolsOfSource,
  CANDIDATE_DECLINE_REASONS,
  CANDIDATE_REACTIONS,
  type CandidateReaction,
  type GenerationTrigger,
  type HubAgentSettings,
  type HubAgentSource,
} from './generator.constants';
import {
  asksLater,
  checksNotMet,
  enabledSources,
  dailyMinimumDue,
  dailyNotesDue,
  istDateOf,
  istDayStartOf,
  askedToday,
  leftOutToday,
  neverJudged,
  NOT_WRITTEN,
  dailyRunCapUsd,
  planRunCapUsd,
  fitWaitingCards,
  gateCandidates,
  gateDrafts,
  goalSpecOf,
  hubAgentSettings,
  bugGroupsOf,
  noteTopicsOf,
  pmFilingNote,
  monthLimitUsd,
  monthSpentUsd,
  runBudget,
  scheduledRunDue,
  type GateContext,
  type GateDraft,
  type GateQuestion,
  withOldIdeasInTurn,
} from './generator.rules';
import {
  GENERATOR_STORE,
  type DraftQuestion,
  type GeneratedDraftRow,
  type GenerationInputRefs,
  type GenerationRunRow,
  type GeneratorStorePort,
  type SourceItem,
} from './generator.store';
import { ASK_LIMITS } from './ask.constants';
import { QUESTION_RANK } from '../question-budget/question-budget.rules';
import { QuestionBudgetService } from '../question-budget/question-budget.service';
import { HubRankingService } from '../ranking/ranking.service';
import {
  answerRef,
  noteAuthorsOf,
  parseHeld,
  parseLessons,
  parseStopped,
  pickExamples,
  stillMissing,
  stopReason,
  type HeldIdea,
} from './ask.rules';
import {
  lessonIdsOf,
  lessonsToRead,
  parseLessonCare,
} from './agent-lessons.rules';
import { HUB_LESSONS, type LessonsPort } from './lessons.port';
import {
  HUB_MODEL_DEFAULTS,
  HubModelsService,
  pickHubModel,
} from '../hub-models';
import type { HubMetric } from '../shelf/metrics.rules';
import { HubMetricReadingsService } from '../shelf/metric-readings.service';
import { HubMetricsService } from '../shelf/metrics.service';
import {
  draftVersion,
  keepParts,
  ONE_PAGE_LIMITS,
} from '../shelf/one-page.rules';
import { IDEA_PAGE, SHELF } from '../shelf/shelf.constants';
import { SHELF_STORE, type ShelfStorePort } from '../shelf/shelf.store';
import { directVendorFor } from 'src/llm/router/openrouter-model';
import { modelPrices } from 'src/debrief/util/debrief-budget.util';

const OFF = 'The Product Hub is not available for your account.';
const NOT_FOUND = 'That PRD does not exist.';
const day = 24 * 60 * 60_000;
const CANDIDATE_GONE = 'That candidate is no longer waiting for you.';

/**
 * 12-24: a question can be answered until the draft is decided, not only before it is sent.
 * 12-25: and while an idea waits for the answer.
 */
const takesAnswers = (state: string) =>
  state === 'asking' || state === 'with_owner' || state === 'waiting';

const TEST_MARK = '[test]';

/** Everyone who has had a question, so nobody is asked it twice. */
const hadQuestion = (q: DraftQuestion): Set<number> =>
  new Set([
    ...q.holders,
    ...q.passes.flatMap((p) => [p.fromUserId, p.toUserId]),
    ...[...(q.given ?? []), ...(q.unsure ?? [])].map((x) => x.userId),
  ]);

const newQuestion = (q: GateQuestion): Omit<DraftQuestion, 'holders'> => ({
  id: randomUUID(),
  text: q.text,
  proposedAnswers: q.proposedAnswers,
  recipients: q.recipients,
  ...(q.criterionKey ? { criterionKey: q.criterionKey } : {}),
  status: 'asked',
  answer: null,
  passes: [],
  askedAt: new Date().toISOString(),
});

const expired = (q: DraftQuestion): DraftQuestion =>
  q.status === 'asked' ? { ...q, status: 'expired' } : q;

/** Who had it before and didn't know, or didn't answer in time, oldest first. */
const askedBefore = (q: DraftQuestion): { userId: number; at: string }[] =>
  [
    ...(q.unsure ?? []),
    ...(q.movedAt ? q.holders.slice(0, -1) : [])
      .filter((id) => id !== q.answer?.userId)
      .map((userId) => ({
        userId,
        at: q.given?.find((g) => g.userId === userId)?.at ?? q.askedAt,
      })),
  ].sort((a, b) => a.at.localeCompare(b.at));

/** Where a waiting idea goes once nobody has an open question on it: null while someone does. */
const afterAsking = (questions: DraftQuestion[]) =>
  questions.some((q) => q.status === 'asked')
    ? null
    : questions.some((q) => q.status === 'answered')
      ? ('candidate' as const)
      : ('lapsed' as const);

type RunMode = 'drafts' | 'candidates' | 'draft_candidates';

/** Piece 9: a 👎 in the words the next run reads. */
export function declineFeedback(d: {
  title: string;
  reason: string | null;
  note: string | null;
}): string {
  const label =
    CANDIDATE_DECLINE_REASONS.find((r) => r.key === d.reason)?.label ?? null;
  return [
    `Candidate "${d.title.slice(0, 120)}" was turned down${label ? `: ${label.toLowerCase()}` : ''}.`,
    d.note?.trim() ?? '',
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, 1200);
}

const text = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

/**
 * A JSON value cut to a size: the agent's report is data, never trusted for its size.
 * 12-17: a list over the cap keeps its leading items that fit (the agent sends the
 * themes over the bar first), so a big run's report still shows; the 12-16 prod run
 * (277 inputs) lost its whole theme list to `{ truncated: true }`. Anything else over
 * the cap is still replaced by that marker.
 */
export const bounded = (v: unknown, maxChars = 40_000): unknown => {
  try {
    const s = JSON.stringify(v ?? null);
    if (s.length <= maxChars) return JSON.parse(s);
    if (!Array.isArray(v)) return { truncated: true };
    const kept: unknown[] = [];
    let size = 2;
    for (const item of v) {
      const one = JSON.stringify(item ?? null);
      if (size + one.length + 1 > maxChars) break;
      kept.push(JSON.parse(one));
      size += one.length + 1;
    }
    return kept;
  } catch {
    return null;
  }
};

const matches = (query: string, ...fields: unknown[]): boolean => {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);
  if (!words.length) return true;
  const hay = fields
    .map((f) => String(f ?? ''))
    .join(' ')
    .toLowerCase();
  return words.some((w) => hay.includes(w));
};

/** A draft's question, told apart from another draft's (`question-budget/`). */
const draftQuestionId = (q: { draftId: string; questionId: string }) =>
  `${q.draftId}:${q.questionId}`;

/**
 * Chunk 13g (plan.md HP12): the weekly Opportunity generator, ally-be's side. ally-be decides what
 * goes in and does every write; the Hub agent in ally-ai only reads and proposes.
 *
 *  - **Start** (the weekly tick on the setting's IST day and hour, or Run now): checks the queue
 *    (a full one skips the run) and the monthly budget, reserves the run's cap on a
 *    `product_hub_generation_runs` row, packs notes, rejection feedback, Opportunities, people,
 *    strategy goals and the PRD sections, signs a run token for `product_hub_agent` with the
 *    enabled sources' read tools plus `submit_drafts`, and posts it to ally-ai.
 *  - **Read tools** (on the gateway): Bug Hunter findings, UX signals, Report an issue (titles and
 *    stage only), PM Agent findings and the web (Gemini grounding). Every sourceRef a tool returns
 *    is remembered on the run, so the gate can tell a real citation from an invented one.
 *  - **submit_drafts:** the gate (generator.rules.ts) checks the schema, every citation and
 *    recipient, the reviewer, the evidence bar, duplicates, the exploration share and N. Passing
 *    drafts are written `asking` with their signals; every failure goes in the run report.
 *  - **Questions** go to the cited notes' authors and to experts who hold the Hub (while the Hub
 *    is owner-only, the product owners), in Decisions. When every question is answered, or
 *    Settings' days pass, the draft goes to the product owners (an `agent` decision row).
 *  - **The decision** (GeneratedDraftDecisionPort): Accept writes the Opportunity (Accepted for
 *    building, led by the assignee) with the draft as its first PRD version; Reject closes the
 *    draft for good.
 *  - **PM Agent filings** are copied in as notes (`source = pm_agent`) on the tick, read-only from
 *    `pm_agent_cards`: the old Roadmap filing is untouched.
 *
 * With PRODUCT_HUB off for every product owner, or Settings › Hub agent off, nothing runs: the tick
 * returns before reading anything else, Run now refuses, and a running run's tools refuse.
 */
@Injectable()
export class HubGeneratorService
  implements
    OnModuleInit,
    OnModuleDestroy,
    HubGeneratorGatewayPort,
    GeneratedDraftDecisionPort
{
  /** Piece 12's switch (GENERATOR_CASE_DRAFTS); a field so a spec can turn it on. */
  caseDrafts: boolean = GENERATOR_CASE_DRAFTS;

  private readonly logger = LoggerService.getInstance(HubGeneratorService.name);
  /** Grounded searches made per run, in this process. */
  private readonly webSearches = new Map<string, number>();
  /** GitHub searches made per run, in this process. */
  private readonly codeSearches = new Map<string, number>();
  private readonly librarySearches = new Map<string, number>();
  /** Questions each run has asked the Analytics Agent. */
  private desk?: AnalyticsDesk;

  constructor(
    @Inject(GENERATOR_STORE) private readonly store: GeneratorStorePort,
    @Inject(GENERATOR_AI) private readonly ai: GeneratorAiPort,
    @Inject(OWNER_DECISION_STORE)
    private readonly decisions: OwnerDecisionStorePort,
    private readonly notes: NotesService,
    private readonly tokens: AgentGatewayTokenService,
    private readonly toggles: FeatureToggleService,
    private readonly access: ProductHubAccessService,
    @Optional()
    @Inject(STRATEGY_LINK)
    private readonly strategy?: StrategyLinkPort,
    @Optional() private readonly strategyTools?: StrategyToolsService,
    @Optional() @Inject(GENERATOR_WEB) private readonly web?: GeneratorWebPort,
    /** 12-17: Settings › Models (absent in older specs: ally-ai's own models). */
    @Optional() private readonly models?: HubModelsService,
    /** Piece 7 (12-18): one connector per source other than notes. */
    @Optional()
    @Inject(HUB_SIGNAL_CONNECTORS)
    private readonly connectors: SignalConnector[] = [],
    @Optional() private readonly prdDocument?: PrdDocumentService,
    /** The Analytics figures (absent in older specs: the tool refuses). */
    @Optional() private readonly research?: HubResearchSources,
    /** What Ally already has (absent in older specs: the tool refuses). */
    @Optional() private readonly code?: CodeToolsService,
    /** Totals-only questions to the Analytics Agent (absent in older specs: the tool refuses). */
    @Optional() private readonly analyticsAgent?: AnalyticsAgentService,
    /** 12-23: what the Hub's words mean and what makes an opportunity good. */
    @Optional() private readonly definitions?: HubDefinitionsService,
    /** 12-23: plans saved from Claude Code, copied in as notes (absent in older specs). */
    @Optional() private readonly plans?: PlanImportService,
    /** 12-25: asks whether a problem held as a bug should be reported (absent in older specs). */
    @Optional() private readonly bugQuestions?: HubBugQuestionsService,
    /** 12-25: what the agent learned about writing (absent in older specs: none). */
    @Optional() @Inject(HUB_LESSONS) private readonly lessons?: LessonsPort,
    /** 12-25: what became of accepted proposals (absent in older specs). */
    @Optional() private readonly outcomes?: HubOutcomesService,
    /** 12-28: keeps the strongest first (absent in older specs: the card's own score). */
    @Optional() private readonly ranking?: HubRankingService,
    /** 12-29: the shelf (both absent in older specs, and with no metric: drafts as before). */
    @Optional() private readonly metrics?: HubMetricsService,
    @Optional() @Inject(SHELF_STORE) private readonly shelf?: ShelfStorePort,
    /** 12-29: the day's questions for whoever decides (absent in older specs: no limit). */
    @Optional() private readonly budget?: QuestionBudgetService,
    /** 12-30: whether earlier PRDs paid off (absent in older specs). */
    @Optional() private readonly bets?: HubBetResultsService,
    /** 12-30: "Is it live?", once a PRD's code has merged (absent in older specs). */
    @Optional() private readonly releases?: HubReleaseAskService,
    /** 12-30: the one budget for every agent (absent in older specs: the Hub's own). */
    @Optional() private readonly agents?: AgentsBudgetService,
    /** 12-30: the outside organisations it follows (absent in older specs). */
    @Optional() private readonly watch?: HubWatchListService,
    /** 12-30: metrics Ally reads by itself (absent in older specs). */
    @Optional() private readonly readings?: HubMetricReadingsService,
    /** 12-30: questions whose answers make the next PRDs better (absent in older specs). */
    @Optional() private readonly prdQuestions?: HubPrdQuestionsService,
  ) {}

  private monthSpent(s: HubAgentSettings, now: Date, shown = false) {
    return monthSpentUsd(s, this.store, this.agents, now, shown);
  }

  /** Writes the next PRD in a moment, once several decisions in a row are made. */
  private nextTimer: NodeJS.Timeout | null = null;

  onModuleDestroy(): void {
    if (this.nextTimer) clearTimeout(this.nextTimer);
  }

  /**
   * 12-29 (owner): the metrics PRDs are written for. With at least one, the agent keeps a shelf of
   * three one-page PRDs and writes one at a time, each after the last decision. With none (null) it
   * works as before.
   */
  private async betMetrics(): Promise<HubMetric[] | null> {
    if (!this.metrics || !this.shelf) return null;
    const current = await this.metrics.current();
    return current.length ? current : null;
  }

  onModuleInit(): void {
    this.budget?.registerSource('hub-drafts', async (userId) =>
      (await this.openQuestions(userId)).map((q) => ({
        kind: 'draft' as const,
        id: draftQuestionId(q),
        rank: QUESTION_RANK.normal,
        since: q.since,
        prd: 'asked' as const,
      })),
    );
    scheduledTaskRegistry.register(
      GENERATOR_TICK.interval,
      GENERATOR_TICK.task,
      async () => {
        await this.tick();
      },
    );
  }

  // ── Switches ───────────────────────────────────────────────────────────────

  async settings(): Promise<HubAgentSettings> {
    return hubAgentSettings(await this.store.settingsRaw());
  }

  hasHub(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }

  /** The product owners who hold the Hub (Settings › People, with the product owner fallback). */
  async ownersWithHub(): Promise<number[]> {
    const out: number[] = [];
    for (const id of await this.decisions.ownerIds())
      if (await this.hasHub(id)) out.push(id);
    return out;
  }

  /** Runs happen only with the Hub agent on and a product owner who holds the Hub. */
  private async live(): Promise<HubAgentSettings | null> {
    const s = await this.settings();
    if (!s.enabled) return null;
    return (await this.ownersWithHub()).length ? s : null;
  }

  private async assertHub(userId: number) {
    if (!(await this.hasHub(userId))) throw new ForbiddenException(OFF);
  }

  private async assertEditor(userId: number) {
    await this.assertHub(userId);
    if (!(await this.access.looksAfterSettings(userId)))
      throw new ForbiddenException(
        'Only people who look after Settings can see and run the agent.',
      );
  }

  // ── The tick ───────────────────────────────────────────────────────────────

  async tick(now = new Date()): Promise<{ started: string | null }> {
    // Counts, not a model: metrics stay current while the agent is off.
    await this.readings
      ?.advance(now)
      .catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] metrics not read: ${(e as Error)?.message}`,
        ),
      );
    const s = await this.live();
    if (!s) return { started: null };
    await this.sweepStale(now).catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] sweep failed: ${(e as Error)?.message}`,
      ),
    );
    if (s.sources.pm_agent)
      await this.copyPmFilings().catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] PM Agent copy failed: ${(e as Error)?.message}`,
        ),
      );
    await this.copySavedPlans();
    await this.askNext(now).catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] questions not moved on: ${(e as Error)?.message}`,
      ),
    );
    await this.bugQuestions
      ?.advance(now)
      .catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] bug questions not moved on: ${(e as Error)?.message}`,
        ),
      );
    await this.outcomes
      ?.advance(now)
      .catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] outcomes not moved on: ${(e as Error)?.message}`,
        ),
      );
    await this.releases
      ?.advance(now)
      .catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] "Is it live?" not moved on: ${(e as Error)?.message}`,
        ),
      );
    await this.prdQuestions
      ?.advance(now)
      .catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] questions for PRDs not kept up: ${(e as Error)?.message}`,
        ),
      );
    await this.watch
      ?.advance(s, now)
      .catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] watch list not moved on: ${(e as Error)?.message}`,
        ),
      );
    await this.advanceDrafts(now, s).catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] drafts not moved on: ${(e as Error)?.message}`,
      ),
    );
    const shelf = await this.betMetrics();
    if (shelf) {
      const n = await this.shelf!.recheckOld().catch((e) => {
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] old proposals not sent back: ${(e as Error)?.message}`,
        );
        return 0;
      });
      if (n)
        this.logger.info(
          `[PRODUCT_HUB_GENERATOR] ${n} proposals from before the shelf go through its checks`,
        );
    }
    await this.ranking?.refresh();
    const due = scheduledRunDue(now, s);
    if (due && !(await this.store.scheduledRunTaken('schedule', due))) {
      const run = await this.start('schedule', due, null, s, now);
      return { started: run?.id ?? null };
    }
    const daily = await this.newNotesRun(now, s).catch((e) => {
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] new notes not checked: ${(e as Error)?.message}`,
      );
      return null;
    });
    if (daily) return { started: daily.id };
    // Piece 9: 👍 candidates a run hasn't taken yet (one waited behind a running run).
    const liked = await this.draftLiked(s, now).catch((e) => {
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] liked candidates not drafted: ${(e as Error)?.message}`,
      );
      return null;
    });
    if (liked) return { started: liked.id };
    const more = await (
      shelf ? this.lookForMore(now, s) : this.dailyMinimumRun(now, s)
    ).catch((e) => {
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] daily minimum not checked: ${(e as Error)?.message}`,
      );
      return null;
    });
    return { started: more?.id ?? null };
  }

  /**
   * 12-23 (owner): the daily check. A run only when a person has written a note since the last
   * finished run, at most one a day; behind a running run it waits for the next tick.
   */
  private async newNotesRun(
    now: Date,
    s: HubAgentSettings,
  ): Promise<GenerationRunRow | null> {
    const date = dailyNotesDue(now, s);
    if (!date || (await this.store.scheduledRunTaken('new_notes', date)))
      return null;
    const since = new Date(now.getTime() - L.NOTES_LOOKBACK_DAYS * day);
    if (!(await this.store.hasNewNotes(since))) return null;
    return this.start('new_notes', date, null, s, now);
  }

  /**
   * 12-25 (owner): the day is short of its minimum and nothing it found is left to draft, so the
   * agent looks once more, further back and at everything again. One such look a day: the bar
   * stays where it is, so a day with too little evidence ends with fewer (`today` says why).
   */
  private async dailyMinimumRun(
    now: Date,
    s: HubAgentSettings,
  ): Promise<GenerationRunRow | null> {
    if (await this.store.runningRun()) return null;
    const date = dailyMinimumDue(
      now,
      s,
      await this.store.sentSince(istDayStartOf(now)),
    );
    if (!date || (await this.store.openDraftCount()) >= s.queueMax) return null;
    if (await this.store.scheduledRunTaken('daily_min', date)) return null;
    return this.start('daily_min', date, null, s, now);
  }

  /** A run that never called submit_drafts fails; its reservation is released (spend unknown = 0). */
  /**
   * 12-30: too few researched problems are left to choose from: look for more, once a day. Fewer PRDs
   * is a fine outcome of a day with little to go on.
   */
  private async lookForMore(
    now: Date,
    s: HubAgentSettings,
  ): Promise<GenerationRunRow | null> {
    if (await this.store.runningRun()) return null;
    const date = dailyMinimumDue(
      now,
      { ...s, autoDraft: true, minPerDay: 1 },
      0,
    );
    if ((await this.shelf!.backlog()) >= SHELF.BACKLOG_MIN) return null;
    if (!date || (await this.store.scheduledRunTaken('daily_min', date)))
      return null;
    return this.start('daily_min', date, null, s, now);
  }

  private async sweepStale(now: Date) {
    for (const run of await this.store.staleRuns(
      new Date(now.getTime() - L.RUN_STALE_MS),
    )) {
      await this.store.finishRun(run.id, {
        status: 'failed',
        stopReason: 'no_submit',
        report: { error: 'The Hub agent did not finish this run in time.' },
      });
      this.webSearches.delete(run.id);
      this.codeSearches.delete(run.id);
      this.librarySearches.delete(run.id);
      this.desk?.forget(run.id);
    }
  }

  /**
   * 12-23: plans saved from Claude Code, copied in as their author's notes, once each, before the
   * run checks decide whether there is anything new to read. A failure (GitHub unreachable) costs
   * this tick's copy only: the next tick reads the branch again.
   */
  private async copySavedPlans(): Promise<void> {
    await this.plans
      ?.importNew()
      .catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] saved plans not copied in: ${(e as Error)?.message}`,
        ),
      );
  }

  /** PM Agent filings (filed recommendations) copied in as notes, once each. */
  async copyPmFilings(): Promise<number> {
    let n = 0;
    for (const card of await this.store.pmFilingsToCopy(L.PM_COPY_BATCH)) {
      if (await this.store.insertPmNote(card.id, pmFilingNote(card))) n += 1;
    }
    if (n)
      this.logger.info(
        `[PRODUCT_HUB_GENERATOR] copied ${n} PM Agent filings as notes`,
      );
    return n;
  }

  // ── Starting a run ─────────────────────────────────────────────────────────

  /** Run now, from Settings › Hub agent. */
  async runNow(userId: number) {
    await this.assertEditor(userId);
    const s = await this.live();
    if (!s)
      throw new ConflictException(
        'The Hub agent is off. Switch it on in Settings › Agent first.',
      );
    if (await this.store.runningRun())
      throw new ConflictException('A run is going. Wait for it to finish.');
    // A plan saved a minute ago is read by this run, not the next one.
    await this.copySavedPlans();
    const run = await this.start('manual', null, userId, s, new Date());
    return run ? this.runView(run, []) : null;
  }

  private async start(
    trigger: GenerationTrigger,
    scheduledFor: string | null,
    requestedBy: number | null,
    s: HubAgentSettings,
    now: Date,
    liked: GeneratedDraftRow[] = [],
  ): Promise<GenerationRunRow | null> {
    const metrics = await this.betMetrics();
    // Piece 9: a weekly run proposes candidates; a 👍 drafts them; off = drafts as before.
    const mode: RunMode =
      trigger === 'candidate'
        ? 'draft_candidates'
        : s.autoDraft || s.candidateCards || metrics
          ? 'candidates'
          : 'drafts';
    const base = {
      trigger,
      scheduledFor,
      requestedBy,
      settings: s as unknown as Record<string, unknown>,
    };
    const skip = (stopReason: string) =>
      this.store.insertRun({
        ...base,
        status: 'skipped',
        stopReason,
        capUsd: 0,
        maxDrafts: 0,
        inputCounts: {},
        inputRefs: {},
      });
    // 12-31: a PRD's session may run beside others like it; everything else runs alone.
    const sessions =
      metrics && mode === 'draft_candidates' && liked.length === 1
        ? SHELF.SESSIONS
        : 1;
    const going = await this.store.running();
    if (
      going.length >= sessions ||
      going.some((r) => r.trigger !== 'candidate')
    ) {
      // A scheduled run while another is going: the week is marked, so it isn't retried every tick.
      return trigger === 'schedule' ? skip('run_going') : null;
    }
    const open = await this.store.openDraftCount();
    const leftToday =
      s.maxPerDay - (await this.store.sentSince(istDayStartOf(now)));
    if (mode === 'drafts' && leftToday <= 0) return skip('day_full');
    // A candidates run writes no drafts, so the queue doesn't hold it up; a 👍 run drafts only
    // what the queue has room for (`draftLiked` picked that many).
    const maxDrafts =
      mode === 'candidates'
        ? s.maxDrafts
        : mode === 'draft_candidates'
          ? liked.length
          : Math.min(s.maxDrafts, s.queueMax - open, leftToday);
    if (maxDrafts <= 0) return skip('queue_full');
    const budget = runBudget(
      s,
      await this.monthSpent(s, now),
      trigger === 'new_notes' ||
        trigger === 'daily_min' ||
        // A few PRDs, not a week's work.
        (metrics && trigger === 'candidate')
        ? metrics
          ? planRunCapUsd(s, trigger === 'candidate' ? 'session' : 'plan')
          : dailyRunCapUsd(s)
        : undefined,
    );
    if ('skip' in budget) return skip(budget.skip);

    const wider = trigger === 'daily_min';
    const packed = await this.pack(
      s,
      wider ? L.WIDER_LOOKBACK : 1,
      mode !== 'draft_candidates',
    );
    if (mode === 'draft_candidates') {
      liked = await this.withEarlierAnswers(liked);
      await this.packLiked(packed, liked);
      if (metrics) {
        packed.refs.metrics = metrics;
        packed.refs.directResult = true;
      }
    }
    // Piece 12: drafts answer the Opportunity case as a manual idea does, and pick a type.
    const kase = this.caseDrafts
      ? ((await this.store.caseShape?.()) ?? null)
      : null;
    const types = this.caseDrafts
      ? ((await this.store.ideaTypes?.()) ?? [])
      : [];
    if (kase)
      packed.refs.case = {
        criteriaSetId: kase.criteriaSetId,
        criteria: kase.criteria.map((c) => ({
          key: c.key,
          required: c.required,
        })),
      };
    if (types.length)
      packed.refs.typeIds = Object.fromEntries(types.map((t) => [t.key, t.id]));
    const sources = enabledSources(s);
    const toolSources = sources.filter((k) => toolsOfSource(k).length);
    if (
      mode !== 'draft_candidates' &&
      !packed.notes.length &&
      !packed.signals.length &&
      !toolSources.length
    )
      return skip('nothing_to_read');
    packed.refs.mode = mode;
    // 01-01: with metrics, a run that looks for problems starts from the strategy and its goals.
    const lastPlan = metrics
      ? ((await this.store.lastPlan?.().catch(() => null)) ?? null)
      : null;
    const manage =
      metrics && mode === 'candidates' && packed.statements.length
        ? manageInput(packed.statements, lastPlan, {
            tried: (await this.store.tried?.(TRIED_READ).catch(() => [])) ?? [],
            results: await this.pastBets(),
            ownerSaid: await this.ownerSaid(),
          })
        : null;
    if (manage) packed.refs.metrics = metrics!;
    const definitions = await this.definitions?.current('all');
    if (definitions?.version) packed.refs.rulesVersion = definitions.version;

    const run = await this.store.insertRun({
      ...base,
      status: 'running',
      capUsd: budget.budgetUsd,
      maxDrafts,
      inputCounts: {
        notes: packed.notes.length,
        personNotes: packed.notes.filter((n) => n.source === 'person').length,
        pmAgentNotes: packed.notes.filter((n) => n.source === 'pm_agent')
          .length,
        roadmapIdeas: packed.notes.filter((n) => n.source === 'roadmap_ideas')
          .length,
        signals: packed.signals.length,
        ...packed.signalCounts,
        feedback: packed.feedback.length,
        opportunities: packed.opportunities.length,
        people: packed.people.length,
        goals: packed.goals.length,
        lanes: packed.goalSpec.lanes.length,
        nonGoals: packed.goalSpec.nonGoals.length,
        openDrafts: open,
        ...(mode === 'draft_candidates' ? { candidates: liked.length } : {}),
      },
      inputRefs: packed.refs,
      sessions,
    });
    if (!run) return null; // this week's or today's scheduled run exists, or another is going
    // 12-22: the run's input included these notes, so their authors can no longer withdraw them.
    await this.notes.markReadByAgent(
      packed.notes
        .filter((n) => n.source === 'person' || n.source === 'pm_agent')
        .map((n) => n.id),
    );
    let chosen = liked;
    if (mode === 'draft_candidates') {
      const taken = new Set(
        await this.store.takeForRun(
          liked.map((c) => c.id),
          run.id,
        ),
      );
      chosen = liked.filter((c) => taken.has(c.id));
      if (!chosen.length) {
        await this.store.finishRun(run.id, {
          status: 'skipped',
          stopReason: 'nothing_to_draft',
          report: {},
        });
        return this.store.run(run.id);
      }
    }
    const tools = [
      ...toolSources.flatMap(toolsOfSource),
      GENERATOR_TOOLS.RENEW_TOKEN,
      GENERATOR_TOOLS.SUBMIT,
    ];
    try {
      await this.ai.start({
        runId: run.id,
        runToken: this.tokens.sign({
          agent: HUB_AGENT_GATEWAY,
          runId: run.id,
          tools,
        }),
        gatewayUrl: this.tokens.gatewayUrl(),
        budgetUsd: budget.budgetUsd,
        maxDrafts,
        explorationShare: s.explorationOneIn > 0 ? 1 / s.explorationOneIn : 0,
        evidenceBar: {
          minSignals: s.evidenceMinSignals,
          minPersonNotes: s.evidenceMinPersonNotes,
        },
        sources,
        tools: toolSources
          .flatMap(toolsOfSource)
          .filter((name) => GENERATOR_TOOL_DEFS[name])
          .map((name) => ({ name, ...GENERATOR_TOOL_DEFS[name] })),
        notes: packed.notes,
        signals: packed.signals,
        feedback: packed.feedback,
        opportunities: packed.opportunities,
        people: packed.people,
        strategy: {
          goals: packed.goals,
          ...(strategyPageOf(lastPlan) ?? {}),
        },
        ...(manage
          ? {
              manage,
              metrics: await this.metricsFor(metrics!, now),
              waitingPrds: ((await this.store.waitingPrds?.()) ?? []).map(
                ({ title, summary }) => ({ title, summary }),
              ),
            }
          : {}),
        prdSections: [...GENERATOR_PRD_SECTIONS],
        ...(definitions
          ? {
              definitions: definitions.text,
              definitionWords: definitions.words,
            }
          : {}),
        ...(kase
          ? {
              caseCriteria: kase.criteria.map((c) => ({
                key: c.key,
                label: c.label,
                check: c.check,
                required: c.required,
              })),
            }
          : {}),
        ...(types.length
          ? { types: types.map((t) => ({ key: t.key, name: t.name })) }
          : {}),
        // Someone pressed Run now, or the day is short: look again even when nothing new came in.
        freshLook: trigger === 'manual' || wider,
        // A PRD with a bet asks only what it truly needs: an open question holds up the decision.
        questionLimits: {
          min: metrics && mode === 'draft_candidates' ? 0 : s.questionsMin,
          max: s.questionsMax,
        },
        mode,
        goalSpec: packed.goalSpec,
        ...(mode === 'candidates'
          ? {
              maxCandidates: s.candidatesPerRun,
              bucketShares: {
                lane: s.bucketLane / 100,
                emerging: s.bucketEmerging / 100,
                wildcard: s.bucketWildcard / 100,
              },
              sourceWeights: s.sourceWeights,
              themeBuckets: s.themeBuckets,
            }
          : {}),
        ...(mode === 'draft_candidates'
          ? {
              candidates: await this.candidatesIn(chosen),
              // 12-24: the agent's own pick is dropped when it doesn't fit; a person's is kept
              // with a remark saying why.
              ownerChosen: chosen.some((c) => c.reactedBy !== null),
              ...(metrics
                ? {
                    directResult: true,
                    waitingPrds: ((await this.store.waitingPrds?.()) ?? [])
                      .filter((p) => !chosen.some((c) => c.id === p.id))
                      .map(({ title, summary }) => ({ title, summary })),
                    metrics: await this.metricsFor(metrics, now),
                    pastBets: await this.pastBets(),
                    ownerSaid: await this.ownerSaid(),
                  }
                : {}),
            }
          : {}),
        askLimits: {
          perIdea: Math.min(ASK_LIMITS.PER_IDEA, s.questionsMax),
          perRun: ASK_LIMITS.PER_RUN,
        },
        ...(await this.learned(mode)),
        useLessons: s.useLessons,
        // The plan decides what every PRD is about: the same stronger writer, and its critic.
        ...(await this.roleModels(!!metrics && mode !== 'drafts')),
      });
    } catch (e) {
      await this.store.finishRun(run.id, {
        status: 'failed',
        stopReason: 'start_failed',
        report: { error: (e as Error)?.message?.slice(0, 300) ?? 'failed' },
      });
      // Not taken because ally-ai was down says nothing about the idea. A refused request (4xx)
      // does, so that one keeps counting its tries.
      if (!(e as { refused?: boolean })?.refused)
        await this.store.releaseRun(run.id);
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] run ${run.id} did not start: ${(e as Error)?.message}`,
      );
      return this.store.run(run.id);
    }
    this.logger.info(
      `[PRODUCT_HUB_GENERATOR] started run=${run.id} trigger=${trigger} mode=${mode} cap=${budget.budgetUsd} max=${maxDrafts} notes=${packed.notes.length}`,
    );
    return run;
  }

  /**
   * Piece 9: drafts the 👍 candidates no run has taken, as many as the queue has room for, when
   * the Hub agent is on and no run is going (one that is waits for the next tick).
   */
  async draftLiked(
    s?: HubAgentSettings | null,
    now = new Date(),
  ): Promise<GenerationRunRow | null> {
    const live = s ?? (await this.live());
    if (!live) return null;
    const shelf = await this.betMetrics();
    const going = await this.store.running();
    // Sessions run side by side; a run that looks for problems, and every run without metrics, alone.
    if (
      going.length &&
      (!shelf || going.some((r) => r.trigger !== 'candidate'))
    )
      return null;
    const open = await this.store.openDraftCount();
    // 12-30: at most ten wait (more when asked). 12-31 (owner): one PRD a session, a few at a time.
    const room = shelf
      ? Math.min(
          SHELF.SESSIONS - going.length,
          SHELF.WRITES_PER_DAY -
            (await this.shelf!.writesSince(istDayStartOf(now))),
          (await this.shelf!.places(istDateOf(now))) -
            open -
            going.length -
            (await this.shelf!.peopleWaiting()),
        )
      : Math.min(
          live.maxDrafts,
          live.queueMax - open,
          live.maxPerDay - (await this.store.sentSince(istDayStartOf(now))),
        );
    if (room <= 0) return null;
    await this.store.putBackStranded(L.WRITE_UP_TRIES, NOT_WRITTEN);
    let liked = await this.store.likedToDraft(room);
    if ((live.autoDraft || shelf) && liked.length < room) {
      // Nothing is picked that this month can't pay for: it would wait marked, and every tick
      // would log a skipped run.
      const spent = await this.monthSpent(live, now);
      if ('skip' in runBudget(live, spent)) return null;
      await this.ranking?.refresh();
      if (await this.store.pickStrongest(room - liked.length))
        liked = await this.store.likedToDraft(room);
    }
    if (!liked.length) return null;
    let first: GenerationRunRow | null = null;
    for (const ideas of shelf ? liked.map((c) => [c]) : [liked]) {
      const run = await this.start(
        'candidate',
        null,
        ideas[0].reactedBy ?? null,
        live,
        now,
        ideas,
      );
      first ??= run;
      // No money, or no place beside the others: the rest wait for the next look.
      if (run?.status !== 'running') break;
    }
    return first;
  }

  /** Piece 9: a 👍 run may cite its candidates' signals, wherever they came from. */
  private async packLiked(
    packed: Awaited<ReturnType<HubGeneratorService['pack']>>,
    liked: GeneratedDraftRow[],
  ) {
    const refs = packed.refs;
    const notes = new Map((refs.notes ?? []).map((n) => [n.id, n]));
    const signals = new Set(refs.signals ?? []);
    const people = new Set(refs.people ?? []);
    for (const c of liked)
      for (const x of await this.store.signals(c.id)) {
        if (x.noteId && !notes.has(x.noteId))
          notes.set(x.noteId, {
            id: x.noteId,
            person: x.source === 'notes',
            authorUserId: x.authorUserId ?? x.noteAuthorUserId ?? null,
            ...(x.notePlan ? { plan: true } : {}),
          });
        if (x.source === 'roadmap_ideas') {
          const id = x.sourceRef.split(':').slice(1).join(':');
          if (id && !notes.has(id))
            notes.set(id, {
              id,
              person: true,
              authorUserId: x.authorUserId ?? null,
              idea: true,
            });
        }
        if (!x.noteId) signals.add(x.sourceRef);
        const author = x.authorUserId ?? x.noteAuthorUserId;
        if (author) people.add(author);
      }
    refs.notes = [...notes.values()];
    refs.answers = Object.fromEntries(
      (await this.answersOf(liked)).flatMap(({ draftId, answers }) =>
        answers.map((a) => [
          answerRef(draftId, a.questionId),
          a.ownNote ? null : a.userId,
        ]),
      ),
    );
    refs.signals = [...signals];
    refs.people = [...people];
    refs.candidates = Object.fromEntries(liked.map((c) => [c.id, c.themeKey]));
    refs.agentPicked = liked
      .filter((c) => c.reactedBy == null && !c.card?.opportunity)
      .map((c) => c.id);
  }

  /** 12-25: what people answered about each of these ideas while it waited. */
  private async answersOf(liked: GeneratedDraftRow[]) {
    const out = [];
    for (const c of liked) {
      const answered = (c.questions ?? []).filter((q) => q.kind && q.answer);
      if (!answered.length) continue;
      const authors = noteAuthorsOf(await this.store.signals(c.id));
      out.push({
        draftId: c.id,
        answers: answered.map((q) => ({
          questionId: q.id,
          kind: q.kind!,
          question: q.text,
          answer: q.answer!.text,
          userId: q.answer!.userId,
          name: q.answer!.name,
          at: q.answer!.at,
          ownNote: authors.has(q.answer!.userId),
        })),
      });
    }
    return out;
  }

  /**
   * 12-25: an idea that comes back after it was set aside keeps what people were asked and said about
   * it then, so nobody is asked again and the product owner sees the earlier answer.
   */
  private async withEarlierAnswers(
    liked: GeneratedDraftRow[],
  ): Promise<GeneratedDraftRow[]> {
    const out: GeneratedDraftRow[] = [];
    for (const c of liked) {
      const earlier = c.questions?.length
        ? []
        : ((await this.store.earlierQuestions?.(c.id, c.themeKey)) ?? []);
      if (earlier.length)
        await this.store.withQuestions(c.id, async () => ({
          questions: earlier,
          out: null,
        }));
      out.push(earlier.length ? { ...c, questions: earlier } : c);
    }
    return out;
  }

  /** 12-30: what the product owner told the agent about no one PRD; none when it can't be read. */
  async ownerSaid(): Promise<OwnerSaid[]> {
    return (
      (await this.prdQuestions?.said().catch((e) => {
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] earlier answers not read: ${(e as Error)?.message}`,
        );
        return [];
      })) ?? []
    );
  }

  /** 12-25: the lessons a run reads and must not learn again, and what good proposals look like. */
  /** 12-30: results of released PRDs, for the writer and the critic; none when they can't be read. */
  async pastBets(): Promise<PastBet[]> {
    const past = await this.bets?.past().catch((e) => {
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] past results not read: ${(e as Error)?.message}`,
      );
      return [];
    });
    return (past ?? []).map((b) => ({
      title: b.title,
      metricId: b.metricId,
      metric: b.metric,
      promised: b.promised,
      happened: b.happened,
      result: b.result,
      report: b.report,
    }));
  }

  private async learned(
    mode: RunMode,
  ): Promise<
    Pick<GenerationRunRequest, 'lessons' | 'removedLessons' | 'examples'>
  > {
    try {
      const [active, removedLessons, accepted] = await Promise.all([
        this.lessons?.active() ?? [],
        this.lessons?.removedTexts() ?? [],
        mode === 'candidates'
          ? []
          : (this.store.acceptedExamples?.(L.EXAMPLES_READ) ?? []),
      ]);
      const examples = pickExamples(accepted);
      const decided =
        (await this.store.lessonOutcomes?.(
          active.filter((l) => !l.pinned).map((l) => l.id),
          L.LESSON_OUTCOMES_READ,
        )) ?? [];
      return {
        lessons: lessonsToRead(active, decided),
        removedLessons,
        ...(examples.length ? { examples } : {}),
      };
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] lessons left out: ${(e as Error)?.message}`,
      );
      return {};
    }
  }

  /** What the run changed in the list first, then what it learned. */
  private async saveLessons(
    input: Record<string, unknown>,
    ctx: GateContext,
    readAt: Date,
  ): Promise<void> {
    const notSaved = (e: unknown) =>
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] run=${ctx.runId} lessons not saved: ${(e as Error)?.message}`,
      );
    await this.lessons
      ?.care(
        parseLessonCare(input.lessonChanges),
        lessonIdsOf(input.lessonsLookedAt),
        readAt,
      )
      .catch(notSaved);
    const found = parseLessons(input.lessons, ctx.candidates);
    if (found.length) await this.lessons?.learn(found).catch(notSaved);
  }

  /** Piece 9: the 👍 candidates as ally-ai drafts them: their card and the signals behind it. */
  private async candidatesIn(liked: GeneratedDraftRow[]) {
    const out = [];
    const answers = new Map(
      (await this.answersOf(liked)).map((x) => [x.draftId, x.answers]),
    );
    for (const c of liked)
      out.push({
        draftId: c.id,
        themeKey: c.themeKey,
        title: c.title,
        problem: c.card?.problem ?? c.summary,
        bucket: c.bucket ?? 'lane',
        laneId: c.laneId ?? null,
        picked: c.reactedBy != null || !!c.card?.opportunity,
        ...(c.card?.opportunity ? { opportunity: c.card.opportunity } : {}),
        // 12-29: written before, and wanted again.
        ...(c.againAt ? { again: true as const } : {}),
        ...(c.againAt && c.againComment
          ? { ownerComment: c.againComment }
          : {}),
        ...(answers.has(c.id) ? { answers: answers.get(c.id) } : {}),
        // 12-25: written before it asked: it goes on from there.
        // One written the way we no longer write them starts again from its evidence, unless the
        // product owner sent it back: their comment is about that text.
        ...((c.waiting ||
          (c.againAt &&
            (c.againComment ||
              (c.onePage?.rules ?? 0) >= ONE_PAGE_LIMITS.RULES))) &&
        Object.keys(c.prd ?? {}).length
          ? {
              draft: {
                summary: c.summary,
                prd: c.prd,
                claims: c.claims,
                ...(c.againAt && c.miniPrd ? { miniPrd: c.miniPrd } : {}),
                ...(c.againAt && c.onePage ? { onePage: c.onePage } : {}),
              },
            }
          : {}),
        signals: (await this.store.signals(c.id)).map((x) => ({
          ref: x.ref,
          source: x.source,
          sourceRef: x.sourceRef,
          noteId: x.noteId,
          seenAt: new Date(x.seenAt ?? c.createdAt).toISOString(),
          quote: asMeasured(x.quote),
          authorUserId: x.authorUserId ?? x.noteAuthorUserId ?? null,
          ...(x.notePlan ? { plan: true as const } : {}),
        })),
      });
    return out;
  }

  /** The metrics as a run reads them, with what each is made of. */
  private async metricsFor(
    metrics: readonly HubMetric[],
    now: Date,
  ): Promise<NonNullable<GenerationRunRequest['metrics']>> {
    return ((await this.metrics?.forWriting?.(now)) ?? metrics).map((m) => ({
      id: m.id,
      name: m.name,
      unit: m.unit,
      value: m.value,
      measuredAt: m.measuredOn,
      direction: m.direction,
      how: m.how,
      goalId: m.goalId,
      madeOf: m.madeOf ?? '',
    }));
  }

  /** The run's inputs, and the refs its gate checks against. `further`: times the usual lookback. */
  async pack(s: HubAgentSettings, further = 1, oldIdeas = false) {
    const now = Date.now();
    const read: BatchNote[] = [];
    let cursor: { at: Date; id?: string } | null = {
      at: new Date(now - L.NOTES_LOOKBACK_DAYS * further * day),
    };
    while (cursor && read.length < L.NOTES_MAX) {
      const page = await this.notes.batch(cursor);
      read.push(
        ...page.notes.filter((n) =>
          n.source === 'pm_agent' ? s.sources.pm_agent : s.sources.notes,
        ),
      );
      cursor = page.next;
    }
    const notes: GenerationRunRequest['notes'] = withOldIdeasInTurn(
      read,
      s.candidatesPerRun,
      oldIdeas,
    ).map((n) => ({
      id: n.id,
      source: n.source,
      authorUserId: n.authorUserId,
      authorName: n.authorName,
      body: n.body.slice(0, L.NOTE_BODY_MAX),
      createdAt: new Date(n.createdAt).toISOString(),
      // 12-23: a saved plan, which meets the evidence bar by itself.
      ...(n.plan ? { plan: true as const } : {}),
    }));
    const said = await this.bugQuestions
      ?.answers(notes.map((n) => n.id))
      .catch((e) => {
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] bug answers left out: ${(e as Error)?.message}`,
        );
        return null;
      });
    const taken = await this.bugQuestions
      ?.takenUp(notes.map((n) => n.id))
      .catch((e) => {
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] notes already taken up left out: ${(e as Error)?.message}`,
        );
        return null;
      });
    for (const n of notes) {
      const answer = said?.get(n.id);
      if (answer) n.bugAnswer = answer;
      if (taken?.has(n.id)) n.takenUp = true;
    }
    // Roadmap ideas nobody has started, read in place as their owner's notes (off by default).
    const ideaIds = new Set<string>();
    if (s.sources.roadmap_ideas)
      for (const i of await this.store.notStartedIdeas(L.NOTES_MAX)) {
        ideaIds.add(i.id);
        notes.push({
          id: i.id,
          source: 'roadmap_ideas',
          authorUserId: i.ownerUserId,
          authorName: i.ownerName,
          body: [i.title, i.words]
            .filter(Boolean)
            .join('\n')
            .slice(0, L.NOTE_BODY_MAX),
          createdAt: new Date(i.createdAt).toISOString(),
        });
      }
    const { signals, signalCounts } = await this.packSignals(s, now, further);
    const rejections = await this.decisions.rejectionFeedbackSince(
      new Date(now - L.FEEDBACK_LOOKBACK_DAYS * day),
      L.FEEDBACK_MAX,
    );
    // Beside each reason, the PRD that was on the page: a run still learns from the reasons alone.
    const rejectedPrds =
      (await this.store
        .rejectedPrds?.(rejections.map((f) => f.decisionId))
        .catch((e) => {
          this.logger.warn(
            `[PRODUCT_HUB_GENERATOR] rejected PRDs left out: ${(e as Error)?.message}`,
          );
          return null;
        })) ?? new Map<string, { title: string; prd: string | null }>();
    const feedback: GenerationRunRequest['feedback'] = rejections.map((f) => ({
      decisionId: f.decisionId,
      origin: f.origin,
      ideaId: f.ideaId,
      generatedDraftId: f.generatedDraftId,
      feedback: f.feedback,
      decidedAt: new Date(f.decidedAt).toISOString(),
      title: rejectedPrds.get(f.decisionId)?.title ?? null,
      prd: rejectedPrds.get(f.decisionId)?.prd ?? null,
    }));
    const opportunities = await this.store.opportunities(L.OPPORTUNITIES_MAX);
    const experts = await this.store.people(L.PEOPLE_MAX);
    // Note authors and Opportunity leaders/creators may be asked too: listed by name only.
    const extraIds = [
      ...notes.map((n) => n.authorUserId),
      ...signals.map((x) => x.authorUserId ?? null),
      ...opportunities.flatMap((o) => [o.leaderUserId, ...o.workerUserIds]),
    ].filter(
      (id): id is number => !!id && !experts.some((p) => p.userId === id),
    );
    const names = await this.store.names(extraIds);
    const people = [
      ...experts,
      ...[...new Set(extraIds)].map((userId) => ({
        userId,
        name: names.get(userId) ?? '',
        expertise: [] as string[],
      })),
    ].slice(0, L.PEOPLE_MAX * 2);
    const statements = this.strategy
      ? (await this.strategy.statements().catch(() => ({ statements: [] })))
          .statements
      : [];
    const goals = statements
      .slice(0, L.GOALS_MAX)
      .map((g) => ({ id: g.id, statement: g.statement }));
    const goalSpec = goalSpecOf(statements, s);
    // Piece 9: a 👎 on a candidate is feedback for the next runs, as a rejected draft's is.
    for (const d of await this.store.declinedSince(
      new Date(now - L.FEEDBACK_LOOKBACK_DAYS * day),
      L.FEEDBACK_MAX,
    ))
      feedback.push({
        decisionId: d.id,
        origin: 'agent',
        ideaId: null,
        generatedDraftId: d.id,
        feedback: declineFeedback(d),
        decidedAt: new Date(d.reactedAt).toISOString(),
        title: d.title,
      });
    // Signals per source of each rejected draft, for the "new source" rule.
    const rejected = opportunities.filter((o) => o.stage === 'rejected');
    const rejectedSources = new Map<string, string[]>();
    for (const r of rejected)
      rejectedSources.set(r.id, [
        ...new Set((await this.store.signals(r.id)).map((x) => x.source)),
      ]);
    const tests = await this.store
      .testFeedback?.(feedback.map((f) => f.decisionId))
      .catch((e) => {
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] test decisions told by their words only: ${(e as Error)?.message}`,
        );
        return null;
      });
    const real = feedback.filter(
      (f) =>
        !tests?.has(f.decisionId) &&
        !`${f.title ?? ''} ${f.feedback}`.toLowerCase().includes(TEST_MARK),
    );
    const refs: GenerationInputRefs = {
      notes: notes.map((n) => ({
        id: n.id,
        person: n.source === 'person' || ideaIds.has(n.id),
        authorUserId: n.authorUserId,
        ...(ideaIds.has(n.id) ? { idea: true } : {}),
        ...(n.plan ? { plan: true } : {}),
      })),
      decisionIds: real.map((f) => f.decisionId),
      opportunityCodes: opportunities
        .map((o) => o.code)
        .filter((c): c is string => !!c),
      people: people.map((p) => p.userId),
      // 12-25: released work is finished, and work put aside isn't being done.
      open: opportunities
        .filter(
          (o) => !['rejected', 'released', 'not_pursuing'].includes(o.stage),
        )
        .map((o) => ({ title: o.title })),
      rejected: rejected.map((r) => ({
        title: r.title,
        sources: rejectedSources.get(r.id) ?? [],
      })),
      signals: signals.map((x) => x.sourceRef),
      laneIds: goalSpec.lanes.map((l) => l.id),
    };
    return {
      goalSpec,
      notes,
      signals,
      signalCounts,
      // 12-25: a decision made while testing the Hub says nothing about proposals.
      feedback: real,
      opportunities,
      people,
      goals,
      statements,
      refs,
    };
  }

  /**
   * Piece 7: each switched-on source's connector, newest first and capped per source. A source
   * that fails is left out of this run and logged; the others still go.
   */
  private async packSignals(s: HubAgentSettings, now: number, further = 1) {
    const since = new Date(now - L.SIGNALS_LOOKBACK_DAYS * further * day);
    const signals: PackedSignal[] = [];
    const signalCounts: Record<string, number> = {};
    const seen = new Set<string>();
    for (const c of this.connectors) {
      if (!s.sources[c.source]) continue;
      let got: PackedSignal[] = [];
      try {
        got = await c.read(since, L.SIGNALS_PER_SOURCE);
      } catch (e) {
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] source ${c.source} left out of this run: ${(e as Error)?.message}`,
        );
        continue;
      }
      let n = 0;
      for (const raw of got.slice(0, L.SIGNALS_PER_SOURCE)) {
        const x = cleanSignal(raw, c.source);
        if (!x || seen.has(x.sourceRef)) continue;
        seen.add(x.sourceRef);
        signals.push(x);
        n++;
      }
      signalCounts[`signals_${c.source}`] = n;
    }
    return { signals, signalCounts };
  }

  // ── Gateway ────────────────────────────────────────────────────────────────

  async owns(runId: string): Promise<boolean> {
    return !!(await this.store.run(runId).catch(() => null));
  }

  async isRunning(runId: string): Promise<boolean> {
    const run = await this.store.run(runId).catch(() => null);
    if (!run || run.status !== 'running') return false;
    return !!(await this.live());
  }

  async record(runId: string, call: AgentGatewayCallRecord): Promise<void> {
    if (call.outcome !== 'ok')
      this.logger.info(
        `[PRODUCT_HUB_GENERATOR] run=${runId} ${call.tool} ${call.outcome}${call.reason ? `: ${call.reason}` : ''}`,
      );
  }

  tools(): AgentGatewayTool[] {
    const read = (
      name: string,
      source: HubAgentSource,
      run: (
        i: Record<string, unknown>,
        c: AgentGatewayCallContext,
      ) => Promise<SourceItem[]>,
    ): AgentGatewayTool => ({
      name,
      kind: 'read',
      run: async (i, c) => {
        const r = await this.runningRun(c);
        if (!hubAgentSettings(r.settings).sources[source])
          throw new AgentGatewayRefusal('source_off');
        const items = (await run(i, c)).slice(0, L.TOOL_ITEMS_MAX);
        // The model reads refs through the gateway's fence: remember both forms.
        await this.store.addSeenRefs(r.id, [
          ...new Set(
            items.flatMap((x) => [x.sourceRef, fenceScrub(x.sourceRef)]),
          ),
        ]);
        // What the tools of this run cost so far: ally-ai takes it off what it may still spend.
        const toolSpendUsd = (await this.store.run(r.id))?.toolSpendUsd ?? 0;
        return { ok: true, source, items, toolSpendUsd };
      },
    });
    return [
      read(GENERATOR_TOOLS.BUG_FINDINGS, 'bug_hunter', (i, c) =>
        this.bugFindings(i, c),
      ),
      read(GENERATOR_TOOLS.UX_SIGNALS, 'ux_signals', (i, c) =>
        this.uxSignals(i, c),
      ),
      read(GENERATOR_TOOLS.ISSUE_REPORTS, 'issue_reports', (i) =>
        this.store.issueReports(text(i.query, 200), L.TOOL_ITEMS_MAX),
      ),
      read(GENERATOR_TOOLS.PM_FINDINGS, 'pm_agent', (i) =>
        this.store.pmFindings(text(i.query, 200), L.TOOL_ITEMS_MAX),
      ),
      read(GENERATOR_TOOLS.WEB_SEARCH, 'web', (i, c) => this.webSearch(i, c)),
      read(GENERATOR_TOOLS.ANALYTICS, 'analytics', (i, c) =>
        this.analytics(i, c),
      ),
      read(GENERATOR_TOOLS.ASK_ANALYTICS, 'analytics', (i, c) =>
        this.askAnalytics(i, c),
      ),
      read(GENERATOR_TOOLS.CODEBASE, 'codebase', (i, c) => this.codebase(i, c)),
      read(GENERATOR_TOOLS.CONTEXT_LIBRARY, 'context_library', (i, c) =>
        this.contextLibrary(i, c),
      ),
      {
        name: GENERATOR_TOOLS.RENEW_TOKEN,
        kind: 'read',
        run: async (_i, c) => {
          const r = await this.runningRun(c);
          if (
            Date.now() - new Date(r.startedAt).getTime() >
            L.RENEW_LIFETIME_MS
          )
            throw new AgentGatewayRefusal('run_too_long');
          const s = hubAgentSettings(r.settings);
          const tools = [
            ...enabledSources(s).flatMap(toolsOfSource),
            GENERATOR_TOOLS.RENEW_TOKEN,
            GENERATOR_TOOLS.SUBMIT,
          ];
          return {
            ok: true,
            token: this.tokens.sign({
              agent: HUB_AGENT_GATEWAY,
              runId: r.id,
              tools,
            }),
          };
        },
      },
      {
        name: GENERATOR_TOOLS.SUBMIT,
        kind: 'write',
        run: (i, c) => this.submitDrafts(i, c),
      },
    ];
  }

  private async runningRun(
    c: AgentGatewayCallContext,
  ): Promise<GenerationRunRow> {
    const run = await this.store.run(c.runId);
    if (!run) throw new AgentGatewayRefusal('run_not_found');
    if (run.status !== 'running')
      throw new AgentGatewayRefusal('run_not_running');
    return run;
  }

  private async bugFindings(
    i: Record<string, unknown>,
    c: AgentGatewayCallContext,
  ): Promise<SourceItem[]> {
    if (!this.strategyTools) return [];
    const query = text(i.query, 200);
    const out = await this.strategyTools.call(
      'known_bugs',
      {},
      { userId: null, runId: c.runId, charge: () => false },
    );
    const findings = (out.ok ? out.result?.findings : []) ?? [];
    return (findings as Record<string, unknown>[])
      .filter((f) => matches(query, f.title, f.repo, f.file))
      .map((f) => ({
        sourceRef: `bug_finding:${String(f.id)}`,
        title: text(f.title, 200),
        text: `Open Bug Hunter finding (${text(f.status, 30)}) in ${text(f.repo, 60)}.`,
        seenAt: new Date().toISOString(),
      }));
  }

  private async uxSignals(
    i: Record<string, unknown>,
    c: AgentGatewayCallContext,
  ): Promise<SourceItem[]> {
    if (!this.strategyTools) return [];
    const query = text(i.query, 200);
    const out = await this.strategyTools.call(
      'ux_friction',
      query ? { query } : {},
      { userId: null, runId: c.runId, charge: () => false },
    );
    if (!out.ok) return [];
    const r = (out.result ?? {}) as Record<string, unknown>;
    const findings = ((r.findings ?? []) as Record<string, unknown>[]).map(
      (f) => ({
        sourceRef: `ux_signal:${String(f.id)}`,
        title: text(f.title, 200),
        text: `Friction on ${text(f.route, 120) || 'a screen'}${f.severity ? ` (${text(f.severity, 20)})` : ''}.`,
        seenAt: typeof f.detectedAt === 'string' ? f.detectedAt : null,
      }),
    );
    const suggestions = (
      (r.suggestions ?? []) as Record<string, unknown>[]
    ).map((sg) => ({
      sourceRef: `ux_signal:${String(sg.id)}`,
      title: text(sg.title, 200),
      text: text(sg.rationale, 800),
      seenAt: null,
    }));
    return [...findings, ...suggestions];
  }

  /**
   * The Hub's own fixed Analytics reads (`HubResearchSources`), as the interview uses them: totals
   * with test organisations left out, no model call and no query a model wrote.
   */
  private async analytics(
    i: Record<string, unknown>,
    c: AgentGatewayCallContext,
  ): Promise<SourceItem[]> {
    const figures = String(i.figures ?? '');
    if (!Object.keys(GENERATOR_FIGURES).includes(figures))
      throw new AgentGatewayRefusal('figures_required', {
        allowed: Object.keys(GENERATOR_FIGURES),
      });
    if (!this.research) throw new AgentGatewayRefusal('analytics_unavailable');
    const tool = GENERATOR_FIGURES[figures as keyof typeof GENERATOR_FIGURES];
    let out: Record<string, unknown>;
    try {
      out = await this.research.run(tool, i, c.runId);
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] run=${c.runId} ${tool} failed: ${e instanceof Error ? e.message : String(e)}`,
      );
      throw new AgentGatewayRefusal('analytics_failed');
    }
    if (!out.ok) throw new AgentGatewayRefusal('analytics_failed');
    const now = new Date().toISOString();
    return ((out.items ?? []) as Record<string, unknown>[]).map((x) => ({
      sourceRef: String(x.sourceRef),
      title: text(x.title, 200),
      text: text(x.text, 800),
      seenAt: now,
    }));
  }

  private analyticsDesk(): AnalyticsDesk {
    this.desk ??= new AnalyticsDesk(
      this.analyticsAgent!,
      {
        atOnce: L.ANALYTICS_AT_ONCE,
        waitMs: L.ANALYTICS_WAIT_MS,
        quickTimeoutMs: L.ANALYTICS_QUESTION_TIMEOUT_MS,
      },
      (m) => this.logger.warn(`[PRODUCT_HUB_GENERATOR] ${m}`),
    );
    return this.desk;
  }

  /**
   * One question to the Analytics Agent, answered with totals only: every query and its rows are
   * checked in code, so nothing about one person reaches the model. The answer is cited with its
   * question, so a reader sees what was asked. One still being worked out is refused with
   * `ANALYTICS_NOT_YET`, and the same question asked again picks it up (`analytics-desk.ts`).
   */
  private async askAnalytics(
    i: Record<string, unknown>,
    c: AgentGatewayCallContext,
  ): Promise<SourceItem[]> {
    const question = text(
      fenceScrub(text(i.question, L.ANALYTICS_QUESTION_MAX)),
      L.ANALYTICS_QUESTION_MAX,
    );
    if (!question) throw new AgentGatewayRefusal('question_required');
    if (!this.analyticsAgent)
      throw new AgentGatewayRefusal('analytics_unavailable');
    const desk = this.analyticsDesk();
    // Asking for an answer that is being worked out is no new question.
    if (!desk.knows(c.runId, question)) {
      if (desk.asked(c.runId) >= L.ANALYTICS_QUESTIONS_PER_RUN)
        throw new AgentGatewayRefusal('analytics_question_limit');
      const run = await this.store.run(c.runId);
      if (run && run.capUsd - run.toolSpendUsd < L.MIN_RUN_USD)
        throw new AgentGatewayRefusal('budget_spent');
    }
    const got = await desk.ask(c.runId, question);
    if (!got) throw new AgentGatewayRefusal(ANALYTICS_NOT_YET);
    const { answer, charge } = got;
    if (charge)
      await this.store.addToolSpend(
        c.runId,
        answer.costUsd ?? L.ANALYTICS_QUESTION_USD,
      );
    if (!answer.ok)
      throw new AgentGatewayRefusal(
        answer.code,
        answer.reason ? { reason: text(answer.reason, 400) } : {},
      );
    const now = new Date().toISOString();
    return [
      {
        sourceRef: `${SOURCE_REF_PREFIX.analytics}:ask:${createHash('sha256')
          .update(`${c.runId}:${question}`)
          .digest('hex')
          .slice(0, 16)}`,
        title: question,
        text: text(
          `${question} Answer on ${now.slice(0, 10)}: ${answer.text}`,
          2000,
        ),
        seenAt: now,
      },
    ];
  }

  /**
   * What Ally already has, through the interview's read-only code tools. The words go to GitHub's
   * search, so they are fenced first. A search that failed is a refusal, never an empty answer:
   * "could not look" must not read as "it isn't there".
   */
  private async codebase(
    i: Record<string, unknown>,
    c: AgentGatewayCallContext,
  ): Promise<SourceItem[]> {
    const place = String(i.where ?? '') as CodebasePlace;
    if (!CODEBASE_PLACES.includes(place))
      throw new AgentGatewayRefusal('where_required', {
        allowed: [...CODEBASE_PLACES],
      });
    const query = text(fenceScrub(text(i.query, 200)), 200);
    if (!query) throw new AgentGatewayRefusal('query_required');
    const research = this.research;
    if (place === 'manual' ? !research : !this.code)
      throw new AgentGatewayRefusal('codebase_unavailable');
    if (place !== 'product' && place !== 'manual') {
      const used = this.codeSearches.get(c.runId) ?? 0;
      if (used >= L.CODEBASE_SEARCHES_PER_RUN)
        throw new AgentGatewayRefusal('codebase_search_limit');
      this.codeSearches.set(c.runId, used + 1);
    }
    let out: Awaited<ReturnType<typeof lookUpCodebase>>;
    try {
      out =
        place === 'manual'
          ? await lookUpManual(
              (tool, input) => research!.run(tool, input, c.runId),
              query,
            )
          : await lookUpCodebase(this.code!, place, query);
    } catch (e) {
      out = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    if (!out.ok) {
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] run=${c.runId} codebase ${place} failed: ${out.error}`,
      );
      throw new AgentGatewayRefusal('codebase_failed');
    }
    return out.items;
  }

  /**
   * Ally's own guidance, through the interview's search: the platform's collections only, never an
   * organisation's. A search that failed is a refusal, never an empty answer.
   */
  private async contextLibrary(
    i: Record<string, unknown>,
    c: AgentGatewayCallContext,
  ): Promise<SourceItem[]> {
    const queries = contextQueries(i)
      .map((q) => text(fenceScrub(q), 200))
      .filter(Boolean);
    if (!queries.length) throw new AgentGatewayRefusal('queries_required');
    if (!this.research)
      throw new AgentGatewayRefusal('context_library_unavailable');
    const used = this.librarySearches.get(c.runId) ?? 0;
    if (used >= L.CONTEXT_SEARCHES_PER_RUN)
      throw new AgentGatewayRefusal('context_library_search_limit');
    this.librarySearches.set(c.runId, used + 1);
    const out = await this.research
      .run('context_library_search', { queries }, c.runId)
      .catch(
        (e): Record<string, unknown> => ({
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    if (!out.ok) {
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] run=${c.runId} context library failed: ${String(out.error)}`,
      );
      throw new AgentGatewayRefusal('context_library_failed');
    }
    const now = new Date().toISOString();
    return ((out.items ?? []) as Record<string, unknown>[]).map((x) => ({
      sourceRef: String(x.sourceRef),
      title: text(x.title, 200),
      text: text(x.text, 1200),
      seenAt: now,
    }));
  }

  private async webSearch(
    i: Record<string, unknown>,
    c: AgentGatewayCallContext,
  ): Promise<SourceItem[]> {
    const query = text(i.query, 300);
    if (!query) throw new AgentGatewayRefusal('query_required');
    if (!this.web) throw new AgentGatewayRefusal('web_unavailable');
    const used = this.webSearches.get(c.runId) ?? 0;
    if (used >= L.WEB_SEARCHES_PER_RUN)
      throw new AgentGatewayRefusal('web_search_limit');
    const run = await this.store.run(c.runId);
    if (run && run.capUsd - run.toolSpendUsd < L.MIN_RUN_USD)
      throw new AgentGatewayRefusal('budget_spent');
    this.webSearches.set(c.runId, used + 1);
    const out = await this.web.search(query, c.runId);
    if (!out.ok)
      throw new AgentGatewayRefusal('web_search_failed', { error: out.error });
    await this.store.addToolSpend(c.runId, out.costUsd);
    return out.items;
  }

  // ── submit_drafts ──────────────────────────────────────────────────────────

  async submitDrafts(
    input: Record<string, unknown>,
    c: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const run = await this.runningRun(c);
    if (input.runId !== undefined && input.runId !== run.id)
      return { ok: false, error: 'runId is not this run.' };
    if (!Array.isArray(input.drafts))
      return { ok: false, error: 'drafts must be a list.' };
    const spendUsd = Number(input.spendUsd);
    const s = hubAgentSettings(run.settings);
    const refs = run.inputRefs ?? {};
    const ctx: GateContext = {
      runId: run.id,
      settings: s,
      maxDrafts: run.maxDrafts,
      notes: new Map(
        (refs.notes ?? []).map((n) => [
          n.id,
          {
            person: n.person,
            authorUserId: n.authorUserId,
            idea: n.idea,
            plan: n.plan,
          },
        ]),
      ),
      decisionIds: new Set(refs.decisionIds ?? []),
      opportunityCodes: new Set(refs.opportunityCodes ?? []),
      people: new Set(refs.people ?? []),
      seenRefs: new Set(run.seenRefs ?? []),
      packedRefs: new Set(refs.signals ?? []),
      answers: new Map(Object.entries(refs.answers ?? {})),
      case: refs.case ?? null,
      typeIds: new Map(Object.entries(refs.typeIds ?? {})),
      open: refs.open ?? [],
      rejected: (refs.rejected ?? []).map((r) => ({
        title: r.title,
        sources: new Set(r.sources),
      })),
      laneIds: new Set(refs.laneIds ?? []),
      ...(refs.metrics?.length
        ? { metrics: refs.metrics, directResult: !!refs.directResult }
        : {}),
      ...(refs.mode === 'draft_candidates'
        ? {
            candidates: new Map(
              Object.entries(refs.candidates ?? {}).map(([id, themeKey]) => [
                id,
                { themeKey, byAgent: !!refs.agentPicked?.includes(id) },
              ]),
            ),
          }
        : {}),
    };
    if (refs.mode === 'candidates')
      return this.submitCandidates(input, run, ctx, spendUsd);
    const gate = gateDrafts(input.drafts, ctx);
    const owners = await this.ownersWithHub();
    const withQuestions: { draft: GateDraft; questions: DraftQuestion[] }[] =
      [];
    for (const d of gate.accepted)
      withQuestions.push({
        draft: d,
        questions: await this.questionsOf(d, owners),
      });

    const aside = await this.setAside(input, ctx);

    const agentReport = (input.report ?? {}) as Record<string, unknown>;
    const agentDropped = Array.isArray(agentReport.dropped)
      ? (agentReport.dropped as Record<string, unknown>[])
          .slice(0, L.DROPPED_MAX)
          .map((x) => ({
            themeKey: text(x?.themeKey, L.THEME_KEY_MAX),
            reason: text(x?.reason, L.REPORT_TEXT_MAX),
            by: 'agent',
          }))
      : [];
    const authors = new Map(
      (refs.notes ?? []).map((n) => [n.id, n.authorUserId]),
    );
    const chosen = refs.mode === 'draft_candidates' ? ctx.candidates : null;
    const written = await this.store.transaction(async (m) => {
      const out = chosen
        ? await this.writeLikedDrafts(
            m,
            chosen,
            withQuestions,
            gate.dropped,
            agentDropped,
            aside,
          )
        : await this.store.insertDrafts(
            m,
            run.id,
            withQuestions,
            gate.dropped,
            authors,
          );
      const report = {
        inputs: run.inputCounts,
        agentInputs: bounded(agentReport.inputs, 4000),
        themes: bounded(agentReport.themes, 20_000),
        belowBar: bounded(agentReport.belowBar, 10_000),
        watching: bounded(
          Array.isArray(input.watching)
            ? input.watching.slice(0, L.WATCHING_MAX)
            : [],
          10_000,
        ),
        written: out.map((w) => ({
          ...w,
          title:
            gate.accepted.find((d) => d.themeKey === w.themeKey)?.title ?? null,
        })),
        ...(aside.held.length || aside.stopped.length
          ? {
              held: aside.held.map((h) => ({
                themeKey: chosen?.get(h.idea.draftId)?.themeKey,
                draftId: h.idea.draftId,
                title: h.idea.title,
                kind: h.idea.waiting.kind,
              })),
              stopped: aside.stopped.map((x) => ({
                themeKey: chosen?.get(x.draftId)?.themeKey,
                draftId: x.draftId,
                title: x.title,
                kind: x.kind,
                code: x.opportunityCode,
              })),
            }
          : {}),
        // 12-31: what the PRD's session did, step by step, to judge the harness by.
        ...(agentReport.sessions
          ? { sessions: bounded(agentReport.sessions, 60_000) }
          : {}),
        dropped: [
          ...agentDropped,
          ...gate.dropped.map((d) => ({ ...d, by: 'gate' })),
        ],
      };
      const done = await this.store.finishRun(
        run.id,
        {
          status: 'finished',
          stopReason: out.length ? 'drafts_written' : 'no_drafts',
          spendUsd:
            Number.isFinite(spendUsd) && spendUsd >= 0 ? spendUsd : null,
          report,
        },
        m,
      );
      if (!done) throw new AgentGatewayRefusal('run_not_running');
      await this.store.insertNoteTopics(
        m,
        run.id,
        noteTopicsOf(
          input.noteTopics,
          ctx.notes,
          new Set(out.map((w) => w.themeKey)),
        ),
      );
      return out;
    });
    await this.askAboutBugs(input.noteTopics, ctx, written);
    await this.saveLessons(input, ctx, new Date(run.startedAt));
    this.webSearches.delete(run.id);
    this.codeSearches.delete(run.id);
    this.librarySearches.delete(run.id);
    this.desk?.forget(run.id);
    this.logger.info(
      `[PRODUCT_HUB_GENERATOR] run=${run.id} submitted written=${written.length} dropped=${gate.dropped.length} held=${aside.held.length} stopped=${aside.stopped.length}`,
    );
    // A draft with no question to ask goes to the product owners at once; 12-24 (one decision):
    // so does one with open questions. The page shows them, and people can still answer.
    for (const w of written) {
      const d = withQuestions.find((x) => x.draft.themeKey === w.themeKey);
      if (d && (s.autoDraft || ctx.metrics || !d.questions.length))
        await this.store.sendToOwners(w.draftId);
    }
    // 12-29: a place still free (this one failed its checks, or there were two) is filled next.
    if (ctx.metrics) this.placeFree();
    return {
      ok: true,
      accepted: written,
      dropped: gate.dropped.map((d) => ({
        themeKey: d.themeKey,
        reason: d.reason,
      })),
    };
  }

  /** After the run is saved: a question that couldn't be asked never fails the run's result. */
  private async askAboutBugs(
    raw: unknown,
    ctx: GateContext,
    written: { themeKey: string }[],
  ): Promise<void> {
    const keys = new Set(written.map((w) => w.themeKey));
    await this.bugQuestions
      ?.afterRun(
        bugGroupsOf(raw, ctx.notes, keys),
        noteTopicsOf(raw, ctx.notes, keys)
          .filter((t) => t.outcome === 'proposed')
          .flatMap((t) => t.noteIds),
      )
      .catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] run=${ctx.runId} bug questions not asked: ${(e as Error)?.message}`,
        ),
      );
  }

  /**
   * Piece 9: a weekly run's candidates, through their own gate. Nothing reaches anyone until the
   * product owners see the cards in Decisions (rule 9: they hold the Hub).
   */
  private async submitCandidates(
    input: Record<string, unknown>,
    run: GenerationRunRow,
    ctx: GateContext,
    spendUsd: number,
  ): Promise<Record<string, unknown>> {
    const gate = gateCandidates(
      input.candidates,
      ctx,
      ctx.settings.candidatesPerRun,
    );
    const authors = new Map(
      (run.inputRefs?.notes ?? []).map((n) => [n.id, n.authorUserId]),
    );
    const agentReport = (input.report ?? {}) as Record<string, unknown>;
    const plan = planOf(agentReport.plan);
    // 12-28: every card waits its turn; only a fresher one on the same theme replaces it.
    const waiting = (
      await this.store.openCandidates(L.CANDIDATES_LIST_MAX)
    ).map((d) => ({
      id: d.id,
      themeKey: d.themeKey,
      score: Number((d.card as { score?: unknown } | null)?.score) || 0,
      led: !!(d.card as { opportunity?: unknown } | null)?.opportunity,
    }));
    const fit = fitWaitingCards(waiting, gate.accepted, L.CANDIDATES_LIST_MAX);
    // 01-01: a new plan weighed every goal again, so what the last one chose and nobody started
    // on goes; an empty plan decides nothing.
    if (plan && fit.write.length)
      fit.retire.push(
        ...waiting.filter(
          (w) => w.led && !fit.retire.some((r) => r.id === w.id),
        ),
      );
    const written = await this.store.transaction(async (m) => {
      await this.store.lapseCandidates(
        m,
        fit.retire.map((w) => w.id),
      );
      const out = await this.store.insertCandidates(
        m,
        run.id,
        fit.write,
        authors,
      );
      await this.store.keepNotes(
        m,
        out.map((w) => w.draftId),
        fit.replaced.map((w) => w.id),
      );
      const byBucket: Record<string, number> = {};
      for (const c of fit.write)
        byBucket[c.bucket] = (byBucket[c.bucket] ?? 0) + 1;
      const done = await this.store.finishRun(
        run.id,
        {
          status: 'finished',
          stopReason: out.length ? 'candidates_written' : 'no_candidates',
          spendUsd:
            Number.isFinite(spendUsd) && spendUsd >= 0 ? spendUsd : null,
          report: {
            inputs: run.inputCounts,
            agentInputs: bounded(agentReport.inputs, 4000),
            themes: bounded(agentReport.themes, 20_000),
            belowBar: bounded(agentReport.belowBar, 10_000),
            ...(plan ? { plan } : {}),
            candidates: out.map((w) => ({
              ...w,
              title:
                fit.write.find((c) => c.themeKey === w.themeKey)?.title ?? null,
            })),
            buckets: byBucket,
            waiting: {
              before: waiting.length,
              replaced: fit.replaced.length,
              retired: fit.retire.length - fit.replaced.length,
              notWritten: gate.accepted.length - fit.write.length,
            },
            written: [],
            dropped: [
              ...(Array.isArray(agentReport.dropped)
                ? (agentReport.dropped as Record<string, unknown>[])
                    .slice(0, L.DROPPED_MAX)
                    .map((x) => ({
                      themeKey: text(x?.themeKey, L.THEME_KEY_MAX),
                      reason: text(x?.reason, L.REPORT_TEXT_MAX),
                      by: 'agent',
                    }))
                : []),
              ...gate.dropped.map((d) => ({ ...d, by: 'gate' })),
            ],
          },
        },
        m,
      );
      if (!done) throw new AgentGatewayRefusal('run_not_running');
      await this.store.insertNoteTopics(
        m,
        run.id,
        noteTopicsOf(
          input.noteTopics,
          ctx.notes,
          new Set(out.map((w) => w.themeKey)),
        ),
      );
      return out;
    });
    await this.askAboutBugs(input.noteTopics, ctx, written);
    await this.saveLessons(input, ctx, new Date(run.startedAt));
    this.webSearches.delete(run.id);
    this.codeSearches.delete(run.id);
    this.librarySearches.delete(run.id);
    this.desk?.forget(run.id);
    this.logger.info(
      `[PRODUCT_HUB_GENERATOR] run=${run.id} submitted candidates=${written.length} dropped=${gate.dropped.length}`,
    );
    // 12-30: on the shelf, what it found is written up next, not at the next tick.
    if (written.length) this.placeFree();
    return {
      ok: true,
      accepted: written,
      dropped: gate.dropped.map((d) => ({
        themeKey: d.themeKey,
        reason: d.reason,
      })),
    };
  }

  /**
   * Piece 9: each 👍 candidate's draft goes into the candidate's own row (so its card, reaction
   * and draft stay one record); a candidate that got no draft says why.
   */
  private async writeLikedDrafts(
    m: EntityManager,
    chosen: Map<string, { themeKey: string }>,
    drafts: { draft: GateDraft; questions: DraftQuestion[] }[],
    gateDropped: { themeKey: string; reason: string }[],
    agentDropped: { themeKey: string; reason: string }[],
    aside: Awaited<ReturnType<HubGeneratorService['setAside']>>,
  ) {
    const out: { themeKey: string; draftId: string }[] = [];
    for (const { draft, questions } of drafts)
      if (
        draft.candidateDraftId &&
        (await this.store.writeCandidateDraft(
          m,
          draft.candidateDraftId,
          draft,
          // 12-25: what was asked while it waited stays on the page, answered. A question nobody
          // answered was about the text this replaces.
          [
            ...(
              (await this.store.draft(draft.candidateDraftId))?.questions ?? []
            ).filter((q) => q.status !== 'asked'),
            ...questions,
          ],
        ))
      )
        out.push({ themeKey: draft.themeKey, draftId: draft.candidateDraftId });
    for (const h of aside.held)
      await this.store.holdCandidate?.(
        m,
        h.idea,
        h.questions,
        aside.criteriaSetId,
      );
    for (const x of aside.stopped)
      await this.store.stopCandidate?.(m, x.draftId, stopReason(x));
    for (const id of aside.later) await this.store.putBack?.(m, id);
    const settled = new Set([
      ...out.map((w) => w.draftId),
      ...aside.held.map((h) => h.idea.draftId),
      ...aside.stopped.map((x) => x.draftId),
      ...aside.later,
    ]);
    for (const [id, c] of chosen) {
      if (settled.has(id)) continue;
      const why =
        aside.refused.get(id) ??
        gateDropped.find((d) => d.themeKey === c.themeKey)?.reason ??
        agentDropped.find((d) => d.themeKey === c.themeKey)?.reason ??
        NOT_WRITTEN;
      // Nothing judged it (a failed call, or the money ran out): it goes back in line.
      if (neverJudged(why)) continue;
      // 12-25: it waits its turn to ask a person.
      if (asksLater(why)) {
        await this.store.putBack?.(m, id);
        continue;
      }
      await this.store.failCandidateDraft(m, id, why);
    }
    return out;
  }

  /**
   * 12-25: the picked ideas a run neither wrote up nor dropped: held to ask a person, stopped by a
   * person's answer, or back in line. Read before the run is saved; nothing is written here.
   */
  private async setAside(input: Record<string, unknown>, ctx: GateContext) {
    const held: { idea: HeldIdea; questions: DraftQuestion[] }[] = [];
    const stopped: (ReturnType<typeof parseStopped>[number] & {
      title: string | null;
    })[] = [];
    /** Back in line for a later run. */
    const later: string[] = [];
    /** Asked enough already, and still short of the same thing. */
    const refused = new Map<string, string>();
    const criteriaSetId = ctx.case?.criteriaSetId ?? null;
    const out = { held, stopped, later, refused, criteriaSetId };
    if (!ctx.candidates) return out;
    const given = (await this.givenToday()) ?? new Map<number, number>();
    for (const idea of parseHeld(input.held, ctx)) {
      if (held.length >= ASK_LIMITS.PER_RUN) {
        later.push(idea.draftId);
        continue;
      }
      const row = await this.store.draft(idea.draftId);
      const before = row?.questions ?? [];
      // Nobody said more last time, so asking the same again won't help.
      const asked = before.filter((q) => q.kind);
      const fresh = idea.questions
        .filter((q) => !asked.some((a) => a.text === q.text))
        .slice(0, Math.max(0, ASK_LIMITS.PER_IDEA - asked.length));
      const unanswered = asked.some(
        (q) => q.kind === idea.waiting.kind && !q.answer,
      );
      if (!fresh.length || unanswered) {
        refused.set(idea.draftId, stillMissing(idea.waiting.kind));
        continue;
      }
      const questions = [...before];
      for (const q of fresh)
        questions.push(
          await this.handOn(
            {
              ...newQuestion(q),
              kind: idea.waiting.kind,
              holders: [],
            },
            { id: idea.draftId, criteriaSetId },
            given,
            new Date(),
          ).then((x) => x.question),
        );
      held.push({ idea, questions });
    }
    const roadmap = await this.store.opportunities(L.OPPORTUNITIES_MAX);
    for (const x of parseStopped(input.stopped, ctx)) {
      const item = roadmap.find(
        (o) => !!o.code && o.code === x.opportunityCode?.toUpperCase(),
      );
      // Not there, or finished since: what people wrote is new evidence, so it goes on.
      if (
        x.kind === 'same_as' &&
        (!item || ['released', 'not_pursuing'].includes(item.stage))
      )
        later.push(x.draftId);
      else
        stopped.push({
          ...x,
          opportunityCode: item?.code ?? null,
          title: (await this.store.draft(x.draftId))?.title ?? null,
        });
    }
    return out;
  }

  /** How many of these questions each person was given today. */
  private async givenToday(now = new Date()) {
    return this.store.givenSince?.(istDayStartOf(now));
  }

  /**
   * 12-25: gives a question about a waiting idea to the next person: who wrote the note, then
   * whoever Settings lists for it, then the product owners. One with enough for today is passed
   * over; when only they are left, it waits with no holder until tomorrow. `to` null: nobody is left.
   */
  private async handOn(
    q: DraftQuestion,
    about: { id: string; criteriaSetId?: string | null },
    given: Map<number, number>,
    now: Date,
  ): Promise<{ question: DraftQuestion; to: number | null }> {
    const had = hadQuestion(q);
    const { order, can } = await this.whoToAsk(q, about.criteriaSetId);
    const writer = q.recipients.find((r) => can.has(r.userId))?.userId;
    // Asked who else has seen it: never the people who wrote it.
    if (q.kind === 'evidence' && !q.recipients.length)
      for (const id of noteAuthorsOf(await this.store.signals(about.id)))
        had.add(id);
    const named = new Set(q.recipients.map((r) => r.userId));
    const line = [
      ...new Set([
        ...(writer ? [writer] : []),
        // One writer is enough: the others aren't asked the same.
        ...order.filter((id) => can.has(id) && !named.has(id)),
        ...(await this.ownersWithHub()),
      ]),
    ].filter((id) => !had.has(id));
    const to =
      line.find((id) => (given.get(id) ?? 0) < ASK_LIMITS.PER_PERSON_PER_DAY) ??
      null;
    if (to == null) return { question: q, to: line[0] ?? null };
    given.set(to, (given.get(to) ?? 0) + 1);
    const at = now.toISOString();
    return {
      to,
      question: {
        ...q,
        holders: [...q.holders, to],
        given: [...(q.given ?? []), { userId: to, at }],
        ...(had.size && q.given?.length ? { movedAt: at } : {}),
      },
    };
  }

  /**
   * A draft's questions, each held by the named people who hold the Hub (CONTEXT rule 9: while
   * the Hub is owner-only that is the owner); with none of them, the product owners.
   */
  private async questionsOf(
    d: GateDraft,
    owners: number[],
  ): Promise<DraftQuestion[]> {
    const out: DraftQuestion[] = [];
    for (const q of d.questions) {
      // 12-25: one person at a time, in order; `askNext` goes on to the next.
      const first = await this.nextFor(q, new Set());
      out.push({
        ...newQuestion(q),
        holders: first == null ? [...owners] : [first],
      });
    }
    return out;
  }

  /**
   * Who a draft's question goes to next: whoever its check names, the people the draft names, then
   * whoever Settings lists for what it is about, then for the opportunity case. Only people who can open the Hub, each once.
   */
  private async nextFor(
    q: { recipients: { userId: number }[]; criterionKey?: string | null },
    asked: ReadonlySet<number>,
    criteriaSetId?: string | null,
  ): Promise<number | null> {
    const { order, can } = await this.whoToAsk(q, criteriaSetId);
    return nextToAsk(order, asked, can);
  }

  private async whoToAsk(
    q: { recipients: { userId: number }[]; criterionKey?: string | null },
    criteriaSetId?: string | null,
  ): Promise<{ order: number[]; can: Set<number> }> {
    const check = q.criterionKey
      ? await this.store.checkAsk?.(q.criterionKey, criteriaSetId)
      : null;
    const jobs = await this.store.jobs();
    const order = [
      ...(check?.named ?? []),
      ...q.recipients.map((r) => r.userId),
      ...(check ? jobs.answerers(check.pieceKey) : []),
      ...jobs.answerers(CASE_PIECE_KEY),
    ];
    const can = new Set<number>();
    for (const id of new Set(order)) if (await this.hasHub(id)) can.add(id);
    return { order, can };
  }

  /** 12-25: a question nobody answered in Settings' working days also goes to the next person. */
  async askNext(now: Date): Promise<number> {
    const workingDays = await this.store.reminderWorkingDays();
    const late = (q: DraftQuestion) =>
      q.status === 'asked' &&
      waitedLongEnough({
        since: new Date(q.movedAt ?? q.askedAt),
        now,
        workingDays,
      });
    let n = 0;
    let given: Map<number, number> | undefined;
    for (const d of await this.store.draftsWithOpenQuestions()) {
      // A question on a waiting idea may have found everyone busy that day: nobody holds it yet.
      const due = (q: DraftQuestion) =>
        late(q) || (!!q.kind && q.status === 'asked' && !q.holders.length);
      if (!d.questions.some(due)) continue;
      given ??= (await this.givenToday(now)) ?? new Map();
      await this.store.withQuestions(d.id, async (row) => {
        const questions: DraftQuestion[] = [];
        for (const q of row.questions) {
          if (!due(q)) {
            questions.push(q);
            continue;
          }
          if (row.state === 'waiting') {
            const { question, to } = await this.handOn(
              q,
              { id: row.id, criteriaSetId: row.caseCriteriaSetId },
              given!,
              now,
            );
            if (question !== q) n += 1;
            questions.push(to == null ? expired(q) : question);
            continue;
          }
          const next = await this.nextFor(
            q,
            hadQuestion(q),
            row.caseCriteriaSetId,
          );
          if (next != null) n += 1;
          questions.push(
            next == null
              ? q
              : {
                  ...q,
                  holders: [...q.holders, next],
                  movedAt: now.toISOString(),
                },
          );
        }
        return {
          questions,
          move: row.state === 'waiting' ? afterAsking(questions) : null,
          out: null,
        };
      });
    }
    return n;
  }

  // ── Candidates (piece 9) ──────────────────────────────────────────────────

  /** The candidate cards waiting on me as a product owner (Decisions), best first per run. */
  async candidatesFor(userId: number) {
    if (!(await this.hasHub(userId))) return [];
    if (!(await this.ownersWithHub()).includes(userId)) return [];
    if ((await this.settings()).autoDraft || (await this.betMetrics()))
      return [];
    const out = [];
    for (const c of await this.store.openCandidates(
      L.CANDIDATES_LIST_MAX,
      true,
    )) {
      const signals = await this.store.signals(c.id);
      out.push({
        id: c.id,
        title: c.title,
        problem: c.card?.problem ?? c.summary,
        why: c.card?.why ?? '',
        size: c.card?.size ?? '',
        evidence: c.card?.evidence ?? '',
        labels: c.card?.labels ?? [],
        since: c.createdAt,
        signals: signals.slice(0, 12).map((x) => ({
          source: x.source,
          quote: x.quote ?? x.noteBody?.slice(0, 300) ?? null,
          authorName: x.noteAuthorName ?? null,
          seenAt: x.seenAt,
        })),
      });
    }
    return out;
  }

  /** How many candidate cards wait on me (the Needs you badge). */
  async candidateCount(userId: number): Promise<number> {
    if (!(await this.hasHub(userId))) return 0;
    if (!(await this.ownersWithHub()).includes(userId)) return 0;
    if ((await this.settings()).autoDraft || (await this.betMetrics()))
      return 0;
    return (await this.store.openCandidates(L.CANDIDATES_LIST_MAX, true))
      .length;
  }

  /** The 👎 reasons a card offers. */
  declineReasons() {
    return CANDIDATE_DECLINE_REASONS.map((r) => ({ ...r }));
  }

  /**
   * A product owner's 👍 / 👎 / later on a candidate. 👍 drafts it now (or at the next tick,
   * when a run is going); 👎 needs a reason or a few words and teaches the next runs; later lets
   * a later run propose it again.
   */
  async react(
    userId: number,
    id: string,
    body: { reaction?: unknown; reason?: unknown; note?: unknown },
  ) {
    await this.assertHub(userId);
    if (!(await this.ownersWithHub()).includes(userId))
      throw new ForbiddenException(
        'Only the product owners react to the Hub agent’s candidates.',
      );
    const reaction = body.reaction as CandidateReaction;
    if (!(CANDIDATE_REACTIONS as readonly string[]).includes(reaction))
      throw new BadRequestException('Pick 👍, 👎 or Later.');
    const reason =
      typeof body.reason === 'string' &&
      CANDIDATE_DECLINE_REASONS.some((r) => r.key === body.reason)
        ? body.reason
        : null;
    const note =
      typeof body.note === 'string' && body.note.trim()
        ? body.note.trim().slice(0, L.REACTION_NOTE_MAX)
        : null;
    if (reaction === 'down' && !reason && !note)
      throw new BadRequestException(
        'Say why: pick a reason or write a few words.',
      );
    const row = await this.store.react(id, {
      reaction,
      reason: reaction === 'down' ? reason : null,
      note,
      userId,
    });
    if (!row) throw new ConflictException(CANDIDATE_GONE);
    this.logger.info(
      `[PRODUCT_HUB_GENERATOR] candidate=${id} reaction=${reaction} by=${userId}`,
    );
    let drafting = false;
    if (reaction === 'up')
      drafting = !!(await this.draftLiked().catch((e) => {
        this.logger.warn(
          `[PRODUCT_HUB_GENERATOR] candidate=${id} not drafted yet: ${(e as Error)?.message}`,
        );
        return null;
      }));
    return {
      id,
      reaction,
      state: row.state,
      drafting,
      queueFull: reaction === 'up' && !drafting && (await this.queueFull()),
    };
  }

  /** The drafts waiting on a person fill Settings' limit: a 👍 waits for one to be decided. */
  private async queueFull(): Promise<boolean> {
    const live = await this.live();
    return !!live && (await this.store.openDraftCount()) >= live.queueMax;
  }

  // ── Questions and moving drafts on ─────────────────────────────────────────

  /** Every question answered, or Settings' days passed: the draft goes to the product owners. */
  async advanceDrafts(now: Date, s?: HubAgentSettings): Promise<number> {
    const settings = s ?? (await this.settings());
    const before = now.getTime() - settings.questionDays * day;
    let moved = 0;
    for (const d of await this.store.askingDrafts()) {
      // 12-24 (one decision): it goes now, its open questions still open.
      if (settings.autoDraft) {
        if (await this.store.sendToOwners(d.id)) moved += 1;
        continue;
      }
      const open = d.questions.filter((q) => q.status === 'asked');
      if (open.length && new Date(d.createdAt).getTime() > before) continue;
      if (open.length)
        await this.store.withQuestions(d.id, async (row) => ({
          questions: row.questions.map((q) =>
            q.status === 'asked' ? { ...q, status: 'expired' as const } : q,
          ),
          out: null,
        }));
      if (await this.store.sendToOwners(d.id)) moved += 1;
    }
    return moved;
  }

  /** The questions on generated drafts that wait on me, oldest first (Decisions). */
  async questionsFor(userId: number) {
    const open = await this.openQuestions(userId);
    return this.budget
      ? this.budget.only(userId, 'draft', open, draftQuestionId)
      : open;
  }

  /** Every one of them, whatever the day's limit. */
  private async openQuestions(userId: number) {
    if (!(await this.hasHub(userId))) return [];
    const out: {
      draftId: string;
      draftTitle: string;
      summary: string;
      questionId: string;
      text: string;
      proposedAnswers: string[];
      why: string | null;
      since: string;
    }[] = [];
    // A product owner reads an open question on the draft they decide, not as a second card.
    const owner = (await this.ownersWithHub()).includes(userId);
    for (const d of await this.store.draftsWithOpenQuestions())
      for (const q of owner && d.state === 'with_owner' ? [] : d.questions)
        if (q.status === 'asked' && q.holders.includes(userId))
          out.push({
            draftId: d.id,
            draftTitle: d.title,
            summary: d.summary,
            questionId: q.id,
            text: q.text,
            proposedAnswers: q.proposedAnswers,
            why: q.recipients.find((r) => r.userId === userId)?.why ?? null,
            since: q.askedAt,
          });
    return out.sort((a, b) => a.since.localeCompare(b.since));
  }

  async answer(
    userId: number,
    draftId: string,
    questionId: string,
    body: { chosen?: unknown; text?: unknown },
  ) {
    await this.assertHub(userId);
    const chosen =
      body.chosen === undefined || body.chosen === null
        ? null
        : Number(body.chosen);
    const own = text(body.text, L.ANSWER_MAX + 1);
    if (own.length > L.ANSWER_MAX)
      throw new BadRequestException(
        `Keep it under ${L.ANSWER_MAX} characters.`,
      );
    const name = (await this.store.names([userId])).get(userId) ?? null;
    const result = await this.store.withQuestions(draftId, async (d) => {
      const q = d.questions.find((x) => x.id === questionId);
      if (!q || !takesAnswers(d.state) || !q.holders.includes(userId))
        throw new NotFoundException('That question is not waiting on you.');
      if (q.status !== 'asked')
        throw new ConflictException('That question was already answered.');
      let answerText = own;
      if (chosen !== null) {
        if (!Number.isInteger(chosen) || !q.proposedAnswers[chosen])
          throw new BadRequestException('Pick one of the answers.');
        answerText = own
          ? `${q.proposedAnswers[chosen].replace(/[.!?\s]+$/, '')}. ${own}`
          : q.proposedAnswers[chosen];
      }
      if (!answerText)
        throw new BadRequestException('Pick an answer or write one.');
      const questions = d.questions.map((x) =>
        x.id === questionId
          ? {
              ...x,
              status: 'answered' as const,
              answer: {
                text: answerText,
                chosen,
                userId,
                name,
                at: new Date().toISOString(),
              },
            }
          : x,
      );
      // 12-25: an idea that waited goes back in line, and the next run goes on with it.
      const waiting = d.state === 'waiting';
      return {
        questions,
        move: waiting ? afterAsking(questions) : null,
        out: {
          toOwners: !waiting && questions.every((x) => x.status !== 'asked'),
        },
      };
    });
    if (!result) throw new NotFoundException(NOT_FOUND);
    if (result.toOwners) await this.store.sendToOwners(draftId);
    return { status: 'answered' as const, sentToOwners: result.toOwners };
  }

  /**
   * 12-25: "I don't know": the next person is asked at once. With nobody left it ends as when nobody
   * answers: a waiting idea is set aside (or goes on with what others said), a proposal goes on
   * without the answer.
   */
  async unsure(
    userId: number,
    draftId: string,
    questionId: string,
  ): Promise<{ passedTo: { userId: number; name: string | null } | null }> {
    await this.assertHub(userId);
    const now = new Date();
    const given = (await this.givenToday(now)) ?? new Map<number, number>();
    const result = await this.store.withQuestions(draftId, async (d) => {
      const q = d.questions.find((x) => x.id === questionId);
      if (
        !q ||
        !takesAnswers(d.state) ||
        !q.holders.includes(userId) ||
        q.status !== 'asked'
      )
        throw new NotFoundException('That question is not waiting on you.');
      const waiting = d.state === 'waiting';
      const left: DraftQuestion = {
        ...q,
        holders: q.holders.filter((h) => h !== userId),
        unsure: [...(q.unsure ?? []), { userId, at: now.toISOString() }],
      };
      let next = left;
      let to: number | null = null;
      if (waiting && q.holders[q.holders.length - 1] !== userId) {
        // It had gone on to someone else already: it stays with them.
        to = left.holders[left.holders.length - 1];
      } else if (waiting) {
        const handed = await this.handOn(
          left,
          { id: d.id, criteriaSetId: d.caseCriteriaSetId },
          given,
          now,
        );
        next = handed.question;
        to = handed.to;
      } else {
        to = await this.nextFor(left, hadQuestion(left), d.caseCriteriaSetId);
        if (to != null)
          next = {
            ...left,
            holders: [...left.holders, to],
            movedAt: now.toISOString(),
          };
        // Asked of several product owners at once: it stays with the others.
        else to = left.holders[0] ?? null;
      }
      if (to == null) next = expired(left);
      const questions = d.questions.map((x) =>
        x.id === questionId ? next : x,
      );
      return {
        questions,
        move: waiting ? afterAsking(questions) : null,
        out: {
          to,
          toOwners: !waiting && questions.every((x) => x.status !== 'asked'),
        },
      };
    });
    if (!result) throw new NotFoundException(NOT_FOUND);
    if (result.toOwners) await this.store.sendToOwners(draftId);
    if (result.to == null) return { passedTo: null };
    const names = await this.store.names([result.to]);
    return {
      passedTo: { userId: result.to, name: names.get(result.to) ?? null },
    };
  }

  async passOptions(userId: number) {
    await this.assertHub(userId);
    return (await this.access.people())
      .filter((p) => p.id !== userId)
      .map((p) => ({ userId: p.id, name: p.name?.trim() || null }))
      .sort(
        (a, b) =>
          (a.name ?? '').localeCompare(b.name ?? '') || a.userId - b.userId,
      );
  }

  async pass(
    userId: number,
    draftId: string,
    questionId: string,
    body: { toUserId?: unknown; note?: unknown },
  ) {
    await this.assertHub(userId);
    const to = Number(body.toUserId);
    if (!Number.isInteger(to) || to <= 0 || to === userId)
      throw new BadRequestException('Choose someone to pass it to.');
    if (!(await this.access.isEligiblePerson(to)))
      throw new BadRequestException(
        "That person can't be given questions. Pick someone from the list.",
      );
    const note = text(body.note, L.PASS_NOTE_MAX) || null;
    const out = await this.store.withQuestions(draftId, async (d) => {
      const q = d.questions.find((x) => x.id === questionId);
      if (
        !q ||
        !takesAnswers(d.state) ||
        !q.holders.includes(userId) ||
        q.status !== 'asked'
      )
        throw new NotFoundException('That question is not waiting on you.');
      return {
        questions: d.questions.map((x) =>
          x.id === questionId
            ? {
                ...x,
                holders: [
                  ...x.holders.filter((h) => h !== userId && h !== to),
                  to,
                ],
                passes: [
                  ...x.passes,
                  {
                    fromUserId: userId,
                    toUserId: to,
                    note,
                    at: new Date().toISOString(),
                  },
                ],
              }
            : x,
        ),
        out: true,
      };
    });
    if (!out) throw new NotFoundException(NOT_FOUND);
    return { status: 'passed' as const };
  }

  // ── Reads for the screens ──────────────────────────────────────────────────

  /** Settings › Agent's run report list, for whoever looks after Settings. */
  async runs(userId: number) {
    await this.assertEditor(userId);
    const s = await this.settings();
    const runs = await this.store.runs(L.RUNS_LIST_MAX);
    const now = new Date();
    return {
      runs: runs.map((r) => this.runView(r, null)),
      monthSpentUsd:
        Math.round((await this.monthSpent(s, now, true)) * 100) / 100,
      monthlyUsd: monthLimitUsd(s),
      /** Where the month's money went, agent by agent; null when it can't be read. */
      agents:
        (await this.agents?.shownSpend(now).catch(() => null))?.by ?? null,
      openDrafts: await this.store.openDraftCount(),
      queueMax: s.queueMax,
      running: runs.some((r) => r.status === 'running'),
    };
  }

  /**
   * 12-25: how today stands against the daily minimum and maximum, for the product owners and
   * whoever looks after Settings, and why it is short once the agent has done looking. Null for anyone else.
   */
  async today(userId: number, now = new Date()) {
    await this.assertHub(userId);
    const [owners, editor] = await Promise.all([
      this.decisions.ownerIds(),
      this.access.looksAfterSettings(userId),
    ]);
    if (!editor && !owners.includes(userId)) return null;
    // 12-29: the shelf has no daily number to be short of.
    if (await this.betMetrics()) return null;
    const s = await this.settings();
    const from = istDayStartOf(now);
    const sent = await this.store.sentSince(from);
    const base = { sent, min: s.minPerDay, max: s.maxPerDay };
    const none = { ...base, short: null, leftOut: [] };
    const date = s.enabled ? dailyMinimumDue(now, s, sent) : null;
    if (!date) return none;
    if ((await this.store.openDraftCount()) >= s.queueMax)
      return { ...none, short: 'waiting_full' as const };
    const looks = (await this.store.runs(L.RUNS_LIST_MAX)).filter(
      (r) => new Date(r.startedAt) >= from,
    );
    const spent = await this.monthSpent(s, now, true);
    if ('skip' in runBudget(s, spent, dailyRunCapUsd(s)))
      return { ...none, short: 'budget_spent' as const };
    const last = looks.find((r) => r.trigger === 'daily_min');
    // Still looking, or drafting what it found: nothing to explain yet.
    if (
      !last ||
      looks.some((r) => r.status === 'running') ||
      (await this.store.openCandidates(1)).length
    )
      return none;
    if (last.status === 'failed') return { ...none, short: 'failed' as const };
    const reports = looks.map((r) => r.report);
    const asked = askedToday(reports);
    return {
      ...base,
      short: 'evidence' as const,
      leftOut: leftOutToday(reports),
      ...(asked.asking || asked.stopped ? asked : {}),
    };
  }

  async run(userId: number, id: string) {
    await this.assertEditor(userId);
    const run = await this.store.run(id);
    if (!run) throw new NotFoundException('That run does not exist.');
    return this.runView(run, await this.store.draftsOfRun(id));
  }

  private runView(r: GenerationRunRow, drafts: GeneratedDraftRow[] | null) {
    return {
      id: r.id,
      trigger: r.trigger,
      requestedBy: r.requestedBy
        ? { userId: r.requestedBy, name: r.requestedByName ?? null }
        : null,
      status: r.status,
      stopReason: r.stopReason,
      capUsd: r.capUsd,
      spendUsd:
        r.spendUsd == null
          ? null
          : Math.round((r.spendUsd + (r.toolSpendUsd ?? 0)) * 1e4) / 1e4,
      maxDrafts: r.maxDrafts,
      inputCounts: r.inputCounts,
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
      ...(drafts
        ? {
            report: r.report,
            drafts: drafts.map((d) => ({
              id: d.id,
              themeKey: d.themeKey,
              title: d.title,
              summary: d.summary,
              state: d.state,
              dropReason: d.dropReason,
              signalMix: d.signalMix,
              exploration: d.exploration,
              code: d.code ?? null,
            })),
          }
        : {
            written: Array.isArray(r.report?.written)
              ? r.report.written.length
              : 0,
          }),
    };
  }

  /**
   * One generated draft: its PRD draft, the signals it cites, its questions and answers. For the
   * product owners, whoever looks after Settings, and anyone a question of it reached.
   */
  async draft(userId: number, id: string) {
    await this.assertHub(userId);
    const d = await this.store.draft(id);
    if (!d || d.state === 'dropped') throw new NotFoundException(NOT_FOUND);
    const owner = (await this.ownersWithHub()).includes(userId);
    const asked = d.questions.some(
      (q) =>
        q.holders.includes(userId) ||
        q.recipients.some((r) => r.userId === userId) ||
        !!q.unsure?.some((u) => u.userId === userId),
    );
    // 12-29 (owner): everyone in the Hub sees the same page; only a product owner decides.
    if (
      !d.onePage &&
      !owner &&
      !asked &&
      !(await this.access.looksAfterSettings(userId))
    )
      throw new NotFoundException(NOT_FOUND);
    const signals = await this.store.signals(id);
    const names = await this.store.names(
      d.questions.flatMap((q) => [
        ...q.holders,
        ...q.recipients.map((r) => r.userId),
        ...(q.unsure ?? []).map((u) => u.userId),
      ]),
    );
    const decisionRow = (await this.decisions.waiting(100)).find(
      (r) => r.generatedDraftId === id,
    );
    // Piece 12: a case draft's answers read under their criteria, as a manual idea's do.
    const kase =
      d.caseCriteriaSetId && this.store.caseView
        ? await this.store.caseView(d.caseCriteriaSetId, d.typeId ?? null)
        : null;
    return {
      case: kase,
      id: d.id,
      runId: d.runId,
      title: d.title,
      summary: d.summary,
      state: d.state,
      exploration: d.exploration,
      prd: d.prd,
      miniPrd: d.miniPrd ?? null,
      onePage: d.onePage ?? null,
      /** Sent back with an approval, so it covers what was read. */
      version: draftVersion(d),
      /** 12-29: it was sent back with this, and written again. */
      sentBackWith: d.againComment ?? null,
      canDecide: owner && !!decisionRow,
      claims: d.claims,
      reviewer: d.reviewer,
      // Kept once answered, until it is written up: the page still says what was understood.
      waiting:
        d.state === 'waiting' || d.state === 'candidate'
          ? (d.waiting ?? null)
          : null,
      doubts: d.doubts ?? [],
      notMet: checksNotMet(d),
      signalMix: d.signalMix,
      code: d.code ?? null,
      opportunityId: d.opportunityId,
      createdAt: d.createdAt,
      withOwnerAt: d.withOwnerAt,
      decidedAt: d.decidedAt,
      waitingDecisionId: decisionRow?.id ?? null,
      signals: signals.map((s) => ({
        ref: s.ref,
        source: s.source,
        sourceRef: s.sourceRef,
        noteId: s.noteId,
        seenAt: s.seenAt,
        quote: asMeasured(s.quote),
        note: s.noteId
          ? { body: s.noteBody ?? null, authorName: s.noteAuthorName ?? null }
          : null,
      })),
      questions: d.questions.map((q) => ({
        id: q.id,
        text: q.text,
        proposedAnswers: q.proposedAnswers,
        status: q.status,
        answer: q.answer,
        askedAt: q.askedAt,
        waitingOn: q.holders.map((h) => ({
          userId: h,
          name: names.get(h) ?? null,
        })),
        recipients: q.recipients.map((r) => ({
          userId: r.userId,
          name: names.get(r.userId) ?? null,
          why: r.why,
        })),
        mine:
          takesAnswers(d.state) &&
          q.status === 'asked' &&
          q.holders.includes(userId),
        criterionKey: q.criterionKey ?? null,
        askedBefore: askedBefore(q).map((x) => ({
          ...x,
          name: names.get(x.userId) ?? null,
        })),
      })),
    };
  }

  // ── The owner's decision (GENERATED_DRAFT_DECISIONS) ───────────────────────

  async accept(
    m: EntityManager,
    o: {
      decisionId: string;
      generatedDraftId: string;
      decidedBy: number;
      leaderUserId: number;
      keep?: number[];
      version?: string;
    },
  ) {
    const draft = await this.store.draft(o.generatedDraftId);
    if (!draft || draft.state !== 'with_owner')
      throw new ConflictException(
        'That PRD is no longer waiting for a decision.',
      );
    if (o.version && o.version !== draftVersion(draft))
      throw new ConflictException(
        'It changed since you opened it. Look again, then decide.',
      );
    const kept = o.keep ? keepParts(draft.miniPrd, o.keep) : null;
    if (typeof kept === 'string') throw new BadRequestException(kept);
    if (kept) {
      draft.miniPrd = kept;
      await this.shelf?.saveParts(m, draft.id, kept);
    }
    const out = await this.store.writeOpportunity(m, {
      draft,
      decidedBy: o.decidedBy,
      leaderUserId: o.leaderUserId,
    });
    if (
      !(await this.store.markDecided(
        m,
        draft.id,
        'accepted',
        out.opportunityId,
      ))
    )
      throw new ConflictException(
        'That PRD is no longer waiting for a decision.',
      );
    this.logger.info(
      `[PRODUCT_HUB_GENERATOR] draft=${draft.id} accepted code=${out.code} by=${o.decidedBy}`,
    );
    return {
      opportunityId: out.opportunityId,
      code: out.code,
      title: draft.title,
      ideaId: out.ideaId,
      pinned: !!out.pinned,
    };
  }

  /** 12-24: once the accept commits, the PRD writer writes the full PRD, locked case or not. */
  afterAccept(out: {
    ideaId?: string;
    pinned?: boolean;
    opportunityId?: string;
  }): void {
    if (out.ideaId) this.prdDocument?.afterPieceWrite(out.ideaId);
    if (out.opportunityId) void this.outcomes?.captureBefore(out.opportunityId);
  }

  async reject(
    m: EntityManager,
    o: {
      decisionId: string;
      generatedDraftId: string;
      decidedBy: number;
      feedback: string;
    },
  ) {
    if (
      !(await this.store.markDecided(m, o.generatedDraftId, 'rejected', null))
    )
      throw new ConflictException(
        'That PRD is no longer waiting for a decision.',
      );
  }

  /** 12-29: back in line, first, with what the product owner said. */
  async sendBack(
    m: EntityManager,
    o: { generatedDraftId: string; decidedBy: number; comment: string },
  ) {
    if (
      !(await this.shelf?.sendBack(
        m,
        o.generatedDraftId,
        o.comment,
        o.decidedBy,
      ))
    )
      throw new ConflictException(
        'That PRD is no longer waiting for a decision.',
      );
  }

  /** 12-29: the next PRDs are written soon after a decision, not at the next tick. */
  placeFree(now = false): void {
    if (!this.shelf) return;
    if (this.nextTimer) clearTimeout(this.nextTimer);
    this.nextTimer = setTimeout(
      () => {
        this.nextTimer = null;
        void this.fillShelf();
      },
      now ? 0 : SHELF.NEXT_SOON_MS,
    );
    this.nextTimer.unref?.();
  }

  async fillShelf(): Promise<GenerationRunRow | null> {
    try {
      if (!(await this.betMetrics())) return null;
      const run = await this.draftLiked();
      const s = run ? null : await this.live();
      return s ? await this.lookForMore(new Date(), s) : run;
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] shelf not filled: ${(e as Error)?.message}`,
      );
      return null;
    }
  }

  /**
   * 12-17: each generator role's model and backup (the prompt's model, else Settings › Models'
   * drafter) and their prices, so ally-ai runs what the Hub picked rather than its own list.
   * Absent the service (older specs) the body carries none and ally-ai uses its defaults.
   */
  private async roleModels(
    withCritic = false,
  ): Promise<Pick<GenerationRunRequest, 'roles' | 'prices'>> {
    if (!this.models) return {};
    const roles: NonNullable<GenerationRunRequest['roles']> = {};
    for (const role of GENERATOR_MODEL_ROLES) {
      const pick = await pickHubModel(this.models, {
        taskId: `product-hub-generator-${role}`,
        role: 'drafter',
        promptCode: `product_hub_generator_${role}`,
        // One-page PRDs only: the same runs the critic reads.
        ...(withCritic && role === 'drafter'
          ? { codeDefault: GENERATOR_WRITER_MODEL }
          : {}),
        ...(withCritic && role === 'researcher'
          ? { codeDefault: GENERATOR_DESK_MODEL }
          : {}),
      });
      roles[role] = {
        model: pick.model,
        // The everyday model stands in for the writer before the older one does.
        backupModel:
          pick.model === GENERATOR_WRITER_MODEL ||
          pick.model === GENERATOR_DESK_MODEL
            ? HUB_MODEL_DEFAULTS.drafter
            : pick.backup,
      };
    }
    if (withCritic) roles.critic = await this.criticModel(roles.drafter.model);
    const prices = modelPrices(
      Object.values(roles).flatMap((r) => [r.model, r.backupModel]),
    );
    return { roles, prices };
  }

  /**
   * 12-29: what the check of a person's own PRD reads and may spend: the same models, definitions,
   * "won't do" statements and released work as the agent's own. Null: the month's budget is spent.
   */
  async pageContext(now = new Date()) {
    const s = await this.settings();
    const budget = runBudget(
      s,
      await this.monthSpent(s, now),
      IDEA_PAGE.CAP_USD,
    );
    if ('skip' in budget) return null;
    const [{ roles, prices }, definitions, statements, opportunities] =
      await Promise.all([
        this.roleModels(true),
        this.definitions?.current('all'),
        this.strategy
          ? this.strategy
              .statements()
              .then((x) => x.statements)
              .catch(() => [])
          : [],
        this.store.opportunities(L.OPPORTUNITIES_MAX),
      ]);
    const same = {
      model: HUB_MODEL_DEFAULTS.drafter,
      backupModel: null,
    };
    return {
      writer: roles?.drafter ?? same,
      critic: roles?.critic ?? {
        model: GENERATOR_CRITIC_MODELS[0].model,
        backupModel: GENERATOR_CRITIC_MODELS[0].backup,
      },
      prices: prices ?? {},
      definitions: definitions?.text ?? '',
      wontDo: goalSpecOf(statements, s).nonGoals,
      released: opportunities
        .filter((o) => o.stage === 'released')
        .map((o) => o.title),
      pastBets: await this.pastBets(),
      budgetUsd: budget.budgetUsd,
    };
  }

  /** 12-29: Settings' critic when another company makes it than the drafter; else one that is. */
  private async criticModel(drafter: string) {
    const vendor = directVendorFor(drafter);
    const other =
      GENERATOR_CRITIC_MODELS.find(
        (m) =>
          drafter === GENERATOR_WRITER_MODEL ||
          directVendorFor(m.model) !== vendor,
      ) ?? GENERATOR_CRITIC_MODELS[0];
    const role = 'critic';
    const pick = await pickHubModel(this.models, {
      taskId: `product-hub-generator-${role}`,
      role,
      promptCode: `product_hub_generator_${role}`,
      codeDefault: other.model,
      backup: false,
    });
    const model =
      directVendorFor(pick.model) === vendor ? other.model : pick.model;
    return {
      model,
      backupModel: model === other.backup ? other.model : other.backup,
    };
  }
}
