import { fenceScrub } from 'src/strategy-agent/util/strategy-fence.util';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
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
import { StrategyToolsService } from 'src/strategy-agent/tools/strategy-tools.service';
import { HUB_AGENT_GATEWAY } from '../front-door/front-door.constants';
import {
  STRATEGY_LINK,
  type StrategyLinkPort,
} from '../interview/strategy-link.service';
import { NotesService } from '../notes/notes.service';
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
import { ProductHubAccessService } from '../service/product-hub-access.service';
import {
  GENERATOR_AI,
  type GenerationRunRequest,
  type GeneratorAiPort,
} from './generator-ai.client';
import type { HubGeneratorGatewayPort } from './generator-gateway.port';
import { GENERATOR_WEB, type GeneratorWebPort } from './generator-web';
import {
  GENERATOR_LIMITS as L,
  GENERATOR_CASE_DRAFTS,
  GENERATOR_PRD_SECTIONS,
  GENERATOR_TICK,
  GENERATOR_TOOLS,
  GENERATOR_MODEL_ROLES,
  GENERATOR_TOOL_DEFS,
  SOURCE_TOOL,
  type GenerationTrigger,
  type HubAgentSettings,
  type HubAgentSource,
} from './generator.constants';
import {
  enabledSources,
  gateDrafts,
  hubAgentSettings,
  istMonthStart,
  pmFilingNote,
  runBudget,
  scheduledRunDue,
  type GateContext,
  type GateDraft,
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
import { HubModelsService, pickHubModel } from '../hub-models';
import { modelPrices } from 'src/debrief/util/debrief-budget.util';

const OFF = 'The Product Hub is not available for your account.';
const NOT_FOUND = 'That draft does not exist.';
const day = 24 * 60 * 60_000;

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
  implements OnModuleInit, HubGeneratorGatewayPort, GeneratedDraftDecisionPort
{
  /** Piece 12's switch (GENERATOR_CASE_DRAFTS); a field so a spec can turn it on. */
  caseDrafts: boolean = GENERATOR_CASE_DRAFTS;

  private readonly logger = LoggerService.getInstance(HubGeneratorService.name);
  /** Grounded searches made per run, in this process. */
  private readonly webSearches = new Map<string, number>();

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
  ) {}

  onModuleInit(): void {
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

  private hasHub(userId: number): Promise<boolean> {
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
    if (!(await this.access.canEdit(userId)))
      throw new ForbiddenException(
        'Only people who edit Hub Settings can see and run the Hub agent.',
      );
  }

  // ── The tick ───────────────────────────────────────────────────────────────

  async tick(now = new Date()): Promise<{ started: string | null }> {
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
    await this.advanceDrafts(now, s).catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] drafts not moved on: ${(e as Error)?.message}`,
      ),
    );
    const due = scheduledRunDue(now, s);
    if (!due) return { started: null };
    const run = await this.start('schedule', due, null, s, now);
    return { started: run?.id ?? null };
  }

  /** A run that never called submit_drafts fails; its reservation is released (spend unknown = 0). */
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
    }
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
        'The Hub agent is off. Switch it on in Settings › Hub agent first.',
      );
    if (await this.store.runningRun())
      throw new ConflictException('A run is going. Wait for it to finish.');
    const run = await this.start('manual', null, userId, s, new Date());
    return run ? this.runView(run, []) : null;
  }

  private async start(
    trigger: GenerationTrigger,
    scheduledFor: string | null,
    requestedBy: number | null,
    s: HubAgentSettings,
    now: Date,
  ): Promise<GenerationRunRow | null> {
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
    if (await this.store.runningRun()) {
      // A scheduled run while another is going: the week is marked, so it isn't retried every tick.
      return trigger === 'schedule' ? skip('run_going') : null;
    }
    const open = await this.store.openDraftCount();
    const maxDrafts = Math.min(s.maxDrafts, s.queueMax - open);
    if (maxDrafts <= 0) return skip('queue_full');
    const budget = runBudget(
      s,
      await this.store.spentSince(istMonthStart(now)),
    );
    if ('skip' in budget) return skip(budget.skip);

    const packed = await this.pack(s);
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
    const toolSources = sources.filter((k) => SOURCE_TOOL[k]);
    if (!packed.notes.length && !packed.signals.length && !toolSources.length)
      return skip('nothing_to_read');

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
        openDrafts: open,
      },
      inputRefs: packed.refs,
    });
    if (!run) return null; // this week's scheduled run already exists
    const tools = [
      ...toolSources.map((k) => SOURCE_TOOL[k]!),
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
          .map((k) => SOURCE_TOOL[k]!)
          .filter((name) => GENERATOR_TOOL_DEFS[name])
          .map((name) => ({ name, ...GENERATOR_TOOL_DEFS[name] })),
        notes: packed.notes,
        signals: packed.signals,
        feedback: packed.feedback,
        opportunities: packed.opportunities,
        people: packed.people,
        strategy: { goals: packed.goals },
        prdSections: [...GENERATOR_PRD_SECTIONS],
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
        // Someone pressed Run now: look again even when nothing new came in.
        freshLook: trigger === 'manual',
        ...(await this.roleModels()),
      });
    } catch (e) {
      await this.store.finishRun(run.id, {
        status: 'failed',
        stopReason: 'start_failed',
        report: { error: (e as Error)?.message?.slice(0, 300) ?? 'failed' },
      });
      this.logger.warn(
        `[PRODUCT_HUB_GENERATOR] run ${run.id} did not start: ${(e as Error)?.message}`,
      );
      return this.store.run(run.id);
    }
    this.logger.info(
      `[PRODUCT_HUB_GENERATOR] started run=${run.id} trigger=${trigger} cap=${budget.budgetUsd} max=${maxDrafts} notes=${packed.notes.length}`,
    );
    return run;
  }

  /** The run's inputs, and the refs its gate checks against. */
  async pack(s: HubAgentSettings) {
    const now = Date.now();
    const notes: {
      id: string;
      source: string;
      authorUserId: number | null;
      authorName: string | null;
      body: string;
      createdAt: string;
    }[] = [];
    let cursor: { at: Date; id?: string } | null = {
      at: new Date(now - L.NOTES_LOOKBACK_DAYS * day),
    };
    while (cursor && notes.length < L.NOTES_MAX) {
      const page = await this.notes.batch(cursor);
      for (const n of page.notes) {
        const on =
          n.source === 'pm_agent' ? s.sources.pm_agent : s.sources.notes;
        if (!on) continue;
        notes.push({
          id: n.id,
          source: n.source,
          authorUserId: n.authorUserId,
          authorName: n.authorName,
          body: n.body.slice(0, L.NOTE_BODY_MAX),
          createdAt: new Date(n.createdAt).toISOString(),
        });
      }
      cursor = page.next;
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
    const { signals, signalCounts } = await this.packSignals(s, now);
    const feedback = (
      await this.decisions.rejectionFeedbackSince(
        new Date(now - L.FEEDBACK_LOOKBACK_DAYS * day),
        L.FEEDBACK_MAX,
      )
    ).map((f) => ({
      decisionId: f.decisionId,
      origin: f.origin,
      ideaId: f.ideaId,
      generatedDraftId: f.generatedDraftId,
      feedback: f.feedback,
      decidedAt: new Date(f.decidedAt).toISOString(),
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
    const goals = this.strategy
      ? (
          await this.strategy.statements().catch(() => ({ statements: [] }))
        ).statements
          .slice(0, L.GOALS_MAX)
          .map((g) => ({ id: g.id, statement: g.statement }))
      : [];
    // Signals per source of each rejected draft, for the "new source" rule.
    const rejected = opportunities.filter((o) => o.stage === 'rejected');
    const rejectedSources = new Map<string, string[]>();
    for (const r of rejected)
      rejectedSources.set(r.id, [
        ...new Set((await this.store.signals(r.id)).map((x) => x.source)),
      ]);
    const refs: GenerationInputRefs = {
      notes: notes.map((n) => ({
        id: n.id,
        person: n.source === 'person' || ideaIds.has(n.id),
        authorUserId: n.authorUserId,
        ...(ideaIds.has(n.id) ? { idea: true } : {}),
      })),
      decisionIds: feedback.map((f) => f.decisionId),
      opportunityCodes: opportunities
        .map((o) => o.code)
        .filter((c): c is string => !!c),
      people: people.map((p) => p.userId),
      open: opportunities
        .filter((o) => o.stage !== 'rejected')
        .map((o) => ({ title: o.title })),
      rejected: rejected.map((r) => ({
        title: r.title,
        sources: rejectedSources.get(r.id) ?? [],
      })),
      signals: signals.map((x) => x.sourceRef),
    };
    return {
      notes,
      signals,
      signalCounts,
      feedback,
      opportunities,
      people,
      goals,
      refs,
    };
  }

  /**
   * Piece 7: each switched-on source's connector, newest first and capped per source. A source
   * that fails is left out of this run and logged; the others still go.
   */
  private async packSignals(s: HubAgentSettings, now: number) {
    const since = new Date(now - L.SIGNALS_LOOKBACK_DAYS * day);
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
        return { ok: true, source, items };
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
            ...enabledSources(s)
              .map((k) => SOURCE_TOOL[k])
              .filter((t): t is string => !!t),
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
          { person: n.person, authorUserId: n.authorUserId, idea: n.idea },
        ]),
      ),
      decisionIds: new Set(refs.decisionIds ?? []),
      opportunityCodes: new Set(refs.opportunityCodes ?? []),
      people: new Set(refs.people ?? []),
      seenRefs: new Set(run.seenRefs ?? []),
      packedRefs: new Set(refs.signals ?? []),
      case: refs.case ?? null,
      typeIds: new Map(Object.entries(refs.typeIds ?? {})),
      open: refs.open ?? [],
      rejected: (refs.rejected ?? []).map((r) => ({
        title: r.title,
        sources: new Set(r.sources),
      })),
    };
    const gate = gateDrafts(input.drafts, ctx);
    const owners = await this.ownersWithHub();
    const withQuestions: { draft: GateDraft; questions: DraftQuestion[] }[] =
      [];
    for (const d of gate.accepted)
      withQuestions.push({
        draft: d,
        questions: await this.questionsOf(d, owners),
      });

    const agentReport = (input.report ?? {}) as Record<string, unknown>;
    const agentDropped = Array.isArray(agentReport.dropped)
      ? (agentReport.dropped as Record<string, unknown>[])
          .slice(0, 50)
          .map((x) => ({
            themeKey: text(x?.themeKey, L.THEME_KEY_MAX),
            reason: text(x?.reason, L.REPORT_TEXT_MAX),
            by: 'agent',
          }))
      : [];
    const written = await this.store.transaction(async (m) => {
      const out = await this.store.insertDrafts(
        m,
        run.id,
        withQuestions,
        gate.dropped,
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
      return out;
    });
    this.webSearches.delete(run.id);
    this.logger.info(
      `[PRODUCT_HUB_GENERATOR] run=${run.id} submitted written=${written.length} dropped=${gate.dropped.length}`,
    );
    // A draft with no question to ask goes to the product owners at once.
    for (const w of written) {
      const d = withQuestions.find((x) => x.draft.themeKey === w.themeKey);
      if (d && !d.questions.length) await this.store.sendToOwners(w.draftId);
    }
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
   * A draft's questions, each held by the named people who hold the Hub (CONTEXT rule 9: while
   * the Hub is owner-only that is the owner); with none of them, the product owners.
   */
  private async questionsOf(
    d: GateDraft,
    owners: number[],
  ): Promise<DraftQuestion[]> {
    const out: DraftQuestion[] = [];
    const at = new Date().toISOString();
    for (const q of d.questions) {
      const holders: number[] = [];
      for (const r of q.recipients)
        if (!holders.includes(r.userId) && (await this.hasHub(r.userId)))
          holders.push(r.userId);
      out.push({
        id: randomUUID(),
        text: q.text,
        proposedAnswers: q.proposedAnswers,
        recipients: q.recipients,
        ...(q.criterionKey ? { criterionKey: q.criterionKey } : {}),
        holders: holders.length ? holders : [...owners],
        status: 'asked',
        answer: null,
        passes: [],
        askedAt: at,
      });
    }
    return out;
  }

  // ── Questions and moving drafts on ─────────────────────────────────────────

  /** Every question answered, or Settings' days passed: the draft goes to the product owners. */
  async advanceDrafts(now: Date, s?: HubAgentSettings): Promise<number> {
    const settings = s ?? (await this.settings());
    const before = now.getTime() - settings.questionDays * day;
    let moved = 0;
    for (const d of await this.store.askingDrafts()) {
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
    for (const d of await this.store.askingDrafts())
      for (const q of d.questions)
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
      if (!q || d.state !== 'asking' || !q.holders.includes(userId))
        throw new NotFoundException('That question is not waiting on you.');
      if (q.status !== 'asked')
        throw new ConflictException('That question was already answered.');
      let answerText = own;
      if (chosen !== null) {
        if (!Number.isInteger(chosen) || !q.proposedAnswers[chosen])
          throw new BadRequestException('Pick one of the answers.');
        answerText = own
          ? `${q.proposedAnswers[chosen]}. ${own}`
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
      return {
        questions,
        out: { allAnswered: questions.every((x) => x.status !== 'asked') },
      };
    });
    if (!result) throw new NotFoundException(NOT_FOUND);
    if (result.allAnswered) await this.store.sendToOwners(draftId);
    return { status: 'answered' as const, sentToOwners: result.allAnswered };
  }

  async passOptions(userId: number) {
    await this.assertHub(userId);
    const ids = await this.toggles
      .listEnabledHolderIds(FeatureToggleKey.PRODUCT_HUB)
      .catch(() => [] as number[]);
    const holders: number[] = [];
    for (const id of ids)
      if (id !== userId && (await this.hasHub(id))) holders.push(id);
    const names = await this.store.names(holders);
    return holders.map((id) => ({ userId: id, name: names.get(id) ?? null }));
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
    if (!(await this.hasHub(to)))
      throw new BadRequestException(
        'That person does not have the Product Hub, so they could not see it.',
      );
    const note = text(body.note, L.PASS_NOTE_MAX) || null;
    const out = await this.store.withQuestions(draftId, async (d) => {
      const q = d.questions.find((x) => x.id === questionId);
      if (
        !q ||
        d.state !== 'asking' ||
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

  /** Settings › Hub agent's run report list (people who edit Hub Settings). */
  async runs(userId: number) {
    await this.assertEditor(userId);
    const s = await this.settings();
    const runs = await this.store.runs(L.RUNS_LIST_MAX);
    const now = new Date();
    return {
      runs: runs.map((r) => this.runView(r, null)),
      monthSpentUsd:
        Math.round((await this.store.spentSince(istMonthStart(now))) * 100) /
        100,
      monthlyUsd: s.monthlyUsd,
      openDrafts: await this.store.openDraftCount(),
      queueMax: s.queueMax,
      running: runs.some((r) => r.status === 'running'),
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
   * product owners, Settings editors, and anyone a question of it reached.
   */
  async draft(userId: number, id: string) {
    await this.assertHub(userId);
    const d = await this.store.draft(id);
    if (!d || d.state === 'dropped') throw new NotFoundException(NOT_FOUND);
    const owner = (await this.ownersWithHub()).includes(userId);
    const asked = d.questions.some(
      (q) =>
        q.holders.includes(userId) ||
        q.recipients.some((r) => r.userId === userId),
    );
    if (!owner && !asked && !(await this.access.canEdit(userId)))
      throw new NotFoundException(NOT_FOUND);
    const signals = await this.store.signals(id);
    const names = await this.store.names(
      d.questions.flatMap((q) => [
        ...q.holders,
        ...q.recipients.map((r) => r.userId),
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
      claims: d.claims,
      reviewer: d.reviewer,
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
        quote: s.quote,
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
        mine: q.status === 'asked' && q.holders.includes(userId),
        criterionKey: q.criterionKey ?? null,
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
    },
  ) {
    const draft = await this.store.draft(o.generatedDraftId);
    if (!draft || draft.state !== 'with_owner')
      throw new ConflictException(
        'That draft is no longer waiting for a decision.',
      );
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
        'That draft is no longer waiting for a decision.',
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

  /** Piece 12: once the accept commits, the PRD writer reads the case piece it may have locked. */
  afterAccept(out: { ideaId?: string; pinned?: boolean }): void {
    if (out.pinned && out.ideaId) this.prdDocument?.afterPieceWrite(out.ideaId);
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
        'That draft is no longer waiting for a decision.',
      );
  }

  /**
   * 12-17: each generator role's model and backup (the prompt's model, else Settings › Models'
   * drafter) and their prices, so ally-ai runs what the Hub picked rather than its own list.
   * Absent the service (older specs) the body carries none and ally-ai uses its defaults.
   */
  private async roleModels(): Promise<
    Pick<GenerationRunRequest, 'roles' | 'prices'>
  > {
    if (!this.models) return {};
    const roles: NonNullable<GenerationRunRequest['roles']> = {};
    for (const role of GENERATOR_MODEL_ROLES) {
      const pick = await pickHubModel(this.models, {
        taskId: `product-hub-generator-${role}`,
        role: 'drafter',
        promptCode: `product_hub_generator_${role}`,
      });
      roles[role] = { model: pick.model, backupModel: pick.backup };
    }
    const prices = modelPrices(
      Object.values(roles).flatMap((r) => [r.model, r.backupModel]),
    );
    return { roles, prices };
  }
}
