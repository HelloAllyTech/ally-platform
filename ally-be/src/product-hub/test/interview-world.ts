import type {
  BetDecisionRow,
  BetDecisionStorePort,
  HeldBetDecision,
  NewBetDecision,
} from '../interview/bet-decision.store';
import type {
  InterviewAiPort,
  InterviewRunRequest,
  InterviewRunResult,
} from '../interview/interview-ai.client';
import type { ResearchFinding } from '../interview/interview.rules';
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

/**
 * In-memory interview and "outside the bets" tables for the bet-decision and next-piece specs.
 * (interview.spec keeps its own store, unchanged.)
 */
/** The interview tables in memory (as interview.spec's store, trimmed to what these tests use). */
export class MemoryInterviewStore implements InterviewStorePort {
  ideas = new Map<string, InterviewIdea>();
  runRows: (RunRow & { research: ResearchFinding[]; toolCalls: unknown[] })[] =
    [];
  questionRows: (QuestionRow & { ideaId: string })[] = [];
  conflictRows: ConflictRow[] = [];
  private n = 0;
  private id(p: string) {
    this.n += 1;
    return `${p}-${this.n}`;
  }
  async idea(id: string) {
    return this.ideas.get(id) ?? null;
  }
  async linked() {
    return [];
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
  async insertRun(row: NewRun) {
    if (
      this.runRows.some(
        (r) => r.ideaId === row.ideaId && r.status === 'running',
      )
    )
      return null;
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
    const r = this.runRows.find(
      (x) =>
        x.id === id && (x.status === 'running' || x.status === 'researching'),
    );
    if (r)
      Object.assign(r, patch, {
        status: r.status === 'researching' ? 'finished' : patch.status,
        finishedAt: new Date(),
      });
  }
  async keepLooking(id: string) {
    const r = this.runRows.find((x) => x.id === id && x.status === 'running');
    if (r) r.status = 'researching';
  }
  async reapStale() {
    return 0;
  }
  async reapAllStale(before: Date) {
    let n = 0;
    for (const r of this.runRows)
      if (r.status === 'running' && r.createdAt < before) {
        Object.assign(r, {
          status: 'failed',
          error: 'Stopped without finishing.',
        });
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
  async appendResearch(id: string, findings: ResearchFinding[]) {
    this.runRows.find((r) => r.id === id)!.research.push(...findings);
  }
  async researchCount(id: string) {
    return this.runRows.find((r) => r.id === id)?.research.length ?? 0;
  }
  async appendToolCall(id: string, call: unknown) {
    this.runRows.find((r) => r.id === id)?.toolCalls.push(call);
  }
  async seenSources() {
    return [];
  }
  async insertQuestion(row: NewQuestion) {
    if (
      this.questionRows.some(
        (q) => q.ideaId === row.ideaId && q.status === 'asked',
      )
    )
      return null;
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
  ) {
    const q = this.questionRows.find(
      (x) => x.id === qid && x.ideaId === ideaId && x.status === 'asked',
    );
    if (!q) return false;
    Object.assign(q, { status, answer, answeredAt: new Date() });
    return true;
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
  async conflicts(ideaId: string) {
    return this.conflictRows.filter((c) => c.ideaId === ideaId);
  }
  async insertConflict(row: NewConflict) {
    void row;
    return null;
  }
  async updateConflict() {
    return undefined;
  }
  async ideasWithOpenConflicts() {
    return [];
  }
  async spentSince() {
    return 0;
  }
  async idleInterviewIdeas() {
    return [...this.ideas.values()]
      .filter(
        (i) =>
          i.state === 'in_interview' &&
          !this.runRows.some(
            (r) => r.ideaId === i.id && r.status === 'running',
          ),
      )
      .map((i) => ({ ideaId: i.id, ownerUserId: i.ownerUserId }));
  }
}

/** `product_hub_bet_decisions` in memory, with the migration's partial unique index. */
export class MemoryBetStore implements BetDecisionStorePort {
  rows: BetDecisionRow[] = [];
  constructor(private readonly interview: MemoryInterviewStore) {}
  private n = 0;
  async forIdea(ideaId: string) {
    return this.rows.filter((r) => r.ideaId === ideaId);
  }
  private held(r: BetDecisionRow): HeldBetDecision {
    const idea = this.interview.ideas.get(r.ideaId)!;
    return {
      ...r,
      ideaTitle: idea.title,
      ideaState: idea.state,
      ownerUserId: idea.ownerUserId,
      ownerName: 'Owen',
    };
  }
  async get(id: string) {
    const r = this.rows.find((x) => x.id === id);
    return r ? this.held(r) : null;
  }
  async heldBy(userId: number) {
    return this.rows
      .filter((r) => r.status === 'open' && r.deciderUserId === userId)
      .map((r) => this.held(r))
      .filter((r) => r.ideaState === 'in_interview');
  }
  async unreminded(holderIds: number[]) {
    return this.rows
      .filter(
        (r) =>
          r.status === 'open' &&
          !r.remindedAt &&
          r.deciderUserId != null &&
          holderIds.includes(r.deciderUserId),
      )
      .map((r) => this.held(r));
  }
  async markReminded(id: string, deciderUserId: number) {
    const r = this.rows.find(
      (x) =>
        x.id === id &&
        x.status === 'open' &&
        x.deciderUserId === deciderUserId &&
        !x.remindedAt,
    );
    if (!r) return false;
    r.remindedAt = new Date();
    return true;
  }
  async insert(row: NewBetDecision) {
    if (
      this.rows.some(
        (r) =>
          r.ideaPieceId === row.ideaPieceId &&
          r.criterionKey === row.criterionKey &&
          (r.status === 'open' || r.status === 'accepted'),
      )
    )
      return null;
    this.n += 1;
    const id = `bet-${this.n}`;
    this.rows.push({
      id,
      ...row,
      status: 'open',
      deciderName: 'Pat',
      decidedByUserId: null,
      note: null,
      decidedAt: null,
      createdAt: new Date(),
    });
    return id;
  }
  async settle(
    id: string,
    patch: Parameters<BetDecisionStorePort['settle']>[1],
  ) {
    const r = this.rows.find((x) => x.id === id && x.status === 'open');
    if (!r) return false;
    Object.assign(r, patch, { decidedAt: new Date() });
    return true;
  }
}

export class FakeAi implements InterviewAiPort {
  requests: InterviewRunRequest[] = [];
  script: (req: InterviewRunRequest) => Promise<void> = () =>
    new Promise(() => undefined);
  async run(req: InterviewRunRequest): Promise<InterviewRunResult> {
    this.requests.push(req);
    await this.script(req);
    return { status: 'finished', steps: [], estimated_cost_usd: 0.01 };
  }
}
