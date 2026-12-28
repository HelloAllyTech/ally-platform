import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type {
  AgentGatewayAgent,
  AgentGatewayCallContext,
} from 'src/agent-gateway/agent-gateway.types';
import { AgentGatewayRefusal } from 'src/agent-gateway/agent-gateway.types';
import { PieceStateService } from '../pieces/piece-state.service';
import { InterviewGatewayTools } from '../interview/interview-gateway-tools.service';
import { InterviewService } from '../interview/interview.service';
import {
  DEMOTED_CONFIRM_REASON,
  HUB_GATEWAY_AGENT,
  HUB_TOOLS,
  INTERVIEW_LIMITS,
} from '../interview/interview.constants';
import type {
  InterviewAiPort,
  InterviewRunRequest,
  InterviewRunResult,
} from '../interview/interview-ai.client';
import {
  askAgainSince,
  askedEnough,
  buildSources,
  checkQuestion,
  cleanFindings,
  researchedKeys,
  setAside,
  reopensAsTakeBacks,
  stuckChecks,
  takenBackSince,
  silentAsks,
  silentQuestion,
  type ResearchFinding,
} from '../interview/interview.rules';
import type {
  ConflictRow,
  InterviewIdea,
  InterviewStorePort,
  NewConflict,
  NewQuestion,
  NewRun,
  QuestionRow,
  RunRow,
} from '../interview/interview.store';
import type {
  StrategyCardInput,
  StrategyCardOutcome,
  StrategyLinkPort,
} from '../interview/strategy-link.service';
import type { StrategyStatement } from '../interview/interview.rules';
import {
  crit,
  FakeJudge,
  IDEA,
  ME,
  MemoryStore,
  OTHER,
  World,
} from './piece-world';

import type { ResearchStep } from '../interview/research-steps';

const WORDS =
  'Counsellors in Pune lose ten minutes a session retyping notes. We could cut that.';

/** The interview tables in memory, with the same unique rules as the migration's indexes. */
class MemoryInterviewStore implements InterviewStorePort {
  ideas = new Map<string, InterviewIdea>();
  links: { ideaId: string; id: string; title: string; words: string }[] = [];
  runRows: (RunRow & { research: ResearchFinding[]; toolCalls: unknown[] })[] =
    [];
  questionRows: (QuestionRow & { ideaId: string })[] = [];
  private n = 0;
  private id(p: string) {
    this.n += 1;
    return `${p}-${this.n}`;
  }
  async idea(id: string) {
    return this.ideas.get(id) ?? null;
  }
  async linked(id: string) {
    return this.links.filter((l) => l.ideaId === id);
  }
  async questions(id: string) {
    return this.questionRows.filter((q) => q.ideaId === id);
  }
  async research(id: string) {
    return this.runRows
      .filter((r) => r.ideaId === id)
      .flatMap((r) => r.research);
  }
  async runs(id: string, limit: number) {
    return this.runRows
      .filter((r) => r.ideaId === id)
      .slice()
      .reverse()
      .slice(0, limit);
  }
  async run(id: string) {
    return this.runRows.find((r) => r.id === id) ?? null;
  }
  // Board I: research steps on the run.
  async startStep(id: string, step: ResearchStep) {
    const r = this.runRows.find((x) => x.id === id && x.status === 'running');
    if (r) r.researchSteps = [...(r.researchSteps ?? []), step];
  }
  async endStep(id: string, stepId: string, patch: Partial<ResearchStep>) {
    const s = this.runRows
      .find((x) => x.id === id)
      ?.researchSteps?.find((x) => x.id === stepId);
    if (s) Object.assign(s, patch);
  }
  async latestTrail(id: string) {
    return (
      this.runRows
        .filter((r) => r.ideaId === id && (r.researchSteps ?? []).length)
        .pop() ?? null
    );
  }
  async insertRun(row: NewRun) {
    if (
      this.runRows.some(
        (r) => r.ideaId === row.ideaId && r.status === 'running',
      )
    ) {
      return null;
    }
    const id = this.id('run');
    this.runRows.push({
      id,
      ...row,
      status: 'running',
      costUsd: 0,
      outcome: null,
      error: null,
      createdAt: new Date(),
      finishedAt: null,
      research: [],
      toolCalls: [],
    });
    return id;
  }
  async finishRun(
    id: string,
    patch: Parameters<InterviewStorePort['finishRun']>[1],
  ) {
    const r = this.runRows.find((x) => x.id === id && x.status === 'running');
    if (r) Object.assign(r, patch, { finishedAt: new Date() });
  }
  async reapAllStale(before: Date) {
    let n = 0;
    for (const r of this.runRows)
      if (r.status === 'running' && r.createdAt < before) {
        r.status = 'failed';
        n += 1;
      }
    return n;
  }
  async failedLastRunIdeas() {
    return [...this.ideas.values()]
      .filter(
        (i) =>
          (i.state === 'in_interview' || i.state === 'opportunity') &&
          this.runRows.filter((r) => r.ideaId === i.id).slice(-1)[0]?.status ===
            'failed' &&
          !this.questionRows.some(
            (q) => q.ideaId === i.id && q.status === 'asked',
          ),
      )
      .map((i) => {
        const runs = this.runRows.filter((r) => r.ideaId === i.id);
        let failedInRow = 0;
        for (
          let k = runs.length - 1;
          k >= 0 && runs[k].status === 'failed';
          k--
        )
          failedInRow += 1;
        return { ideaId: i.id, ownerUserId: i.ownerUserId, failedInRow };
      });
  }
  async reapStale(ideaId: string, before: Date) {
    let n = 0;
    for (const r of this.runRows) {
      if (
        r.ideaId === ideaId &&
        r.status === 'running' &&
        r.createdAt < before
      ) {
        r.status = 'failed';
        n += 1;
      }
    }
    return n;
  }
  async appendResearch(id: string, findings: ResearchFinding[]) {
    this.runRows.find((r) => r.id === id)!.research.push(...findings);
  }
  async researchCount(id: string) {
    return this.runRows.find((r) => r.id === id)?.research.length ?? 0;
  }
  async appendToolCall(id: string, call: unknown) {
    this.runRows.find((r) => r.id === id)?.toolCalls.push(call);
  }
  async seenSources(id: string) {
    const run = this.runRows.find((r) => r.id === id);
    return (run?.toolCalls ?? []).flatMap((c: any) =>
      c?.tool === 'seen' ? c.hits : [],
    );
  }
  async insertQuestion(row: NewQuestion) {
    // Chunk 10q dropped the one-waiting-card index: the gateway holds the round's caps.
    const id = this.id('q');
    this.questionRows.push({
      id,
      ...row,
      status: 'asked',
      answer: null,
      createdAt: new Date(),
      answeredAt: null,
    });
    return id;
  }
  async settleQuestion(
    ideaId: string,
    qid: string,
    status: 'answered' | 'not_sure' | 'skipped',
    answer: string | null,
    _userId?: number,
    how: { via?: string | null; ms?: number | null } = {},
  ) {
    const q = this.questionRows.find(
      (x) => x.id === qid && x.ideaId === ideaId && x.status === 'asked',
    );
    if (!q) return false;
    Object.assign(q, {
      status,
      answer,
      answeredAt: new Date(),
      answerVia: how.via ?? null,
      answerMs: how.ms ?? null,
    });
    return true;
  }
  reopenRows: {
    ideaId: string;
    ideaPieceId: string;
    criterionKey: string;
    userId: number;
    createdAt: Date;
  }[] = [];
  async recordReopen(row: {
    ideaId: string;
    ideaPieceId: string;
    criterionKey: string;
    userId: number;
  }) {
    this.reopenRows.push({ ...row, createdAt: new Date() });
  }
  async reopens(ideaId: string) {
    return this.reopenRows.filter((r) => r.ideaId === ideaId);
  }
  async correctAnswer(
    ideaId: string,
    qid: string,
    answer: string,
    userId: number,
  ) {
    const q = this.questionRows.find(
      (x) =>
        x.id === qid &&
        x.ideaId === ideaId &&
        x.status === 'answered' &&
        (x.answeredByUserId == null || x.answeredByUserId === userId),
    );
    if (!q) return false;
    Object.assign(q, { answer, answeredAt: new Date() });
    return true;
  }
  async withdrawAsked(ideaId: string, ideaPieceId?: string) {
    for (const q of this.questionRows) {
      if (
        q.ideaId === ideaId &&
        q.status === 'asked' &&
        (!ideaPieceId || q.ideaPieceId === ideaPieceId)
      )
        q.status = 'withdrawn';
    }
  }
  conflictRows: ConflictRow[] = [];
  async conflicts(ideaId: string) {
    return this.conflictRows.filter((c) => c.ideaId === ideaId);
  }
  async insertConflict(row: NewConflict) {
    if (
      this.conflictRows.some(
        (c) =>
          c.ideaPieceId === row.ideaPieceId && c.elementId === row.elementId,
      )
    )
      return null;
    const id = this.id('conflict');
    this.conflictRows.push({
      id,
      ...row,
      status: 'open',
      strategyQuestionId: null,
      strategyOwnerUserId: null,
      answer: null,
      answerId: null,
      answeredAt: null,
      createdAt: new Date(),
    });
    return id;
  }
  async updateConflict(
    id: string,
    patch: Parameters<InterviewStorePort['updateConflict']>[1],
  ) {
    const c = this.conflictRows.find((x) => x.id === id)!;
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined && v !== null) (c as any)[k] = v;
    }
    c.status = patch.status;
  }
  async ideasWithOpenConflicts() {
    return this.conflictRows
      .filter((c) => c.status === 'open' && c.strategyQuestionId)
      .map((c) => ({
        ideaId: c.ideaId,
        ownerUserId: this.ideas.get(c.ideaId)!.ownerUserId,
      }));
  }
  async spentSince(userId: number) {
    return this.runRows
      .filter((r) => r.startedByUserId === userId)
      .reduce((t, r) => t + (r.status === 'running' ? r.capUsd : r.costUsd), 0);
  }
  /** Chunk 10m: `take_back` moves, as the store joins them to their card's piece. */
  takeBackRows: {
    ideaId: string;
    questionId: string;
    criterionKey: string;
    userId: number;
    at: Date;
  }[] = [];
  async takeBacks(ideaId: string) {
    return this.takeBackRows
      .filter((t) => t.ideaId === ideaId)
      .map((t) => ({
        ideaPieceId: this.questionRows.find((q) => q.id === t.questionId)!
          .ideaPieceId,
        criterionKey: t.criterionKey,
        at: t.at,
      }));
  }
  async insertTakeBack(row: {
    ideaId: string;
    questionId: string;
    criterionKey: string;
    userId: number;
  }) {
    this.takeBackRows.push({ ...row, at: new Date() });
  }
}

/** The Strategy Agent, faked: a model of statements, its owner, and the cards on its feed. */
export class FakeStrategyLink implements StrategyLinkPort {
  statementsList: StrategyStatement[] = [];
  ownerId: number | null = null;
  cards: (StrategyCardInput & { id: string })[] = [];
  outcomes = new Map<string, StrategyCardOutcome>();
  async statements() {
    return { version: 3, statements: this.statementsList };
  }
  async element(id: string) {
    const s = this.statementsList.find((x) => x.id === id);
    return s ? { ...s, retired: false } : null;
  }
  async owner() {
    return this.ownerId == null
      ? null
      : { userId: this.ownerId, name: 'Strategy Owner' };
  }
  async fileCard(input: StrategyCardInput) {
    const id = `00000000-0000-4000-8000-00000000000${this.cards.length + 1}`;
    this.cards.push({ ...input, id });
    return id;
  }
  async cardOutcome(id: string) {
    return (
      this.outcomes.get(id) ?? {
        status: 'bench' as const,
        answer: null,
        answerId: null,
        at: null,
      }
    );
  }
}

/** ally-ai, faked: each run calls `script` with the request; the default does nothing. */
class FakeAi implements InterviewAiPort {
  requests: InterviewRunRequest[] = [];
  script: (req: InterviewRunRequest) => Promise<void> = async () => undefined;
  /** What the run returns, when a test needs its steps or outcome. */
  result: InterviewRunResult | null = null;
  async run(req: InterviewRunRequest): Promise<InterviewRunResult> {
    this.requests.push(req);
    await this.script(req);
    return (
      this.result ?? { status: 'finished', steps: [], estimated_cost_usd: 0.01 }
    );
  }
}

const flush = () => new Promise((r) => setImmediate(r));

/**
 * Chunk 10q: a card must propose answers or say why it can't. These older specs ask open cards
 * about first-hand stories, so their calls carry that reason (answer-first.spec covers options).
 */
const withReason = (tool: string, input: Record<string, unknown>) =>
  tool === 'hub_ask_question' &&
  !input.options &&
  !input.confirms &&
  !input.noOptionsReason
    ? { ...input, noOptionsReason: 'Only you saw this happen.' }
    : input;

describe('Opportunity case interview (chunk 06)', () => {
  let w: World;
  let store: MemoryInterviewStore;
  let pieces: PieceStateService;
  let ai: FakeAi;
  let toggleOn: Set<number>;
  let agent: AgentGatewayAgent;
  let tools: InterviewGatewayTools;
  let link: FakeStrategyLink;

  const make = () =>
    new InterviewService(
      store,
      ai,
      pieces,
      { hasToggle: jest.fn(async (u: number) => toggleOn.has(u)) } as never,
      {
        gatewayUrl: () => 'http://be/api/v1/internal/agent-gateway',
        sign: jest.fn(() => 'token'),
      } as never,
      {
        resolve: jest.fn(async ({ taskId }: { taskId: string }) => ({
          model: taskId.includes('grade') ? 'gpt-4.1-mini' : 'gpt-4o-mini',
          provider: 'openai',
          tierModel: 'gpt-4o-mini',
        })),
      } as never,
      { getPromptByCode: jest.fn(async (c: string) => `prompt ${c}`) } as never,
      link,
    );

  const call = async (
    tool: string,
    input: Record<string, unknown>,
    runId: string,
  ): Promise<Record<string, unknown>> => {
    const t = agent.tools.find((x) => x.name === tool)!;
    const ctx: AgentGatewayCallContext = {
      agent: HUB_GATEWAY_AGENT,
      runId,
      tool,
    };
    try {
      return agent.fence(await t.run(withReason(tool, input), ctx));
    } catch (e) {
      if (e instanceof AgentGatewayRefusal)
        return { refused: e.reason, ...e.extra };
      throw e;
    }
  };
  const lastRun = () => store.runRows[store.runRows.length - 1];
  const casePiece = () => w.ideaPieces.find((p) => p.pieceId === 'p-case')!;

  beforeEach(async () => {
    w = new World();
    // Chunk 10q: a `source` check gets no card, so these card tests ask how_we_know as a
    // check a card may serve (an answer, borne out by a source).
    w.criteria = w.criteria.map((c) =>
      c.key === 'how_we_know' ? { ...c, evidenceRule: 'answer_and_source' } : c,
    );
    w.ideas.set(IDEA, {
      id: IDEA,
      ownerUserId: ME,
      state: 'in_interview',
      typeId: 't-feature',
    });
    pieces = new PieceStateService(new MemoryStore(w), new FakeJudge());
    await pieces.pin(ME, IDEA);
    store = new MemoryInterviewStore();
    store.ideas.set(IDEA, {
      id: IDEA,
      ownerUserId: ME,
      state: 'in_interview',
      title: 'Faster session notes',
      words: WORDS,
    });
    ai = new FakeAi();
    link = new FakeStrategyLink();
    toggleOn = new Set([ME]);
    tools = new InterviewGatewayTools(
      { register: (a: AgentGatewayAgent) => (agent = a) } as never,
      store,
      pieces,
      {
        knowledge: jest.fn(async () => ({
          ok: true,
          hits: [
            {
              path: 'ally-be/src/scribe',
              text: 'Session notes are retyped from the voice note in the scribe flow.',
            },
            { title: 'catalogue', text: 'Scribe is used by counsellors.' },
          ],
        })),
        searchCode: jest.fn(async () => ({ ok: true, results: [] })),
        wikiSearch: jest.fn(async () => ({ ok: true, results: [] })),
      } as never,
      { hasToggle: jest.fn(async (u: number) => toggleOn.has(u)) } as never,
      link,
    );
    tools.onModuleInit();
  });

  describe('a run that asked nothing (12-11)', () => {
    const silent = (key: string): InterviewRunResult => ({
      status: 'failed',
      steps: [
        { name: 'settle', log: [{ key, decision: 'ask' }] },
        { name: 'questions', status: 'failed' },
      ],
      outcome: { asked: null, locked: false },
      estimated_cost_usd: 0.05,
    });
    const settleFlush = async () => {
      for (let i = 0; i < 6; i++) await flush();
    };

    it("leaves a plain card in code's words for the check its plan meant to ask", async () => {
      const crit = w.criteria.find((c) => c.key === 'how_we_know')!;
      ai.result = silent('how_we_know');
      await make().start(ME, IDEA);
      await settleFlush();
      const asked = store.questionRows.filter((q) => q.status === 'asked');
      expect(asked).toHaveLength(1);
      expect(asked[0]).toMatchObject({
        criterionKeys: ['how_we_know'],
        text: silentQuestion(crit.label),
        format: 'open',
        options: [],
        noOptionsReason: DEMOTED_CONFIRM_REASON,
      });
    });

    it('writes nothing when the run asked, or its plan asked nothing', async () => {
      ai.result = {
        ...silent('how_we_know'),
        outcome: { asked: 'q1', locked: false },
      };
      await make().start(ME, IDEA);
      await settleFlush();
      expect(store.questionRows).toHaveLength(0);
      expect(
        silentAsks({ outcome: {}, steps: [{ name: 'settle', log: [] }] }),
      ).toEqual([]);
      expect(silentAsks(null)).toEqual([]);
    });
  });

  describe('research you can watch (board I)', () => {
    it("the view shows the running run's steps live, then the trail once it is done", async () => {
      const runId = (await store.insertRun({
        ideaId: IDEA,
        ideaPieceId: casePiece().id,
        pass: 'deep',
        trigger: 'start',
        startedByUserId: ME,
        capUsd: 1,
      }))!;
      let view = await make().view(ME, IDEA);
      expect(view.working).toBe(true);
      // No step yet: the page shows "Getting started…".
      expect(view.researchSteps).toMatchObject({
        runId,
        running: true,
        lines: [],
      });

      await call('search_code', { query: 'session notes' }, runId);
      await call('hub_interview_context', {}, runId);
      view = await make().view(ME, IDEA);
      expect(view.researchSteps?.lines.slice(0, 2)).toEqual([
        expect.objectContaining({
          status: 'done',
          label: 'Searched the code',
          detail: 'nothing found',
          source: true,
        }),
        expect.objectContaining({
          status: 'done',
          label: 'Read your idea and what is settled so far',
        }),
      ]);
      // 12-15: a deep pass's first context read sweeps the sources this server can read (here
      // only the code tools; a repeat of a line already shown is folded into it), each shown as a
      // step. None it has no reader for shows as failed.
      const swept = view.researchSteps!.lines.slice(2);
      expect(swept.map((l) => l.label)).toContain(
        'Looked up what Ally already has',
      );
      expect(swept.filter((l) => l.status === 'failed')).toEqual([]);
      // Never the idea's words in a line.
      expect(JSON.stringify(view.researchSteps)).not.toContain('Pune');

      await store.finishRun(runId, {
        status: 'finished',
        costUsd: 0,
        steps: [],
        outcome: null,
        error: null,
      });
      view = await make().view(ME, IDEA);
      expect(view.working).toBe(false);
      expect(view.researchSteps).toMatchObject({ runId, running: false });
      expect(view.researchSteps?.lines).toHaveLength(2 + swept.length);
    });
  });

  describe('gateway tools: the allowlist and the fence (rule 2)', () => {
    it('registers the Idea agent with exactly its allowlisted tools', () => {
      expect(agent.agent).toBe(HUB_GATEWAY_AGENT);
      // Chunk 09 adds the Strategy fit agent's two tools; only its run tokens carry them.
      expect(agent.tools.map((t) => t.name).sort()).toEqual(
        [
          ...HUB_TOOLS,
          'hub_strategy_statements',
          'hub_flag_strategy_conflict',
        ].sort(),
      );
      const writes = agent.tools
        .filter((t) => t.kind === 'write')
        .map((t) => t.name);
      expect(writes.every((n) => n.startsWith('hub_'))).toBe(true);
      // Nothing reopens, and nothing reads learner, end-person or helpline data. Chunk 10o (the
      // owner's call) adds aggregate analytics, the Manual, interview summaries, bug report
      // counts and titles, the old Roadmap and UX signals: research-sources.spec.ts.
      expect(agent.tools.map((t) => t.name).join(' ')).not.toMatch(
        /reopen_piece|withdraw|transcript|helpline|chat|crm|issue/,
      );
    });

    it('acts on the token run only: an idea id in the input is ignored', async () => {
      await make().start(ME, IDEA);
      const other = 'idea-2';
      store.ideas.set(other, {
        ...store.ideas.get(IDEA)!,
        id: other,
        words: 'secret',
      });
      const ctx = await call(
        'hub_interview_context',
        { ideaId: other },
        lastRun().id,
      );
      expect(JSON.stringify(ctx)).not.toContain('secret');
      expect((ctx.idea as { words: string }).words).toBe(WORDS);
    });

    it('fences contact details out of every answer', async () => {
      store.ideas.get(IDEA)!.words =
        `${WORDS} Ask priya@example.org or +91 98450 12345.`;
      await make().start(ME, IDEA);
      const ctx = JSON.stringify(
        await call('hub_interview_context', {}, lastRun().id),
      );
      expect(ctx).not.toContain('priya@example.org');
      expect(ctx).not.toContain('98450 12345');
    });

    it('a run is not running once its starter loses the toggle', async () => {
      ai.script = () => new Promise(() => undefined);
      await make().start(ME, IDEA);
      expect(await agent.isRunning(lastRun().id)).toBe(true);
      toggleOn.delete(ME);
      expect(await agent.isRunning(lastRun().id)).toBe(false);
      lastRun().status = 'finished';
      toggleOn.add(ME);
      expect(await agent.isRunning(lastRun().id)).toBe(false);
    });

    it('proposes reopening only as a question, and only on a locked piece (rule 6)', async () => {
      await make().start(ME, IDEA);
      const out = await call(
        'hub_propose_reopen',
        { criterionKeys: ['who_it_affects'], question: 'Still true?' },
        lastRun().id,
      );
      expect(out).toEqual({ refused: 'piece_not_locked' });
    });
  });

  describe('chunk 10o: checkable sources beyond the code', () => {
    const sources = {
      run: jest.fn(async (name: string) => ({
        ok: true,
        class: 'analytics',
        window: { from: '2026-09-10', to: '2026-12-09', label: 'last 90 days' },
        items: [
          {
            title: 'Analytics: Hindi roleplay language quality, last 90 days',
            text: 'Hindi: 13.4 severity-weighted language-judge errors per 100 judged AI turns, between 2026-09-10 and 2026-12-09.',
            sourceRef: `analytics:language-quality/hindi /analytics?tab=language&range=90d 2026-09-10..2026-12-09 (${name})`,
          },
        ],
      })),
    };
    const withSources = () => {
      tools = new InterviewGatewayTools(
        { register: (a: AgentGatewayAgent) => (agent = a) } as never,
        store,
        pieces,
        {
          knowledge: jest.fn(async () => ({ ok: true, hits: [] })),
          searchCode: jest.fn(async () => ({ ok: true, results: [] })),
          wikiSearch: jest.fn(async () => ({ ok: true, results: [] })),
        } as never,
        { hasToggle: jest.fn(async (u: number) => toggleOn.has(u)) } as never,
        link,
        undefined,
        sources as never,
      );
      tools.onModuleInit();
    };
    const finding = (over: Record<string, unknown>) => ({
      criterionKey: 'how_we_know',
      text: 'Hindi roleplays have 13.4 language-judge errors per 100 judged AI turns.',
      outcome: 'answered',
      ...over,
    });

    it('a finding citing an analytics item carries its analytics: ref, set by code', async () => {
      withSources();
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      const out = await call(
        'analytics_language_quality',
        { range: '90d' },
        runId,
      );
      expect((out.items as unknown[]).length).toBe(1);
      const rec = await call(
        'hub_record_research',
        {
          findings: [
            finding({
              sourceLabel:
                'Analytics: Hindi roleplay language quality, last 90 days',
              // The model's own ref is replaced by the item's.
              sourceRef: 'made-up',
            }),
          ],
        },
        runId,
      );
      expect((rec.recorded as string[]).length).toBe(1);
      const saved = lastRun().research[lastRun().research.length - 1];
      expect(saved.sourceRef).toMatch(
        /^analytics:language-quality\/hindi \/analytics\?tab=language&range=90d 2026-09-10\.\.2026-12-09/,
      );
      expect(saved.outcome).toBe('answered');
    });

    it('records web pages only from the web results tool, as web:<url> sources', async () => {
      withSources();
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      const seen = await call(
        'hub_record_web_results',
        {
          results: [
            {
              url: 'https://vendor.example/pricing',
              title: 'Vendor pricing',
              text: 'Speech to text costs $0.006 a minute.',
            },
            { url: 'javascript:alert(1)', title: 'bad' },
          ],
        },
        runId,
      );
      expect(seen).toEqual({ ok: true, recorded: 1 });
      const rec = await call(
        'hub_record_research',
        {
          findings: [
            finding({
              text: 'The vendor charges $0.006 a minute for speech to text.',
              sourceLabel: 'Vendor pricing',
              sourceRef: 'https://vendor.example/pricing',
            }),
            // A page no search returned is not a source (rule 5).
            finding({
              sourceLabel: 'Other page',
              sourceRef: 'https://elsewhere.example/',
            }),
          ],
        },
        runId,
      );
      expect((rec.recorded as string[]).length).toBe(1);
      expect(rec.dropped).toBe(1);
      expect(lastRun().research[lastRun().research.length - 1].sourceRef).toBe(
        'web:https://vendor.example/pricing',
      );
    });

    it('a source tool refuses when the sources service is not wired', async () => {
      await make().start(ME, IDEA);
      expect(await call('analytics_usage', {}, lastRun().id)).toEqual({
        refused: 'source_unavailable',
      });
    });

    it('sends the source tools, and a capped web researcher only on a deep pass with the setting on', async () => {
      const web = {
        target: jest.fn(async () => ({ model: 'claude-haiku-5-5' })),
      };
      const svc = new InterviewService(
        store,
        ai,
        pieces,
        { hasToggle: jest.fn(async (u: number) => toggleOn.has(u)) } as never,
        {
          gatewayUrl: () => 'http://be',
          sign: jest.fn(() => 'token'),
        } as never,
        {
          resolve: jest.fn(async () => ({
            model: 'gpt-4o-mini',
            provider: 'openai',
            tierModel: 'gpt-4o-mini',
          })),
        } as never,
        {
          getPromptByCode: jest.fn(async (c: string) => `prompt ${c}`),
        } as never,
        link,
        undefined,
        web,
      );
      await svc.start(ME, IDEA);
      const req = ai.requests[ai.requests.length - 1];
      expect(req.pass).toBe('deep');
      expect(req.research_tools.map((t) => t.name)).toEqual(
        expect.arrayContaining([
          'analytics_usage',
          'analytics_language_quality',
          'analytics_ai_spend',
          'manual_search',
          'user_interviews',
          'bug_reports',
          'roadmap_search',
          'ux_friction',
        ]),
      );
      expect(req.roles.web_researcher?.model).toBe('claude-haiku-5-5');
      expect(req.roles.researcher?.system).toContain('outsideFacts');
      expect(req.roles.web_researcher?.task_id).toBe(
        'product-hub-interview-web-researcher',
      );
      expect(req.settings.web_searches).toBe(2);
      expect(String(req.settings.web_note)).toMatch(/never evidence/);
    });

    it('sends no web researcher when the setting is off or no key exists', async () => {
      const svc = new InterviewService(
        store,
        ai,
        pieces,
        { hasToggle: jest.fn(async (u: number) => toggleOn.has(u)) } as never,
        {
          gatewayUrl: () => 'http://be',
          sign: jest.fn(() => 'token'),
        } as never,
        {
          resolve: jest.fn(async () => ({
            model: 'gpt-4o-mini',
            provider: 'openai',
            tierModel: 'gpt-4o-mini',
          })),
        } as never,
        {
          getPromptByCode: jest.fn(async (c: string) => `prompt ${c}`),
        } as never,
        link,
        undefined,
        { target: jest.fn(async () => null) },
      );
      await svc.start(ME, IDEA);
      const req = ai.requests[ai.requests.length - 1];
      expect(req.roles.web_researcher).toBeUndefined();
      expect(req.roles.researcher?.system).not.toContain('outsideFacts');
      expect(req.settings.web_searches).toBeUndefined();
    });
  });

  describe('the grading judge with a fake critic', () => {
    const grade = (runId: string, verdicts: unknown[]) =>
      call('hub_submit_grades', { model: 'fake-critic', verdicts }, runId);

    it('one answer settles two checks, quoted as "Your words, <date>" (chunk 10q)', async () => {
      const svc = make();
      await svc.start(ME, IDEA);
      const runId = lastRun().id;
      await call(
        'hub_ask_question',
        {
          criterionKeys: ['who_it_affects'],
          text: 'Who is it for?',
          why: 'Names the people.',
          format: 'open',
          noOptionsReason: 'Only the owner knows.',
        },
        runId,
      );
      const card = store.questionRows[store.questionRows.length - 1];
      await svc.answer(
        ME,
        IDEA,
        card.id,
        'Night-shift counsellors, and it is nice to have for supervisors',
      );
      const next = lastRun().id;
      const ctx = (await call('hub_interview_context', {}, next)) as {
        sources: { id: string; label: string }[];
      };
      const mine = ctx.sources.find((s) => s.id === `answer:${card.id}`);
      expect(mine?.label).toMatch(
        /^Your words, \d{1,2} \w{3}: your answer to "Who is it for\?"/,
      );
      // The grader reads that one answer against every open check: it settles two.
      const out = await grade(next, [
        {
          criterion: 'who_it_affects',
          verdict: 'met',
          evidence: [
            { source: `answer:${card.id}`, quote: 'Night-shift counsellors' },
          ],
          reason: 'Names them.',
        },
        {
          criterion: 'nice_to_have',
          verdict: 'met',
          evidence: [
            {
              source: `answer:${card.id}`,
              quote: 'nice to have for supervisors',
            },
          ],
          reason: 'Said in passing.',
        },
      ]);
      expect(out).toMatchObject({ recorded: 2, ignored: 0 });
      expect(out.gaps).toEqual(['how_we_know']);
    });

    it('records verified quotes, ignores invented ones, and code locks the case', async () => {
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      let out = await grade(runId, [
        {
          criterion: 'who_it_affects',
          verdict: 'met',
          evidence: [{ source: `idea:${IDEA}`, quote: 'Counsellors in Pune' }],
          reason: 'Names counsellors.',
        },
        {
          criterion: 'how_we_know',
          verdict: 'met',
          evidence: [
            { source: `idea:${IDEA}`, quote: 'a survey of 400 counsellors' },
          ],
          reason: 'Invented.',
        },
      ]);
      expect(out).toMatchObject({ recorded: 1, ignored: 1, state: 'open' });
      expect(out.gaps).toEqual(['how_we_know']);

      // A card waits; then research finds a source and the critic grades it.
      await call(
        'hub_ask_question',
        {
          criterionKeys: ['how_we_know'],
          text: 'Where did you see the ten minutes?',
          why: 'The check needs a source.',
          format: 'open',
        },
        runId,
      );
      await call('code_knowledge', { query: 'scribe' }, runId);
      await call(
        'hub_record_research',
        {
          findings: [
            {
              criterionKey: 'how_we_know',
              text: 'Session notes are retyped from the voice note in the scribe flow.',
              sourceLabel: 'ally-be scribe module',
              sourceRef: 'ally-be/src/scribe',
              outcome: 'answered',
            },
          ],
        },
        runId,
      );
      out = await grade(runId, [
        {
          criterion: 'how_we_know',
          verdict: 'met',
          evidence: [
            {
              source: `research:${runId}:0`,
              quote: 'retyped from the voice note',
            },
            { source: `idea:${IDEA}`, quote: 'Counsellors in Pune' },
          ],
          reason: 'A source shows the retyping.',
        },
      ]);
      expect(out).toMatchObject({ recorded: 1, state: 'locked', gaps: [] });
      expect(casePiece().state).toBe('locked');
      // The interview for the case ends: the waiting card is put away.
      expect(store.questionRows.map((q) => q.status)).toEqual(['withdrawn']);
      expect(
        (
          await call(
            'hub_ask_question',
            { criterionKeys: ['how_we_know'], text: 'x?', why: 'y' },
            runId,
          )
        ).refused,
      ).toBe('piece_locked');
    });

    it('the model never reaches the lock without a quote that checks out', async () => {
      await make().start(ME, IDEA);
      await grade(lastRun().id, [
        {
          criterion: 'who_it_affects',
          verdict: 'met',
          evidence: [],
          reason: 'Trust me.',
        },
        {
          criterion: 'how_we_know',
          verdict: 'met',
          evidence: [{ source: 'idea:other', quote: 'Pune' }],
          reason: '',
        },
      ]);
      expect(w.evidence).toEqual([]);
      expect(casePiece().state).toBe('open');
    });
  });

  describe('research first (rule 4)', () => {
    it('never asks what research answered, except to confirm what it found', async () => {
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      await call('code_knowledge', { query: 'scribe' }, runId);
      await call(
        'hub_record_research',
        {
          findings: [
            {
              criterionKey: 'who_it_affects',
              text: 'Scribe is used by counsellors.',
              sourceLabel: 'catalogue',
              outcome: 'answered',
            },
            {
              criterionKey: 'how_we_know',
              text: 'no source',
              sourceLabel: '',
              outcome: 'answered',
            },
          ],
        },
        runId,
      );
      const ctx = await call('hub_interview_context', {}, runId);
      expect(ctx.researched).toEqual(['who_it_affects']);
      expect(
        (
          await call(
            'hub_ask_question',
            {
              criterionKeys: ['who_it_affects'],
              text: 'Who does it affect?',
              why: 'Names the group.',
            },
            runId,
          )
        ).refused,
      ).toBe('research_answered');
      expect(
        (
          await call(
            'hub_ask_question',
            {
              criterionKeys: ['how_we_know'],
              text: 'How do we know?',
              why: 'Needs a source.',
              researchCheck: { outcome: 'answered' },
            },
            runId,
          )
        ).refused,
      ).toBe('research_answered');
      const ok = await call(
        'hub_ask_question',
        {
          criterionKeys: ['who_it_affects'],
          confirms: true,
          researchNote: 'Scribe is used by counsellors.',
          text: 'Research says counsellors use Scribe: is that who this is for?',
          why: 'The check needs your word on who it affects.',
          format: 'yes_no',
          options: [{ label: 'Yes' }, { label: 'No' }],
        },
        runId,
      );
      expect(ok.ok).toBe(true);
      // Chunk 10q: a confirm card is shown as one ("Yes, that's right" / "Correct it").
      expect(store.questionRows[0]).toMatchObject({
        format: 'confirm',
        researchNote: 'Scribe is used by counsellors.',
      });
    });
  });

  describe('a card out with someone (chunk 07)', () => {
    it("isn't asked of the owner again while it is out, and shows as asked enough", async () => {
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      const first = await call(
        'hub_ask_question',
        {
          criterionKeys: ['who_it_affects'],
          text: 'Who loses the ten minutes?',
          why: 'Names the group.',
        },
        runId,
      );
      expect(first.ok).toBe(true);
      // Passed to someone (NeedsYouService does this): no longer the owner's waiting card.
      Object.assign(store.questionRows[0], {
        status: 'passed',
        holderUserId: OTHER,
      });
      const ctx = await call('hub_interview_context', {}, runId);
      expect(ctx.askedEnough).toContain('who_it_affects');
      expect(
        (
          await call(
            'hub_ask_question',
            {
              criterionKeys: ['who_it_affects'],
              text: 'Which counsellors are affected most?',
              why: 'Names the group.',
            },
            runId,
          )
        ).refused,
      ).toBe('not_a_gap');
      const next = await call(
        'hub_ask_question',
        {
          criterionKeys: ['how_we_know'],
          text: 'Where did you see the ten minutes?',
          why: 'The check needs a source.',
        },
        runId,
      );
      expect(next.ok).toBe(true);
    });
  });

  describe('taking back a check asked twice (chunk 10m)', () => {
    /** Two cards on who_it_affects, both answered, and the judge still finds it unmet. */
    const askTwice = async () => {
      const svc = make();
      await svc.start(ME, IDEA);
      await flush();
      const ask = (text: string) =>
        call(
          'hub_ask_question',
          { criterionKeys: ['who_it_affects'], text, why: 'w' },
          lastRun().id,
        );
      expect((await ask('Which counsellors lose time?')).ok).toBe(true);
      await svc.answer(ME, IDEA, store.questionRows[0].id, 'Pune and Delhi');
      await flush();
      expect((await ask('Which teams have you seen retyping notes?')).ok).toBe(
        true,
      );
      await svc.answer(ME, IDEA, store.questionRows[1].id, 'The night shift');
      await flush();
      // Asked before the take-back (the store's clock is finer than these tests').
      for (const row of store.questionRows)
        row.createdAt = new Date(Date.now() - 60_000);
      return { svc, ask };
    };

    it('lists it as stuck, then takes it back so the interview asks it again', async () => {
      const { svc, ask } = await askTwice();
      const before = await svc.view(ME, IDEA);
      expect(before.stuck).toEqual([
        expect.objectContaining({
          key: 'who_it_affects',
          questionId: store.questionRows[1].id,
        }),
      ]);
      expect(
        (await call('hub_interview_context', {}, lastRun().id)).askedEnough,
      ).toContain('who_it_affects');

      const runsBefore = store.runRows.length;
      const after = await svc.takeBack(
        ME,
        IDEA,
        store.questionRows[1].id,
        'who_it_affects',
      );
      expect(store.takeBackRows).toEqual([
        expect.objectContaining({
          questionId: store.questionRows[1].id,
          criterionKey: 'who_it_affects',
          userId: ME,
        }),
      ]);
      expect(after.stuck).toEqual([]);
      // Its next question comes now, with research first, as Start again.
      expect(store.runRows).toHaveLength(runsBefore + 1);
      expect(lastRun()).toMatchObject({
        pass: 'deep',
        trigger: 'start',
        ideaPieceId: casePiece().id,
      });
      const ctx = await call('hub_interview_context', {}, lastRun().id);
      expect(ctx.askedEnough).not.toContain('who_it_affects');

      // The owner answers it as any question; the limit is unchanged: two more asks, then stuck.
      expect((await ask('Who exactly retypes the notes?')).ok).toBe(true);
      const third = store.questionRows[2];
      expect((await svc.view(ME, IDEA)).current).toMatchObject({
        id: third.id,
        passFirst: false,
      });
      await svc.answer(ME, IDEA, third.id, 'Counsellors on the Pune helpline');
      await flush();
      expect((await ask('Which shift loses the most time?')).ok).toBe(true);
      expect((await svc.view(ME, IDEA)).current?.passFirst).toBe(true);
      await svc.answer(ME, IDEA, store.questionRows[3].id, 'Nights');
      await flush();
      expect((await ask('Anyone else?')).refused).toBe('asked_enough');
      expect((await svc.view(ME, IDEA)).stuck).toEqual([
        expect.objectContaining({
          key: 'who_it_affects',
          questionId: store.questionRows[3].id,
        }),
      ]);
    });

    it("refuses a check that isn't stuck, someone else's idea, and the toggle off", async () => {
      const { svc } = await askTwice();
      const card = store.questionRows[1].id;
      // A check the card doesn't serve, or one not asked enough.
      await expect(
        svc.takeBack(ME, IDEA, card, 'how_we_know'),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        svc.takeBack(ME, IDEA, 'q-none', 'who_it_affects'),
      ).rejects.toBeInstanceOf(ConflictException);
      // Out with someone on a passed card: it isn't stuck, so it can't be taken back.
      store.questionRows[1].status = 'passed';
      await expect(
        svc.takeBack(ME, IDEA, card, 'who_it_affects'),
      ).rejects.toBeInstanceOf(ConflictException);
      store.questionRows[1].status = 'answered';
      toggleOn.add(OTHER);
      await expect(
        svc.takeBack(OTHER, IDEA, card, 'who_it_affects'),
      ).rejects.toBeInstanceOf(NotFoundException);
      toggleOn.clear();
      const runs = store.runRows.length;
      await expect(
        svc.takeBack(ME, IDEA, card, 'who_it_affects'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(store.takeBackRows).toEqual([]);
      expect(store.runRows).toHaveLength(runs);
    });
  });

  describe('restarting failed runs on the tick', () => {
    const fail = async () => {
      ai.run = async (req) => {
        ai.requests.push(req);
        throw new Error('boom');
      };
    };

    it('restarts an idea whose last run failed, with a retry pass, at most twice in a row', async () => {
      await fail();
      await make().start(ME, IDEA);
      await flush();
      await flush();
      expect(lastRun().status).toBe('failed');
      const service = make();
      expect(await service.restartFailedRuns()).toBe(1);
      expect(lastRun().trigger).toBe('retry');
      await flush();
      await flush();
      expect(await service.restartFailedRuns()).toBe(1);
      await flush();
      await flush();
      // Three failed in a row: the tick gives up; Start again on the idea page still works.
      expect(await service.restartFailedRuns()).toBe(0);
      expect(store.runRows).toHaveLength(3);
    });

    it('restarts a run a release cut (still running past the stale limit)', async () => {
      ai.run = () => new Promise(() => undefined);
      await make().start(ME, IDEA);
      lastRun().createdAt = new Date(Date.now() - 60 * 60 * 1000);
      expect(await make().restartFailedRuns()).toBe(1);
      expect(store.runRows.map((r) => r.status)).toEqual(['failed', 'running']);
    });

    it('leaves an idea alone without the toggle', async () => {
      await fail();
      await make().start(ME, IDEA);
      await flush();
      await flush();
      toggleOn = new Set();
      expect(await make().restartFailedRuns()).toBe(0);
      expect(store.runRows).toHaveLength(1);
    });
  });

  describe('state in ally-be (HP4)', () => {
    it('keeps each step log, compacted, so an empty bench can be traced from the run row', async () => {
      ai.run = async (req) => {
        ai.requests.push(req);
        return {
          status: 'finished',
          estimated_cost_usd: 0.0004,
          steps: [
            {
              name: 'questions',
              status: 'done',
              ms: 7200,
              cost_usd: 0.0004,
              log: [
                {
                  status: 'ok',
                  raw: 6,
                  candidates: 0,
                  calls: [{ model: 'gpt-4o-mini', outputTokens: 380 }],
                },
                { status: 'ok', redraft: true, raw: 2, candidates: 2 },
              ],
            },
            {
              name: 'research',
              status: 'done',
              ms: 1,
              cost_usd: 0,
              log: [{ status: 'ok', activity: ['a', 'b', 'c'], recorded: 2 }],
            },
            {
              name: 'ask',
              status: 'nothing',
              ms: 1,
              cost_usd: 0,
              log: [{ refusals: [{ tool: 'hub_ask_question', reason: 'x' }] }],
            },
          ],
        };
      };
      await make().start(ME, IDEA);
      await flush();
      const steps = (lastRun() as unknown as { steps: { log: unknown }[] })
        .steps;
      expect(steps[0].log).toEqual([
        {
          status: 'ok',
          raw: 6,
          candidates: 0,
          calls: [{ model: 'gpt-4o-mini', outputTokens: 380 }],
        },
        { status: 'ok', redraft: true, raw: 2, candidates: 2 },
      ]);
      expect(steps[1].log).toEqual([
        { status: 'ok', activity: 3, recorded: 2 },
      ]);
      expect(steps[2].log).toEqual([
        { refusals: [{ tool: 'hub_ask_question', reason: 'x' }] },
      ]);
    });

    it('a card waits across a restart, and the answer starts a fast pass on the same tables', async () => {
      await make().start(ME, IDEA);
      expect(ai.requests[0]).toMatchObject({
        pass: 'deep',
        cap_usd: INTERVIEW_LIMITS.DEEP_CAP_USD,
      });
      await call(
        'hub_ask_question',
        {
          criterionKeys: ['who_it_affects'],
          text: 'Which counsellors lose the most time?',
          why: 'Names the group.',
        },
        lastRun().id,
      );
      await flush();
      expect(lastRun().status).toBe('finished');

      // ally-be restarts: a new service over the same rows.
      const after = make();
      const view = await after.view(ME, IDEA);
      expect(view.current?.text).toBe('Which counsellors lose the most time?');
      expect(view.current?.checks).toEqual([
        { key: 'who_it_affects', label: 'who it affects' },
      ]);

      const answered = await after.answer(
        ME,
        IDEA,
        view.current!.id,
        'The Pune helpline team.',
      );
      expect(answered.current).toBeNull();
      expect(answered.history[0]).toMatchObject({
        status: 'answered',
        answer: 'The Pune helpline team.',
      });
      // Board J: each card names the pass that asked it, so a sent round can be grouped.
      expect(view.current?.runId).toEqual(expect.any(String));
      expect(answered.history[0].runId).toBe(view.current?.runId);
      expect(ai.requests[1]).toMatchObject({ pass: 'fast' });
      expect(lastRun().trigger).toBe('answer');
      // The answer is now a source the critic may quote.
      const ctx = await call('hub_interview_context', {}, lastRun().id);
      expect((ctx.sources as { id: string }[]).map((s) => s.id)).toContain(
        `answer:${view.current!.id}`,
      );
    });

    it('Not sure and Skip put the card aside, and the agent asks those checks last', async () => {
      const svc = make();
      await svc.start(ME, IDEA);
      await flush();
      const ask = (text: string) =>
        call(
          'hub_ask_question',
          { criterionKeys: ['who_it_affects'], text, why: 'w' },
          lastRun().id,
        );
      await ask('Which counsellors lose time?');
      await svc.notSure(ME, IDEA, store.questionRows[0].id, 'Maybe Pune');
      await flush();
      await ask('Which teams have you seen retyping notes last week?');
      await svc.skip(ME, IDEA, store.questionRows[1].id);
      await flush();
      expect(store.questionRows.map((q) => [q.status, q.answer])).toEqual([
        ['not_sure', 'Maybe Pune'],
        ['skipped', null],
      ]);
      const ctx = await call('hub_interview_context', {}, lastRun().id);
      expect(Object.keys(ctx.setAside as object)).toEqual(['who_it_affects']);
      expect(ctx.askedEnough).toEqual(['who_it_affects']);
      // Asked twice: no third card on it (it waits for a person to pass it on, chunk 07); a stale
      // card can't be answered twice.
      expect((await ask('Who else loses time on notes?')).refused).toBe(
        'asked_enough',
      );
      await expect(
        svc.answer(ME, IDEA, store.questionRows[0].id, 'x'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('one writer per idea; a run that died stops holding it after 15 minutes', async () => {
      ai.script = () => new Promise(() => undefined); // never answers
      const svc = make();
      await svc.start(ME, IDEA);
      await expect(svc.start(ME, IDEA)).rejects.toThrow('already working');
      store.runRows[0].createdAt = new Date(
        Date.now() - INTERVIEW_LIMITS.STALE_RUN_MS - 1000,
      );
      await svc.start(ME, IDEA);
      expect(store.runRows.map((r) => r.status)).toEqual(['failed', 'running']);
    });

    it("stops at the day's cap, and keeps the answer", async () => {
      store.runRows.push({
        ...(await (async () => ({}))()),
        id: 'old',
        ideaId: 'elsewhere',
        ideaPieceId: 'x',
        pass: 'deep',
        trigger: 'start',
        status: 'finished',
        startedByUserId: ME,
        capUsd: 0.3,
        costUsd: INTERVIEW_LIMITS.DAILY_CAP_USD - 0.05,
        outcome: null,
        error: null,
        createdAt: new Date(),
        finishedAt: new Date(),
        research: [],
        toolCalls: [],
      } as never);
      await expect(make().start(ME, IDEA)).rejects.toThrow('budget is spent');
      expect(ai.requests).toEqual([]);
    });

    it('only the owner reaches an idea', async () => {
      await expect(make().view(OTHER, IDEA)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(make().start(OTHER, IDEA)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('sends the critic on a different model from the drafter (12-17: by model, any provider)', async () => {
      await make().start(ME, IDEA);
      const req = ai.requests[0];
      expect(req.roles.questions.model).toBe('gemini-3-flash-preview');
      expect(req.roles.critic.model).toBe('gemini-2.5-flash');
      expect(req.settings.critic_independence).toBe('model');
      expect(req.prices['gemini-2.5-flash']).toBeDefined();
    });
  });

  describe('Strategy fit and PRD (chunk 09)', () => {
    const DECIDED = '11111111-1111-4111-8111-111111111111';
    const HYPO = '22222222-2222-4222-8222-222222222222';
    const piece = (id: string) => w.ideaPieces.find((p) => p.pieceId === id)!;
    const lockCase = () => {
      casePiece().state = 'locked';
    };
    const hang = () => {
      ai.script = () => new Promise(() => undefined);
    };

    beforeEach(async () => {
      w.pieces.push(
        {
          id: 'p-strategy',
          key: 'strategy_fit',
          name: 'Strategy fit',
          agent: 'strategy',
          position: 2,
        },
        { id: 'p-prd', key: 'prd', name: 'PRD', agent: 'prd', position: 3 },
      );
      w.sets.push(
        {
          id: 's-strategy-1',
          pieceId: 'p-strategy',
          version: 1,
          isCurrent: true,
        },
        { id: 's-prd-1', pieceId: 'p-prd', version: 1, isCurrent: true },
      );
      w.criteria.push(
        crit('s-strategy-1', 'names_bet', 'answer_and_source'),
        {
          ...crit('s-strategy-1', 'wont_do_check', 'source'),
          answeredBy: 'expertise',
        },
        {
          ...crit('s-prd-1', 'user_story', 'answer'),
          answeredBy: 'piece_expertise',
        },
      );
      w.matrix!.cells.push(
        { typeId: 't-feature', pieceId: 'p-strategy', requirement: 'required' },
        { typeId: 't-feature', pieceId: 'p-prd', requirement: 'required' },
      );
      // Pin again with the four pieces.
      w.ideaPieces = [];
      await pieces.pin(ME, IDEA);
      link.statementsList = [
        {
          id: DECIDED,
          section: "Won't do",
          status: 'decided',
          statement:
            'We will not build note-taking features for counsellors this year.',
        },
        {
          id: HYPO,
          section: 'Bets',
          status: 'hypothesis',
          statement: 'Counsellors value speed over depth.',
        },
      ];
      link.ownerId = OTHER;
      toggleOn.add(OTHER);
    });

    it('nothing starts on Strategy fit or the PRD until the case locks; then the next starts deep', async () => {
      ai.script = async (req) => {
        if (req.settings.agent === 'idea') lockCase();
      };
      await make().start(ME, IDEA);
      expect(store.runRows[0].ideaPieceId).toBe(casePiece().id);
      expect(ai.requests[0].settings).toMatchObject({
        agent: 'idea',
        usage_task: 'product_hub_interview',
      });
      // Chunk 10q: the case's run reads the strategy (to propose the bet), never files conflicts.
      expect(ai.requests[0].research_tools.map((t) => t.name)).toContain(
        'hub_strategy_overview',
      );
      expect(ai.requests[0].research_tools.map((t) => t.name)).not.toContain(
        'hub_flag_strategy_conflict',
      );
      await flush();
      await flush();
      // The case locked during its run: Strategy fit (Settings order) starts with a deep pass.
      expect(store.runRows).toHaveLength(2);
      expect(store.runRows[1]).toMatchObject({
        ideaPieceId: piece('p-strategy').id,
        pass: 'deep',
      });
      expect(ai.requests[1].settings).toMatchObject({
        agent: 'strategy',
        usage_task: 'product_hub_strategy_fit',
      });
      expect(ai.requests[1].research_tools[0].name).toBe(
        'hub_strategy_statements',
      );
      await flush();
      // Strategy fit still has open checks: it doesn't chain to the PRD by itself.
      expect(store.runRows).toHaveLength(2);
    });

    it('the Opportunity case is first and its tools refuse the strategy ones', async () => {
      hang();
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      // Chunk 10q: it may read the strategy (to propose the bet), never file a conflict.
      expect((await call('hub_strategy_statements', {}, runId)).ok).toBe(true);
      expect(
        (
          await call(
            'hub_flag_strategy_conflict',
            { criterionKey: 'how_we_know', elementId: DECIDED, reason: 'r' },
            runId,
          )
        ).refused,
      ).toBe('not_strategy_fit');
    });

    it('a decided statement files a card and holds the check; a hypothesis is refused', async () => {
      lockCase();
      hang();
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      expect(lastRun().ideaPieceId).toBe(piece('p-strategy').id);

      const read = await call('hub_strategy_statements', {}, runId);
      expect(
        (read.statements as { status: string }[]).map((s) => s.status),
      ).toEqual(['decided', 'hypothesis']);

      const flag = (elementId: string, criterionKey = 'wont_do_check') =>
        call(
          'hub_flag_strategy_conflict',
          {
            criterionKey,
            elementId,
            reason: 'The idea is a note-taking feature.',
          },
          runId,
        );
      expect((await flag(HYPO)).refused).toBe('not_decided');
      expect((await flag('not-a-statement')).refused).toBe(
        'statement_not_found',
      );
      expect((await flag(DECIDED, 'no_such_check')).refused).toBe(
        'unknown_check',
      );
      expect(await flag(DECIDED)).toMatchObject({ ok: true, filed: true });
      expect((await flag(DECIDED)).refused).toBe('already_raised');

      expect(link.cards).toHaveLength(1);
      expect(link.cards[0]).toMatchObject({
        ideaTitle: 'Faster session notes',
        elementId: DECIDED,
      });
      const [c] = await store.conflicts(IDEA);
      expect(c).toMatchObject({
        status: 'open',
        strategyQuestionId: link.cards[0].id,
        strategyOwnerUserId: OTHER,
      });
      // The page says who it waits on, by id too (so it can tell when that's the reader).
      expect((await make().view(ME, IDEA)).conflicts).toEqual([
        expect.objectContaining({ status: 'open', strategyOwnerUserId: OTHER }),
      ]);

      // Held: not asked of the idea's owner, and the critic can't meet it.
      const ctx = await call('hub_interview_context', {}, runId);
      expect(ctx.askedEnough).toContain('wont_do_check');
      expect(
        (
          await call(
            'hub_ask_question',
            {
              criterionKeys: ['wont_do_check'],
              text: 'Does this go against what we said we would not do?',
              why: 'The strategy check needs it.',
              format: 'open',
            },
            runId,
          )
        ).refused,
      ).toBeTruthy();
      await call(
        'hub_submit_grades',
        {
          model: 'fake-critic',
          verdicts: [
            {
              criterion: 'wont_do_check',
              verdict: 'met',
              evidence: [
                { source: `idea:${IDEA}`, quote: 'Counsellors in Pune' },
              ],
              reason: 'Fine.',
            },
          ],
        },
        runId,
      );
      const view = (await pieces.view(ME, IDEA)) as unknown as {
        pieces: { id: string; criteria: { key: string; verdict: string }[] }[];
      };
      const sp = view.pieces.find((p) => p.id === piece('p-strategy').id)!;
      expect(
        sp.criteria.find((x) => x.key === 'wont_do_check')!.verdict,
      ).not.toBe('met');
    });

    it("the strategy owner's answer comes back as a source and starts a quick pass", async () => {
      lockCase();
      hang();
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      await call(
        'hub_flag_strategy_conflict',
        {
          criterionKey: 'wont_do_check',
          elementId: DECIDED,
          reason: 'Note-taking.',
        },
        runId,
      );
      // Nothing yet: the card waits on the bench.
      expect(await make().syncConflicts(store.ideas.get(IDEA)!)).toBe(0);
      lastRun().status = 'finished';
      link.outcomes.set(link.cards[0].id, {
        status: 'answered',
        answer: 'Make an exception for this idea',
        answerId: 'a-1',
        at: new Date(),
      });
      ai.script = async () => undefined;
      expect(await make().syncConflicts(store.ideas.get(IDEA)!)).toBe(1);
      const [c] = await store.conflicts(IDEA);
      expect(c).toMatchObject({
        status: 'answered',
        answer: 'Make an exception for this idea',
      });
      expect(lastRun()).toMatchObject({
        ideaPieceId: piece('p-strategy').id,
        pass: 'fast',
        trigger: 'answer',
      });
      hang();
      await make()
        .start(ME, IDEA)
        .catch(() => undefined);
      const ctx = JSON.stringify(
        await call('hub_interview_context', {}, lastRun().id),
      );
      expect(ctx).toContain(`strategy_answer:${c.id}`);
      expect(ctx).toContain('Make an exception for this idea');
      // Released: the check is no longer held.
      expect(
        (JSON.parse(ctx) as { askedEnough: string[] }).askedEnough,
      ).not.toContain('wont_do_check');
    });

    it("the strategy owner's Not sure keeps the check waiting; only a decision frees it", async () => {
      lockCase();
      hang();
      await make().start(ME, IDEA);
      await call(
        'hub_flag_strategy_conflict',
        {
          criterionKey: 'wont_do_check',
          elementId: DECIDED,
          reason: 'Note-taking.',
        },
        lastRun().id,
      );
      link.outcomes.set(link.cards[0].id, {
        status: 'not_sure',
        answer: null,
        answerId: null,
        at: new Date(),
      });
      lastRun().status = 'finished';
      hang();
      expect(await make().syncConflicts(store.ideas.get(IDEA)!)).toBe(1);
      expect((await store.conflicts(IDEA))[0].status).toBe('not_sure');
      const ctx = await call('hub_interview_context', {}, lastRun().id);
      expect(ctx.askedEnough).toContain('wont_do_check');
    });

    it('an owner without the Hub toggle gets no card; the check still waits', async () => {
      toggleOn.delete(OTHER);
      lockCase();
      hang();
      await make().start(ME, IDEA);
      const out = await call(
        'hub_flag_strategy_conflict',
        {
          criterionKey: 'wont_do_check',
          elementId: DECIDED,
          reason: 'Note-taking.',
        },
        lastRun().id,
      );
      expect(out).toMatchObject({ ok: true, filed: false });
      expect(link.cards).toEqual([]);
      const [c] = await store.conflicts(IDEA);
      expect(c.status).toBe('not_filed');
      const ctx = await call('hub_interview_context', {}, lastRun().id);
      expect(ctx.askedEnough).toContain('wont_do_check');
      // And the sync tick does nothing for an idea whose owner lost the toggle.
      toggleOn.delete(ME);
      expect(await make().syncAllConflicts()).toBe(0);
    });

    it('raises at most two conflicts a run', async () => {
      for (let i = 3; i <= 5; i += 1) {
        link.statementsList.push({
          id: `${i}${i}${i}${i}${i}${i}${i}${i}-${i}${i}${i}${i}-4${i}${i}${i}-8${i}${i}${i}-${String(i).repeat(12)}`,
          section: "Won't do",
          status: 'decided',
          statement: `Statement ${i}`,
        });
      }
      lockCase();
      hang();
      await make().start(ME, IDEA);
      const ids = link.statementsList
        .filter((s) => s.status === 'decided')
        .map((s) => s.id);
      const outs: Record<string, unknown>[] = [];
      for (const elementId of ids.slice(0, 3)) {
        outs.push(
          await call(
            'hub_flag_strategy_conflict',
            { criterionKey: 'wont_do_check', elementId, reason: 'r' },
            lastRun().id,
          ),
        );
      }
      expect(outs.map((o) => o.refused ?? o.filed)).toEqual([
        true,
        true,
        'too_many_conflicts',
      ]);
      expect(INTERVIEW_LIMITS.CONFLICTS_PER_RUN).toBe(2);
    });

    it('the PRD reads the locked case and Strategy fit, and has no strategy tools', async () => {
      lockCase();
      piece('p-strategy').state = 'locked';
      hang();
      await make().start(ME, IDEA);
      expect(lastRun().ideaPieceId).toBe(piece('p-prd').id);
      const req = ai.requests[ai.requests.length - 1];
      expect(req.settings).toMatchObject({
        agent: 'prd',
        usage_task: 'product_hub_prd',
      });
      expect(req.research_tools.map((t) => t.name)).not.toContain(
        'hub_strategy_statements',
      );
      const ctx = await call('hub_interview_context', {}, lastRun().id);
      expect(
        (ctx.builtOn as { piece: string }[]).map((b) => b.piece).sort(),
      ).toEqual(['Opportunity case', 'Strategy fit']);
      expect(
        (await call('hub_strategy_statements', {}, lastRun().id)).refused,
      ).toBe('not_strategy_fit');
    });

    it('with the toggle off nothing starts on any piece', async () => {
      lockCase();
      toggleOn.clear();
      await expect(make().start(ME, IDEA)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(await make().syncAllConflicts()).toBe(0);
      expect(store.runRows).toEqual([]);
      expect(link.cards).toEqual([]);
    });
  });

  describe('with the toggle off', () => {
    it('starts no run and calls no model', async () => {
      toggleOn.clear();
      await expect(make().start(ME, IDEA)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await make().startIfReady(ME, IDEA);
      expect(store.runRows).toEqual([]);
      expect(ai.requests).toEqual([]);
    });

    it('an answer is kept but starts no run', async () => {
      await store.insertQuestion({
        ideaId: IDEA,
        ideaPieceId: casePiece().id,
        runId: 'r',
        criterionKeys: ['who_it_affects'],
        text: 'q?',
        why: 'w',
        researchNote: null,
        format: 'open',
        options: [],
      });
      toggleOn.clear();
      await make().answer(ME, IDEA, store.questionRows[0].id, 'words');
      expect(store.runRows).toEqual([]);
      expect(ai.requests).toEqual([]);
    });
  });
  describe('answer first, ask least (chunk 10q)', () => {
    const CATALOG = {
      roles: ['Counselor', 'Helpline supervisor', 'Admin'],
      orgTypes: ['Crisis line', 'Counselling'],
      bets: [{ text: 'Make authoring fast', decided: true }],
    };
    const finding = (
      key: string,
      text: string,
      confidence: number,
      outcome: 'answered' | 'partly' = 'partly',
    ): ResearchFinding => ({
      id: `${lastRun().id}:${lastRun().research.length}`,
      criterionKey: key,
      text,
      sourceLabel: 'Analytics usage',
      sourceRef: 'analytics:usage:90d',
      outcome,
      confidence,
      ideaPieceId: casePiece().id,
    });

    beforeEach(() => {
      // The same gateway, with the catalog and strategy reads.
      tools = new InterviewGatewayTools(
        { register: (a: AgentGatewayAgent) => (agent = a) } as never,
        store,
        pieces,
        {
          knowledge: jest.fn(async () => ({ ok: true, hits: [] })),
          searchCode: jest.fn(async () => ({ ok: true, results: [] })),
          wikiSearch: jest.fn(async () => ({ ok: true, results: [] })),
        } as never,
        { hasToggle: jest.fn(async (u: number) => toggleOn.has(u)) } as never,
        link,
        undefined,
        undefined,
        {
          optionCatalog: jest.fn(async () => CATALOG),
          catalog: jest.fn(async () => ({
            roles: [{ name: 'Counselor', people: 10 }],
            orgTypes: [{ name: 'Crisis line', targetOrgs: 4 }],
          })),
          promptEdits: jest.fn(async () => ({
            days: 90,
            areas: [
              { area: 'Helpline', prompts: 4, edits: 9, editors: 2 },
              { area: 'Product Hub', prompts: 14, edits: 0, editors: 0 },
            ],
            roles: [{ role: 'Platform admin', editors: 2 }],
          })),
          strategyOverview: jest.fn(async () => ({
            ok: true,
            summary: '',
            bets: [],
            wontDo: [],
            whoWeServe: [],
            measures: [],
            strategyGoals: [],
            productGoals: [],
            goalImpact: [],
          })),
        } as never,
      );
      tools.onModuleInit();
    });

    it('reads Skills Store edits as counts by area and role, a source findings can cite', async () => {
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      const out = (await call('hub_skills_store_edits', {}, runId)) as {
        items: { title: string; text: string; sourceRef: string }[];
      };
      expect(out.items[0]).toMatchObject({
        title: 'Skills Store edits, last 90 days',
        sourceRef: 'analytics:prompt-edits last 90 days',
      });
      expect(out.items[0].text).toContain(
        'Helpline: 9 edits to 4 prompts by 2 people',
      );
      expect(out.items[1].text).toContain('Platform admin (2)');
      const recorded = await call(
        'hub_record_research',
        {
          findings: [
            {
              criterionKey: 'who_it_affects',
              text: 'Prompt editors hold the Platform admin role.',
              sourceLabel: 'Skills Store editors by role',
              outcome: 'answered',
              confidence: 0.9,
            },
          ],
        },
        runId,
      );
      expect(recorded.dropped).toBe(0);
    });

    it('names Gemini on every role, and keeps the critic on another Gemini model', async () => {
      const resolve = jest.fn(async ({ model }: { model?: string }) => ({
        model: model!,
        provider: 'gemini',
        tierModel: 'gemini-2.5-flash',
      }));
      const svc = new InterviewService(
        store,
        ai,
        pieces,
        { hasToggle: jest.fn(async () => true) } as never,
        { gatewayUrl: () => 'u', sign: jest.fn(() => 't') } as never,
        { resolve } as never,
        { getPromptByCode: jest.fn(async (c: string) => `p ${c}`) } as never,
        link,
      );
      await svc.start(ME, IDEA);
      const req = ai.requests[0];
      expect(req.roles.questions.model).toBe('gemini-3-flash-preview');
      expect(req.roles.researcher.model).toBe('gemini-3-flash-preview');
      expect(req.roles.critic.model).toBe('gemini-2.5-flash');
      expect(req.settings).toMatchObject({
        writer_provider: null,
        critic_independence: 'model',
        research_every_pass: true,
        precheck_owner_only_below: 1.01,
        batch_questions: 3,
      });
      expect(
        resolve.mock.calls.every(([o]) => String(o.model).startsWith('gemini')),
      ).toBe(true);
    });

    it('a card without options or a reason is refused; the system fills a check it lists', async () => {
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      const refused = await call(
        'hub_ask_question',
        {
          criterionKeys: ['how_we_know'],
          text: 'Where did you see the ten minutes?',
          why: 'Needs a source.',
          noOptionsReason: '',
          options: [],
        },
        runId,
      );
      expect(refused.refused).toBe('needs_options');
      // who_it_affects: Ally's roles and org types, the closest to the idea recommended.
      const ok = await call(
        'hub_ask_question',
        {
          criterionKeys: ['who_it_affects'],
          text: 'Who loses the time?',
          why: 'Names the group.',
          options: [],
        },
        runId,
      );
      expect(ok).toMatchObject({ ok: true, format: 'pick_several' });
      const card = store.questionRows[0];
      expect(card.multi).toBe(true);
      expect(card.options.map((o) => o.label)).toContain('Counselor');
      expect(card.options.filter((o) => o.recommended)).toHaveLength(1);
      expect(card.options.find((o) => o.recommended)).toMatchObject({
        reason: expect.any(String),
        sources: expect.any(Array),
      });
    });

    it("keeps the drafter's options, one recommended with its reason and sources", async () => {
      await make().start(ME, IDEA);
      const ok = await call(
        'hub_ask_question',
        {
          criterionKeys: ['how_we_know'],
          text: 'Where did the ten minutes come from?',
          why: 'Needs a source.',
          format: 'pick_one',
          options: [
            { label: 'Session timing analytics', description: 'Measured' },
            {
              label: 'What counsellors told me',
              recommended: true,
              reason: 'Your idea says counsellors lose ten minutes.',
              sources: ['Your idea'],
            },
            { label: 'What counsellors told me' },
          ],
        },
        lastRun().id,
      );
      expect(ok.format).toBe('pick_one');
      expect(store.questionRows[0].options).toEqual([
        { label: 'Session timing analytics', description: 'Measured' },
        {
          label: 'What counsellors told me',
          recommended: true,
          reason: 'Your idea says counsellors lose ten minutes.',
          // Nobody wrote that in the idea, so it can't be shown as theirs (12-23).
          sources: [],
        },
      ]);
    });

    it('a round holds several cards, one per check; a new run waits for the round', async () => {
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      const ask = (keys: string[], text: string, rid = runId) =>
        call(
          'hub_ask_question',
          {
            criterionKeys: keys,
            text,
            why: 'w',
            options: [{ label: 'A' }, { label: 'B' }],
          },
          rid,
        );
      expect((await ask(['who_it_affects'], 'Who loses time?')).ok).toBe(true);
      expect((await ask(['how_we_know'], 'How do we know?')).ok).toBe(true);
      expect((await ask(['who_it_affects'], 'Which team?')).refused).toBe(
        'check_waiting',
      );
      const view = await make().view(ME, IDEA);
      expect(view.batch.map((q) => q.text)).toEqual([
        'Who loses time?',
        'How do we know?',
      ]);
      expect(view.checks).toMatchObject({ total: 2, settled: 0, needYou: 2 });
      // One answered while the other waits: kept, and nothing runs until the round is done.
      const runs = store.runRows.length;
      await make().answer(ME, IDEA, store.questionRows[0].id, 'A', {
        via: 'option',
        ms: 4000,
      });
      expect(store.runRows.length).toBe(runs);
      expect(store.questionRows[0]).toMatchObject({
        answerVia: 'option',
        answerMs: 4000,
      });
    });

    it('"Send N answers" keeps each answer with how it was given, then runs one pass', async () => {
      await make().start(ME, IDEA);
      const runId = lastRun().id;
      for (const [k, t] of [
        ['who_it_affects', 'Who loses time?'],
        ['how_we_know', 'How do we know?'],
      ])
        await call(
          'hub_ask_question',
          {
            criterionKeys: [k],
            text: t,
            why: 'w',
            options: [{ label: 'A' }, { label: 'B' }],
          },
          runId,
        );
      await flush();
      const before = ai.requests.length;
      const view = await make().answerMany(ME, IDEA, [
        {
          questionId: store.questionRows[0].id,
          answer: 'Counselor',
          via: 'option',
          ms: 3000,
        },
        {
          questionId: store.questionRows[1].id,
          answer: 'Our session logs',
          via: 'bogus',
          ms: 99_999_999,
        },
      ]);
      expect(store.questionRows.map((q) => [q.answerVia, q.answerMs])).toEqual([
        ['option', 3000],
        // An unknown way reads as own words; the time is capped at 30 minutes.
        ['own_words', 30 * 60 * 1000],
      ]);
      expect(ai.requests.length).toBe(before + 1);
      expect(ai.requests[before].pass).toBe('fast');
      expect(view.metrics).toMatchObject({
        questionsAsked: 2,
        answered: 2,
        oneTap: 1,
        oneTapShare: 0.5,
        withOptionsShare: 1,
      });
    });

    it('a likely finding becomes a confirm card; a question on that check is refused', async () => {
      await make().start(ME, IDEA);
      lastRun().research.push(
        finding('who_it_affects', 'Counsellors in Pune use Scribe daily.', 0.7),
      );
      const ctx = await call('hub_interview_context', {}, lastRun().id);
      expect(ctx.plan).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: 'who_it_affects',
            decision: 'confirm',
            confidence: 0.7,
          }),
          expect.objectContaining({ key: 'how_we_know', decision: 'ask' }),
        ]),
      );
      expect(
        (
          await call(
            'hub_ask_question',
            {
              criterionKeys: ['who_it_affects'],
              text: 'Who loses time?',
              why: 'w',
              options: [{ label: 'A' }, { label: 'B' }],
            },
            lastRun().id,
          )
        ).refused,
      ).toBe('research_answered');
      const ok = await call(
        'hub_ask_question',
        {
          criterionKeys: ['who_it_affects'],
          confirms: true,
          text: 'Is this who it affects?',
          why: 'Your word on who it affects.',
        },
        lastRun().id,
      );
      expect(ok).toMatchObject({ ok: true, format: 'confirm' });
      expect(store.questionRows[0]).toMatchObject({
        format: 'confirm',
        researchNote: 'Counsellors in Pune use Scribe daily.',
        sources: ['Analytics'],
      });
      // Its answer (one tap on "Yes, that's right") is the owner's word.
      await make().answer(
        ME,
        IDEA,
        store.questionRows[0].id,
        'Counsellors in Pune use Scribe daily.',
        { via: 'confirm' },
      );
      expect(store.questionRows[0].answerVia).toBe('confirm');
    });

    it('below the confirm bar, research proposes nothing: the check is asked', async () => {
      await make().start(ME, IDEA);
      lastRun().research.push(finding('who_it_affects', 'Maybe teams.', 0.3));
      const ctx = await call('hub_interview_context', {}, lastRun().id);
      expect(
        (ctx.plan as { key: string; decision: string }[]).find(
          (s) => s.key === 'who_it_affects',
        )?.decision,
      ).toBe('ask');
    });

    it('research alone settles a source check only at the settle bar', async () => {
      w.criteria = w.criteria.map((c) =>
        c.key === 'how_we_know' ? { ...c, evidenceRule: 'source' } : c,
      );
      await make().start(ME, IDEA);
      const run = lastRun();
      await call('code_knowledge', { query: 'x' }, run.id);
      run.research.push(
        finding(
          'how_we_know',
          'Median note time is ten minutes a session.',
          0.6,
          'answered',
        ),
      );
      const grade = () =>
        call(
          'hub_submit_grades',
          {
            model: 'fake-critic',
            verdicts: [
              {
                criterion: 'how_we_know',
                verdict: 'met',
                evidence: [
                  {
                    source: `research:${run.research[0].id}`,
                    quote: 'Median note time is ten minutes a session.',
                  },
                ],
                reason: 'r',
              },
            ],
          },
          run.id,
        );
      let out = await grade();
      expect(out.gaps).toContain('how_we_know');
      run.research[0].confidence = 0.9;
      out = await grade();
      expect(out.gaps).not.toContain('how_we_know');
    });

    it('"Not quite" withdraws a settled check and holds it until a newer answer', async () => {
      await make().start(ME, IDEA);
      const run = lastRun();
      await call(
        'hub_submit_grades',
        {
          model: 'fake-critic',
          verdicts: [
            {
              criterion: 'who_it_affects',
              verdict: 'met',
              evidence: [
                { source: `idea:${IDEA}`, quote: 'Counsellors in Pune' },
              ],
              reason: 'r',
            },
          ],
        },
        run.id,
      );
      let view = await make().view(ME, IDEA);
      const row = view.checks.rows.find((r) => r.key === 'who_it_affects')!;
      expect(row).toMatchObject({
        status: 'settled',
        chips: ['Your idea'],
        canReopen: true,
      });
      await flush();
      view = await make().notQuite(ME, IDEA, casePiece().id, 'who_it_affects');
      expect(store.reopenRows).toHaveLength(1);
      expect(
        view.checks.rows.find((r) => r.key === 'who_it_affects')!.status,
      ).not.toBe('settled');
      // The judge can't settle it again from the idea's words alone.
      const again = await call(
        'hub_submit_grades',
        {
          model: 'fake-critic',
          verdicts: [
            {
              criterion: 'who_it_affects',
              verdict: 'met',
              evidence: [
                { source: `idea:${IDEA}`, quote: 'Counsellors in Pune' },
              ],
              reason: 'r',
            },
          ],
        },
        lastRun().id,
      );
      expect(again.gaps).toContain('who_it_affects');
      // Someone else's idea, or the toggle off: refused.
      toggleOn.delete(ME);
      await expect(
        make().notQuite(ME, IDEA, casePiece().id, 'who_it_affects'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});

describe('interview rules', () => {
  const q = (o: Partial<QuestionRow>): QuestionRow =>
    ({
      id: 'q1',
      criterionKeys: ['a'],
      text: 'Which teams lose time on notes?',
      status: 'answered',
      answer: 'Pune',
      createdAt: new Date('2026-12-01'),
      answeredAt: new Date('2026-12-01'),
      ...o,
    }) as QuestionRow;

  it('builds sources with stable ids from Hub rows only', () => {
    const sources = buildSources({
      idea: { id: 'i', title: 'T', words: 'W' },
      linked: [{ id: 'l', title: 'L', words: 'LW' }],
      questions: [q({}), q({ id: 'q2', status: 'skipped', answer: null })],
      research: [
        {
          id: 'r:0',
          criterionKey: 'a',
          text: 'R',
          sourceLabel: 'S',
          sourceRef: null,
          outcome: 'partly',
        },
      ],
    });
    expect(sources.map((s) => [s.id, s.kind])).toEqual([
      ['idea:i', 'answer'],
      ['linked:l', 'source'],
      ['answer:q1', 'answer'],
      ['research:r:0', 'source'],
    ]);
  });

  it('checks a card: a real gap, words and why, not asked before, a valid format', () => {
    expect(
      checkQuestion({ criterionKeys: ['z'], text: 't', why: 'w' }, ['a'], [])
        .ok,
    ).toBe(false);
    expect(
      checkQuestion({ criterionKeys: ['a'], text: '', why: 'w' }, ['a'], []),
    ).toEqual({
      ok: false,
      refused: 'needs_text_and_why',
    });
    expect(
      checkQuestion(
        {
          criterionKeys: ['a'],
          text: 'Which teams lose time on notes today?',
          why: 'w',
        },
        ['a'],
        [q({})],
      ),
    ).toMatchObject({ ok: false, refused: 'asked_before' });
    const bad = checkQuestion(
      {
        criterionKeys: ['a', 'zz'],
        text: 'Rank?',
        why: 'w',
        format: 'rank',
        options: [{ label: 'x' }],
      },
      ['a'],
      [],
    );
    expect(bad).toMatchObject({
      ok: true,
      question: { format: 'open', options: [], criterionKeys: ['a'] },
    });
    expect(
      checkQuestion(
        { criterionKeys: ['a'], text: 't?', why: 'w', confirms: true },
        ['a'],
        [],
        ['a'],
      ),
    ).toEqual({ ok: false, refused: 'confirm_needs_finding' });
    expect(
      checkQuestion(
        { criterionKeys: ['a'], text: 'Who? And when?', why: 'w' },
        ['a'],
        [],
      ),
    ).toEqual({ ok: false, refused: 'two_questions' });
    // A confirm card on a check research didn't answer is asked as a plain open question: no
    // invented finding, no options, and the check is still asked (12-11 dead end).
    const demoted = checkQuestion(
      {
        criterionKeys: ['a'],
        text: 't?',
        why: 'w',
        confirms: true,
        researchNote: 'We found…',
        format: 'confirm',
        options: [{ label: 'Yes' }, { label: 'No' }],
      },
      ['a'],
      [],
      [],
    );
    expect(demoted).toMatchObject({
      ok: true,
      question: {
        criterionKeys: ['a'],
        researchNote: null,
        format: 'open',
        options: [],
      },
    });
    expect(
      (demoted as { question: { confirms?: boolean } }).question.confirms,
    ).toBeUndefined();
    // Two cards on a check are enough; a withdrawn one doesn't count.
    const two = [
      q({ id: 'q1' }),
      q({ id: 'q2', text: 'Something else entirely?' }),
    ];
    expect(
      checkQuestion(
        { criterionKeys: ['a'], text: 'A third angle on it?', why: 'w' },
        ['a'],
        two,
      ),
    ).toMatchObject({ ok: false, refused: 'asked_enough' });
    expect(
      checkQuestion(
        { criterionKeys: ['a'], text: 'A third angle on it?', why: 'w' },
        ['a'],
        [two[0], { ...two[1], status: 'withdrawn' as const }],
      ).ok,
    ).toBe(true);
  });

  it('keeps only findings with a known check and a source a lookup returned (rule 5)', () => {
    const out = cleanFindings(
      'run',
      2,
      [
        {
          criterionKey: 'a',
          text: 'the hit says this',
          sourceLabel: 'src/x',
          sourceRef: 'ally-be/src/x.ts',
          outcome: 'answered',
        },
        { criterionKey: 'a', text: 't', sourceLabel: '' },
        { criterionKey: 'nope', text: 't', sourceLabel: 'src/x' },
        // No lookup returned this source: invented, dropped.
        { criterionKey: 'a', text: 't', sourceLabel: 'product catalogue' },
      ],
      ['a'],
      [{ source: 'ally-be/src/x.ts', text: 'the hit says t' }],
    );
    expect(out.kept.map((f) => [f.id, f.outcome])).toEqual([
      ['run:2', 'answered'],
    ]);
    expect(out.dropped).toBe(3);
    // "Answered" needs the lookup's own words; a claim the hit doesn't make is only context.
    const over = cleanFindings(
      'run',
      0,
      [
        {
          criterionKey: 'a',
          text: 'Learners skip notes because they take fifteen minutes',
          sourceLabel: 'src/x',
          outcome: 'answered',
        },
      ],
      ['a'],
      [
        {
          source: 'src/x',
          text: 'Notes are written by learners after a roleplay.',
        },
      ],
    );
    expect(over.kept.map((f) => f.outcome)).toEqual(['partly']);
    expect(researchedKeys(out.kept)).toEqual(['a']);
  });

  it('remembers what was put aside', () => {
    const now = new Date('2026-12-03');
    expect(
      setAside([q({ status: 'not_sure' }), q({ criterionKeys: ['b'] })], now),
    ).toEqual({ a: 2 });
  });

  describe('taking a check back (chunk 10m)', () => {
    const at = (d: string) => new Date(d);
    const two = [
      q({ id: 'q1', ideaPieceId: 'p1', createdAt: at('2026-12-01') }),
      q({ id: 'q2', ideaPieceId: 'p1', createdAt: at('2026-12-02') }),
    ];

    it("keeps each check's latest take-back on its own piece", () => {
      expect(
        takenBackSince(
          [
            { ideaPieceId: 'p1', criterionKey: 'a', at: '2026-12-03' },
            { ideaPieceId: 'p1', criterionKey: 'a', at: '2026-12-05' },
            { ideaPieceId: 'p1', criterionKey: 'a', at: '2026-12-04' },
            { ideaPieceId: 'p2', criterionKey: 'b', at: '2026-12-06' },
            { ideaPieceId: 'p1', criterionKey: '', at: '2026-12-06' },
          ],
          'p1',
        ),
      ).toEqual({ a: at('2026-12-05') });
    });

    it('restarts the count from the later of a decline and a take-back', () => {
      const decline = {
        id: 'd',
        ideaPieceId: 'p1',
        criterionKey: 'a',
        status: 'declined' as const,
        decidedAt: at('2026-12-04'),
      };
      const back = { ideaPieceId: 'p1', criterionKey: 'a', at: '2026-12-03' };
      expect(askAgainSince([decline], [back], 'p1')).toEqual({
        a: at('2026-12-04'),
      });
      expect(
        askAgainSince(
          [decline],
          [
            { ...back, criterionKey: 'b' },
            { ...back, at: '2026-12-06' },
          ],
          'p1',
        ),
      ).toEqual({ a: at('2026-12-06'), b: at('2026-12-03') });
      expect(askAgainSince([], [], 'p1')).toEqual({});
    });

    it('a check asked twice is stuck until taken back; the limit is unchanged after', () => {
      const gaps = ['a'];
      expect(stuckChecks({ cards: two, gaps, since: {}, held: [] })).toEqual([
        'a',
      ]);
      // Held by a conflict or out with someone: not stuck (it waits on them).
      expect(stuckChecks({ cards: two, gaps, since: {}, held: ['a'] })).toEqual(
        [],
      );
      expect(
        stuckChecks({
          cards: [...two, q({ id: 'q3', status: 'passed' })],
          gaps,
          since: {},
          held: [],
        }),
      ).toEqual([]);
      // Met meanwhile: not a gap, not stuck.
      expect(
        stuckChecks({ cards: two, gaps: [], since: {}, held: [] }),
      ).toEqual([]);
      const since = { a: at('2026-12-03') };
      expect(stuckChecks({ cards: two, gaps, since, held: [] })).toEqual([]);
      expect(askedEnough(two, gaps, since)).toEqual([]);
      // Two more asks after the take-back, and it waits again.
      const more = [
        ...two,
        q({ id: 'q3', createdAt: at('2026-12-04') }),
        q({ id: 'q4', createdAt: at('2026-12-05') }),
      ];
      expect(askedEnough(more.slice(0, 3), gaps, since)).toEqual([]);
      expect(stuckChecks({ cards: more, gaps, since, held: [] })).toEqual([
        'a',
      ]);
      expect(
        checkQuestion(
          { criterionKeys: ['a'], text: 'A fifth angle on it?', why: 'w' },
          gaps,
          more,
          [],
          since,
        ),
      ).toMatchObject({ ok: false, refused: 'asked_enough' });
      expect(
        checkQuestion(
          { criterionKeys: ['a'], text: 'A third angle on it?', why: 'w' },
          gaps,
          two,
          [],
          since,
        ).ok,
      ).toBe(true);
    });

    it('a check on a card being asked is never also stuck (prod 12-11)', () => {
      const gaps = ['a'];
      // Answered once, then "Not quite" re-asked it: the live card is the second ask.
      const reasked = [
        two[0],
        q({
          id: 'q2',
          ideaPieceId: 'p1',
          status: 'asked',
          createdAt: at('2026-12-02'),
        }),
      ];
      expect(askedEnough(reasked, gaps, {})).toEqual(['a']);
      expect(
        stuckChecks({ cards: reasked, gaps, since: {}, held: [] }),
      ).toEqual([]);
      // Once answered, it's stuck again by the old rule...
      expect(stuckChecks({ cards: two, gaps, since: {}, held: [] })).toEqual([
        'a',
      ]);
      // ...unless the "Not quite" restarted its asks, like a take-back.
      const reopen = reopensAsTakeBacks([
        {
          ideaPieceId: 'p1',
          criterionKey: 'a',
          createdAt: at('2026-12-01T12:00:00Z'),
        },
      ]);
      expect(reopen).toEqual([
        {
          ideaPieceId: 'p1',
          criterionKey: 'a',
          at: at('2026-12-01T12:00:00Z'),
        },
      ]);
      const since = askAgainSince([], reopen, 'p1');
      expect(stuckChecks({ cards: two, gaps, since, held: [] })).toEqual([]);
      // Asked twice more after the "Not quite", and it waits for someone who knows again.
      const more = [
        ...two,
        q({ id: 'q3', ideaPieceId: 'p1', createdAt: at('2026-12-03') }),
      ];
      expect(stuckChecks({ cards: more, gaps, since, held: [] })).toEqual([
        'a',
      ]);
    });
  });
});
