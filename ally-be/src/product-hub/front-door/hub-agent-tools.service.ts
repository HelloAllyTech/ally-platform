import {
  HttpException,
  Inject,
  Injectable,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { AgentGatewayRegistry } from 'src/agent-gateway/agent-gateway.service';
import {
  AgentGatewayRefusal,
  type AgentGatewayCallContext,
  type AgentGatewayCallRecord,
  type AgentGatewayTool,
} from 'src/agent-gateway/agent-gateway.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { fenceScrubDeep } from 'src/strategy-agent/util/strategy-fence.util';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';
import { CaptureService } from '../capture/capture.service';
import {
  InterviewService,
  type PieceView,
} from '../interview/interview.service';
import { HubResearchSources } from '../interview/research-sources.service';
import { NeedsYouService } from '../needs-you/needs-you.service';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { PieceStateService } from '../pieces/piece-state.service';
import {
  HUB_AGENT_GATEWAY,
  HUB_AGENT_SOURCE_TOOLS,
  UNDOABLE_ACTIONS,
  type HubAgentAction,
  type HubAgentSourceTool,
} from './front-door.constants';
import { hubPaths, refOf, type Asker, type Citation } from './front-door.rules';
import { FrontDoorService } from './front-door.service';
import { FRONT_DOOR_STORE, type FrontDoorStorePort } from './front-door.store';
import { HubAgentSourceAccess } from './hub-agent-sources';
import {
  HUB_GENERATOR_GATEWAY,
  type HubGeneratorGatewayPort,
} from '../generator/generator-gateway.port';

const text = (v: unknown, max = 200): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown): string => {
  const s = text(v, 60);
  if (!UUID.test(s)) throw new AgentGatewayRefusal('not_found');
  return s;
};

type Source = Citation & { ref: string };

/**
 * The Hub agent's tools on the shared agent gateway (chunk 10c). The run's token names its tools:
 * read tools for every run, plus the allowlisted actions for a request run. Every tool acts as the
 * run's asker, whom ally-be chose; nothing in a tool's input can change who that is. Reads go
 * through `canSeeIdea`, so a private idea of someone else's is "not found", exactly as if it didn't
 * exist. Actions call the same service methods the screens call, as the asker, so every rule holds;
 * a refusal comes back to the model as a refusal.
 *
 * No tool reads a tenant, learner or end-person data, helpline or chat content (rule 2). Beyond
 * the Hub's own tables, hub-qa 12-11 adds the interview researcher's Product Manual and Analytics
 * reads (`HubResearchSources`: aggregates only, test organisations excluded), each only for an
 * asker who may open the screen that shows it (`HubAgentSourceAccess`, checked again per call).
 */
@Injectable()
export class HubAgentTools implements OnModuleInit {
  constructor(
    private readonly registry: AgentGatewayRegistry,
    @Inject(FRONT_DOOR_STORE) private readonly store: FrontDoorStorePort,
    private readonly frontDoor: FrontDoorService,
    private readonly captures: CaptureService,
    private readonly pieces: PieceStateService,
    private readonly interviews: InterviewService,
    private readonly needsYou: NeedsYouService,
    private readonly opportunities: OpportunitiesService,
    private readonly toggles: FeatureToggleService,
    /** hub-qa 12-11: who may read the Manual and Analytics (absent in older specs: nobody). */
    @Optional() private readonly sourceAccess?: HubAgentSourceAccess,
    /** hub-qa 12-11: the interview researcher's own reads of them (absent in older specs). */
    @Optional() private readonly research?: HubResearchSources,
    /** Chunk 13g: the weekly generator's tools, on the same agent (absent in older specs). */
    @Optional()
    @Inject(HUB_GENERATOR_GATEWAY)
    private readonly generator?: HubGeneratorGatewayPort,
    /** 12-16: end users' names too, beyond emails and phones (absent in older specs). */
    @Optional() private readonly privacy?: HubPrivacyFence,
  ) {}

  onModuleInit(): void {
    const generator = this.generator;
    const ownedByGenerator = async (runId: string) =>
      !!generator && (await generator.owns(runId).catch(() => false));
    this.registry.register({
      agent: HUB_AGENT_GATEWAY,
      tools: [...this.tools(), ...(generator?.tools() ?? [])],
      isRunning: async (runId) =>
        (await ownedByGenerator(runId))
          ? generator!.isRunning(runId)
          : this.isRunning(runId),
      fence: (value) =>
        this.privacy ? this.privacy.scrubDeep(value) : fenceScrubDeep(value),
      record: async (runId, call) =>
        (await ownedByGenerator(runId))
          ? generator!.record(runId, call)
          : this.record(runId, call),
    });
  }

  tools(): AgentGatewayTool[] {
    const read = (
      name: string,
      run: (
        i: Record<string, unknown>,
        a: Asker,
        c: AgentGatewayCallContext,
      ) => Promise<Record<string, unknown>>,
    ): AgentGatewayTool => ({
      name,
      kind: 'read',
      run: async (i, c) => run(i, await this.askerOf(c), c),
    });
    const act = (
      name: HubAgentAction,
      run: (
        i: Record<string, unknown>,
        a: Asker,
      ) => Promise<{
        summary: string;
        input: Record<string, unknown>;
        sources?: Source[];
      }>,
    ): AgentGatewayTool => ({
      name,
      kind: 'write',
      run: async (i, c) => this.action(name, i, c, run),
    });
    return [
      read('hub_search', (i, a, c) => this.search(i, a, c)),
      read('hub_read_idea', (i, a, c) => this.readIdea(i, a, c)),
      read('hub_read_opportunity', (i, a, c) => this.readOpportunity(i, a, c)),
      read('hub_read_activity', (i, a, c) => this.readActivity(i, a, c)),
      read('hub_waiting_on_me', (_i, a, c) => this.waiting(a, c)),
      read('hub_read_old_roadmap', (i, a, c) => this.readOldRoadmap(i, a, c)),
      read('hub_pass_options', (i, a) => this.passOptions(i, a)),
      ...HUB_AGENT_SOURCE_TOOLS.map((name) =>
        read(name, (i, a, c) => this.source(name, i, a, c)),
      ),
      act('hub_start_interview', (i, a) => this.startInterview(i, a)),
      act('hub_pass_question', (i, a) => this.passQuestion(i, a)),
      act('hub_close_idea', (i, a) => this.closeIdea(i, a)),
      act('hub_link_ideas', (i, a) => this.linkIdeas(i, a)),
      {
        name: 'hub_cannot_do',
        kind: 'read',
        run: async (i) => ({
          ok: true,
          what: text(i.what, 120),
          note: "Tell them you can't do that yet, and where they can.",
          where: [
            { label: 'Hub Home', path: '/product-hub' },
            { label: 'Needs you', path: hubPaths.needsYou() },
            { label: 'Roadmap', path: '/product-hub/roadmap' },
          ],
        }),
      },
    ];
  }

  // ── Run checks ───────────────────────────────────────────────────────────────

  async isRunning(runId: string): Promise<boolean> {
    const run = await this.store.run(runId).catch(() => null);
    if (!run || run.status !== 'running') return false;
    return this.toggles
      .hasToggle(run.askerUserId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }

  private async record(runId: string, call: AgentGatewayCallRecord) {
    await this.store.appendToolCall(runId, {
      ...call,
      at: new Date().toISOString(),
    });
  }

  /** The asker is the run's, never the model's to choose. */
  private async askerOf(c: AgentGatewayCallContext): Promise<Asker> {
    const run = await this.store.run(c.runId);
    if (!run) throw new AgentGatewayRefusal('run_not_found');
    return this.frontDoor.asker(run.askerUserId);
  }

  /** Records what a read returned, so the answer can cite only that (`keepSeenCitations`). */
  private async seen(c: AgentGatewayCallContext, sources: Source[]) {
    if (!sources.length) return;
    await this.store.appendToolCall(c.runId, { tool: 'seen', sources });
  }

  // ── Reads ────────────────────────────────────────────────────────────────────

  private ideaSource(idea: {
    id: string;
    title: string;
    opportunityCode: string | null;
  }): Source {
    return idea.opportunityCode
      ? {
          ref: refOf('opportunity', idea.opportunityCode),
          kind: 'opportunity',
          id: idea.opportunityCode,
          label: `${idea.opportunityCode} ${idea.title}`.slice(0, 120),
          path: hubPaths.opportunity(idea.opportunityCode),
        }
      : {
          ref: refOf('idea', idea.id),
          kind: 'idea',
          id: idea.id,
          label: idea.title.slice(0, 120),
          path: hubPaths.idea(idea.id),
        };
  }

  private async search(
    i: Record<string, unknown>,
    a: Asker,
    c: AgentGatewayCallContext,
  ) {
    const { results } = await this.frontDoor.searchAs(a, text(i.query));
    const sources: Source[] = results.map((r) =>
      r.kind === 'opportunity' && r.code
        ? {
            ref: refOf('opportunity', r.code),
            kind: 'opportunity',
            id: r.code,
            label: `${r.code} ${r.title}`.slice(0, 120),
            path: r.path,
          }
        : {
            ref: refOf(
              r.kind === 'old_roadmap' ? 'old_roadmap' : 'idea',
              r.ideaId,
            ),
            kind: r.kind === 'old_roadmap' ? 'old_roadmap' : 'idea',
            id: r.ideaId,
            label: `${r.code ? `${r.code} ` : ''}${r.title}`.slice(0, 120),
            path: r.path,
          },
    );
    await this.seen(c, sources);
    return {
      results: results.map((r, n) => ({
        ref: sources[n].ref,
        kind: r.kind,
        ideaId: r.ideaId,
        code: r.code,
        title: r.title,
        state: r.state,
      })),
    };
  }

  private async readIdea(
    i: Record<string, unknown>,
    a: Asker,
    c: AgentGatewayCallContext,
  ) {
    const idea = await this.frontDoor.visibleIdea(a, uuid(i.ideaId));
    if (!idea) throw new AgentGatewayRefusal('not_found');
    const source = this.ideaSource(idea);
    await this.seen(c, [source]);
    let pieces: unknown[] = [];
    try {
      const view = (await this.pieces.view(
        idea.ownerUserId,
        idea.id,
      )) as unknown as PieceView;
      pieces = view.pieces.map((p) => ({
        piece: p.piece.name,
        state: p.state,
        checksMet: p.criteria.filter((k) => k.verdict === 'met').length,
        checks: p.criteria.length,
        open: p.criteria
          .filter((k) => k.verdict !== 'met')
          .map((k) => k.label)
          .slice(0, 8),
      }));
    } catch {
      pieces = [];
    }
    return {
      ref: source.ref,
      id: idea.id,
      title: idea.title,
      state: idea.state,
      owner: idea.ownerUserId === a.userId ? 'you' : idea.ownerName,
      area: idea.area,
      type: idea.typeName,
      opportunityCode: idea.opportunityCode,
      oldRoadmapCode: idea.oldRoadmapCode,
      words: idea.words.slice(0, 1500),
      pieces,
      updatedAt: idea.updatedAt,
    };
  }

  private async readOpportunity(
    i: Record<string, unknown>,
    a: Asker,
    c: AgentGatewayCallContext,
  ) {
    const code = text(i.code, 20).toUpperCase();
    const opp = await this.store.opportunityIdea(code);
    const idea = opp ? await this.frontDoor.visibleIdea(a, opp.ideaId) : null;
    if (!opp || !idea) throw new AgentGatewayRefusal('not_found');
    const d = (await this.opportunities.detail(a.userId, code)) as unknown as {
      code: string;
      title: string;
      status: string;
      case: unknown;
      leader: {
        current: { name: string | null } | null;
        decider: { name: string | null };
      };
      documents: {
        pieceKey: string;
        name: string;
        state: string;
        met: number;
        total: number;
      }[];
    };
    const sources: Source[] = [
      this.ideaSource(idea),
      ...d.documents.map((doc) => ({
        ref: refOf('document', `${d.code}/${doc.pieceKey}`),
        kind: 'document' as const,
        id: `${d.code}/${doc.pieceKey}`,
        label: `${d.code} ${doc.name}`.slice(0, 120),
        path: hubPaths.document(d.code, doc.pieceKey),
      })),
    ];
    await this.seen(c, sources);
    const recent = this.frontDoor.lines(
      await this.store.activity(
        { ideaId: opp.ideaId, opportunityId: opp.id },
        12,
      ),
    );
    return {
      ref: sources[0].ref,
      code: d.code,
      title: d.title,
      status: d.status,
      leader: d.leader.current?.name ?? null,
      leaderDecider: d.leader.decider?.name ?? null,
      case: d.case,
      documents: d.documents.map((doc, n) => ({
        ref: sources[n + 1].ref,
        name: doc.name,
        state: doc.state,
        checksMet: doc.met,
        checks: doc.total,
      })),
      recent: recent.map((r) => ({
        what: r.text,
        who: r.actor.name,
        at: r.at,
      })),
    };
  }

  private async readActivity(
    i: Record<string, unknown>,
    a: Asker,
    c: AgentGatewayCallContext,
  ) {
    if (i.code) {
      const code = text(i.code, 20).toUpperCase();
      const opp = await this.store.opportunityIdea(code);
      const idea = opp ? await this.frontDoor.visibleIdea(a, opp.ideaId) : null;
      if (!opp || !idea) throw new AgentGatewayRefusal('not_found');
      await this.seen(c, [this.ideaSource(idea)]);
      const rows = await this.frontDoor.opportunityRows(
        { ideaId: opp.ideaId, opportunityId: opp.id },
        30,
      );
      return {
        ref: this.ideaSource(idea).ref,
        items: this.frontDoor
          .lines(rows)
          .map((r) => ({ what: r.text, who: r.actor.name, at: r.at })),
      };
    }
    const idea = await this.frontDoor.visibleIdea(a, uuid(i.ideaId));
    if (!idea) throw new AgentGatewayRefusal('not_found');
    await this.seen(c, [this.ideaSource(idea)]);
    const rows = await this.store.activity({ ideaId: idea.id }, 30);
    return {
      ref: this.ideaSource(idea).ref,
      items: this.frontDoor
        .lines(rows)
        .map((r) => ({ what: r.text, who: r.actor.name, at: r.at })),
    };
  }

  /**
   * What waits on the asker, by the Needs you page's own definition (hub-qa 12-11): the same
   * `NeedsYouService.list` the page reads, so the count here is the page's count
   * (`NeedsYouService.count`: cards passed to me on other people's ideas, on a piece not yet
   * locked; "outside the bets" decisions I hold; Opportunities whose leader I choose), plus the
   * page's unread updates as a number. The questions the Hub's interview is asking on the asker's
   * OWN ideas are listed apart, because Needs you does not count them: they wait on each idea's
   * page. The model is told which is which in plain words.
   */
  private async waiting(a: Asker, c: AgentGatewayCallContext) {
    const [page, own] = await Promise.all([
      this.asAsker(() => this.needsYou.list(a.userId)),
      this.frontDoor.ownIdeaQuestions(a),
    ]);
    const needsYouSource: Source = {
      ref: refOf('needs_you', 'page'),
      kind: 'needs_you',
      id: 'page',
      label: 'Needs you',
      path: hubPaths.needsYou(),
    };
    const items = [
      ...page.items.map((i) => ({
        kind: 'question_passed_to_you',
        questionId: i.id,
        idea: i.ideaTitle,
        ideaId: i.ideaId,
        what: i.question.text,
        from: i.from.name,
        since: i.heldSince,
      })),
      ...page.betDecisions.map((d) => ({
        kind: 'decision',
        questionId: null,
        idea: d.ideaTitle,
        ideaId: d.ideaId,
        what: 'A decision: go ahead outside the strategy bets?',
        from: d.owner.name,
        since: d.createdAt,
      })),
      ...page.leaderDecisions.map((l) => ({
        kind: 'choose_leader',
        questionId: null,
        idea: l.title,
        ideaId: l.ideaId,
        what: l.text,
        from: null,
        since: l.since,
      })),
    ];
    const ownSources: Source[] = own.map((q) => ({
      ref: refOf('idea', q.ideaId),
      kind: 'idea',
      id: q.ideaId,
      label: q.ideaTitle.slice(0, 120),
      path: hubPaths.idea(q.ideaId),
    }));
    await this.seen(c, [needsYouSource, ...ownSources]);
    const waitingCount = items.length;
    const unread = Number(page.unread) || 0;
    return {
      needsYou: {
        ref: needsYouSource.ref,
        waitingCount,
        items: items.map((i) => ({ ref: needsYouSource.ref, ...i })),
        unreadUpdates: unread,
      },
      onYourOwnIdeas: {
        count: own.length,
        items: own.map((q, n) => ({
          ref: ownSources[n].ref,
          questionId: q.id,
          idea: q.ideaTitle,
          ideaId: q.ideaId,
          what: q.text,
          since: q.since,
        })),
      },
      plainSummary: waitingSummary(waitingCount, unread, own.length),
    };
  }

  /**
   * One Manual or Analytics read, through the interview researcher's own service (hub-qa 12-11).
   * Re-checks the asker's access on every call: the token's allowlist is not the only gate.
   */
  private async source(
    name: HubAgentSourceTool,
    i: Record<string, unknown>,
    a: Asker,
    c: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    if (!this.sourceAccess || !this.research) {
      throw new AgentGatewayRefusal('source_unavailable');
    }
    if (!(await this.sourceAccess.may(a.userId, name))) {
      throw new AgentGatewayRefusal('not_allowed');
    }
    return this.research.run(name, i, c.runId);
  }

  private async readOldRoadmap(
    i: Record<string, unknown>,
    a: Asker,
    c: AgentGatewayCallContext,
  ) {
    const idea = await this.frontDoor.visibleOldRoadmap(a, text(i.code, 20));
    if (!idea) throw new AgentGatewayRefusal('not_found');
    const source: Source = {
      ref: refOf('old_roadmap', idea.id),
      kind: 'old_roadmap',
      id: idea.id,
      label: `${idea.oldRoadmapCode ?? ''} ${idea.title}`.trim().slice(0, 120),
      path: idea.opportunityCode
        ? hubPaths.opportunity(idea.opportunityCode)
        : hubPaths.idea(idea.id),
    };
    await this.seen(c, [source]);
    return {
      ref: source.ref,
      id: idea.id,
      oldCode: idea.oldRoadmapCode,
      title: idea.title,
      state: idea.state,
      words: idea.words.slice(0, 1500),
    };
  }

  private async passOptions(i: Record<string, unknown>, a: Asker) {
    const out = await this.asAsker(() =>
      this.needsYou.people(a.userId, uuid(i.questionId)),
    );
    return { options: out as unknown as Record<string, unknown> };
  }

  // ── Actions (the allowlist), as the asker ───────────────────────────────────

  private async action(
    name: HubAgentAction,
    input: Record<string, unknown>,
    c: AgentGatewayCallContext,
    run: (
      i: Record<string, unknown>,
      a: Asker,
    ) => Promise<{
      summary: string;
      input: Record<string, unknown>;
      sources?: Source[];
    }>,
  ): Promise<Record<string, unknown>> {
    const asker = await this.askerOf(c);
    const done = await this.asAsker(() => run(input, asker));
    if (done.sources?.length) await this.seen(c, done.sources);
    const actionId = await this.store.insertAction({
      runId: c.runId,
      askerUserId: asker.userId,
      action: name,
      input: done.input,
      result: { summary: done.summary },
      undoable: UNDOABLE_ACTIONS.has(name),
    });
    return {
      ok: true,
      actionId,
      done: done.summary,
      undoable: UNDOABLE_ACTIONS.has(name),
      refs: done.sources?.map((s) => s.ref) ?? [],
    };
  }

  /** A service refusal (403, 404, 400…) becomes a gateway refusal the model reads. */
  private async asAsker<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof AgentGatewayRefusal) throw e;
      if (e instanceof HttpException) {
        const status = e.getStatus();
        throw new AgentGatewayRefusal(
          status === 404
            ? 'not_found'
            : status === 403
              ? 'not_allowed'
              : 'refused',
          {
            message: String(
              (e.getResponse() as { message?: unknown })?.message ?? e.message,
            ).slice(0, 200),
          },
        );
      }
      throw e;
    }
  }

  private async ownVisible(a: Asker, ideaId: string) {
    const idea = await this.frontDoor.visibleIdea(a, ideaId);
    if (!idea) throw new AgentGatewayRefusal('not_found');
    return idea;
  }

  private async startInterview(i: Record<string, unknown>, a: Asker) {
    const id = uuid(i.ideaId);
    const idea = await this.ownVisible(a, id);
    await this.captures.startInterview(a.userId, id);
    await this.pieces.pinIfReady(a.userId, id);
    await this.interviews.startIfReady(a.userId, id);
    return {
      summary: `Started the interview on "${idea.title}".`,
      input: { ideaId: id },
      sources: [this.ideaSource(idea)],
    };
  }

  private async passQuestion(i: Record<string, unknown>, a: Asker) {
    const qid = uuid(i.questionId);
    const to = Number(i.toUserId);
    await this.needsYou.pass(a.userId, qid, to, text(i.note, 300) || null);
    return {
      summary: 'Passed the question on.',
      input: { questionId: qid, toUserId: to },
    };
  }

  private async closeIdea(i: Record<string, unknown>, a: Asker) {
    const id = uuid(i.ideaId);
    const idea = await this.ownVisible(a, id);
    await this.captures.close(a.userId, id);
    return {
      summary: `Closed "${idea.title}".`,
      input: { ideaId: id },
      sources: [this.ideaSource(idea)],
    };
  }

  private async linkIdeas(i: Record<string, unknown>, a: Asker) {
    const id = uuid(i.ideaId);
    const linkedId = uuid(i.linkedId);
    const idea = await this.ownVisible(a, id);
    // The linked idea must be one the asker can see (a hidden idea is "not found").
    const linked = await this.ownVisible(a, linkedId);
    await this.captures.link(a.userId, id, linkedId);
    return {
      summary: `Linked "${linked.title}" to "${idea.title}" as evidence.`,
      input: { ideaId: id, linkedId },
      sources: [this.ideaSource(idea), this.ideaSource(linked)],
    };
  }
}

/**
 * The tool's own plain line, so the agent's answer and the Needs you page say the same thing:
 * what Needs you counts, its unread updates, and apart from both, the questions on the asker's
 * own ideas.
 */
export function waitingSummary(
  waiting: number,
  unread: number,
  ownQuestions: number,
): string {
  const plural = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`;
  const needs =
    waiting === 0
      ? 'Needs you: nothing is waiting on you.'
      : `Needs you: ${plural(waiting, 'thing is', 'things are')} waiting on you.`;
  const updates =
    unread === 0
      ? 'No unread updates.'
      : `${plural(unread, 'unread update', 'unread updates')} on the Needs you page.`;
  const own =
    ownQuestions === 0
      ? ''
      : ` Separately, the Hub is asking ${plural(ownQuestions, 'question', 'questions')} on your own ideas; you answer ${ownQuestions === 1 ? 'it' : 'them'} on the idea's page, and Needs you doesn't count ${ownQuestions === 1 ? 'it' : 'them'}.`;
  return `${needs} ${updates}${own}`;
}
