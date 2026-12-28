import { ConflictException, ForbiddenException } from '@nestjs/common';
import { OldRoadmapImportService } from '../old-roadmap/old-roadmap-import.service';
import type {
  ImportRow,
  ImportStorePort,
  ImportTx,
  NewIdea,
  NewImport,
  RefreshRow,
  ReviewRun,
} from '../old-roadmap/old-roadmap-import.store';
import type { ImportCount } from '../old-roadmap/old-roadmap-import.constants';
import type { HubModel } from '../old-roadmap/old-roadmap-run.service';
import type {
  OldRoadmapRow,
  ReadQuery,
} from '../old-roadmap/old-roadmap.reader';
import type { OldPrdSections } from '../old-roadmap/old-roadmap-prd.rules';
import type { OldItemMaterial } from '../old-roadmap/old-roadmap.rules';
import type { IdeaState } from '../capture/capture.constants';
import { MemoryTx, ME, World } from './piece-world';

/**
 * Chunk 10a: the one-way copy of the old Roadmap into the Hub, end to end over chunk 05's
 * in-memory Hub world (the same piece and Opportunity writes as the SQL stores). The old Roadmap
 * is a fake reader that only answers reads; the grader is a fake that counts its calls.
 */

const NOW = Date.now();
const PRODUCT_OWNER = 4242;
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW - days * DAY);

interface Old {
  id: string;
  code: string;
  /** Filed by an agent (the PM Agent): no owner, `createdBy` 0. */
  agent?: boolean;
  type?: string;
  stage?: string;
  planStage?: string | null;
  reviewState?: string | null;
  source?: string | null;
  touched?: Date;
  description: string;
  evidenceClaim?: string;
  stageOverride?: string | null;
  prd?: string;
}

const ITEMS = (): Old[] => [
  {
    id: 'a',
    code: 'OPP-0001',
    stage: 'archived',
    description: 'Archived idea',
  },
  {
    id: 'b',
    code: 'OPP-0002',
    stage: 'released',
    description: 'Trainers can resume a roleplay',
  },
  {
    id: 'c',
    code: 'OPP-0003',
    description:
      'Trainers running cohorts of thirty assign roleplays one by one',
    evidenceClaim: 'Twelve support tickets about assigning since September',
  },
  {
    id: 'd',
    code: 'OPP-0004',
    touched: ago(200),
    description: 'Old one-liner',
  },
  {
    id: 'e',
    code: 'OPP-0005',
    source: 'consumer',
    type: 'bug',
    description: 'My app crashed on my phone',
  },
  {
    id: 'f',
    code: 'OPP-0006',
    description: 'Supervisors want notes beside each attempt',
  },
];

class FakeReader {
  items = ITEMS();
  reads = 0;
  /** Every read, and whether it came with the read-only transaction's query. */
  readOnly: boolean[] = [];
  async listItems(query?: ReadQuery): Promise<OldRoadmapRow[]> {
    this.readOnly.push(typeof query === 'function');
    return this.items.map((o) => ({
      id: o.id,
      code: o.code,
      title: o.description.split('\n')[0],
      type: o.type ?? 'idea',
      stage: o.stage ?? 'drafted',
      planStage: o.planStage ?? null,
      reviewState: o.reviewState ?? null,
      source: o.source ?? 'admin',
      ownerUserId: o.agent ? null : ME,
      createdBy: o.agent ? 0 : ME,
      sessionId: null,
      facts: {
        stage: o.stage ?? 'drafted',
        planStage: o.planStage ?? null,
        stageOverride: o.stageOverride ?? null,
        reviewState: o.reviewState ?? null,
        hasBrief: !!o.evidenceClaim,
        hasPrd: !!o.prd,
        hasInterviewTranscript: false,
        hasInterviewNotes: false,
        lastTouchedAt: o.touched ?? ago(3),
      },
    }));
  }
  async material(
    row: { id: string },
    query?: ReadQuery,
  ): Promise<OldItemMaterial> {
    this.readOnly.push(typeof query === 'function');
    this.reads += 1;
    const o = this.items.find((x) => x.id === row.id)!;
    return {
      description: o.description,
      interviewTurns: [],
      ideaChecks: [],
      brief: o.evidenceClaim
        ? {
            evidence: [
              { source: 'support', claim: o.evidenceClaim, ref: 'tickets-q3' },
            ],
          }
        : null,
      interviewNotes: [],
      prd: o.prd ?? null,
      planPrd: null,
      successMeasure: null,
      planChecks: [],
      technicalDesign: null,
      linkedPrs: [],
      releases: [],
      outcomeReviews: [],
    };
  }
}

/** Quotes the description for who_it_affects and the brief's evidence for how_we_know. */
class FakeGrader {
  calls = 0;
  costTokens = 1000;
  async model() {
    return 'gpt-4o-mini';
  }
  async render(_pieces: unknown, sources: { id: string; text: string }[]) {
    return JSON.stringify(sources);
  }
  async grade(call: { system: string }) {
    this.calls += 1;
    const sources = JSON.parse(call.system) as { id: string; text: string }[];
    const desc = sources.find((s) => s.id === 'description');
    const ev = sources.find((s) => s.id.startsWith('brief.evidence'));
    const verdicts = [
      desc && {
        criterion: 'opportunity_case.who_it_affects',
        verdict: 'met',
        evidence: [{ source: 'description', quote: desc.text }],
        reason: '',
      },
      {
        criterion: 'opportunity_case.how_we_know',
        verdict: ev ? 'met' : 'missing',
        evidence: ev ? [{ source: ev.id, quote: ev.text }] : [],
        reason: '',
      },
    ].filter(Boolean);
    return {
      text: JSON.stringify({ verdicts }),
      model: 'gpt-4o-mini',
      inputTokens: this.costTokens,
      outputTokens: 200,
      cachedTokens: 0,
    };
  }
}

const HUB: HubModel = {
  matrixVersion: 1,
  matrix: {
    feature: { opportunity_case: 'required', design_doc: 'required_if_ui' },
    bug: { opportunity_case: 'required' },
  },
  pieces: [
    {
      key: 'opportunity_case',
      name: 'Opportunity case',
      criteriaSetId: 's-case-1',
      version: 1,
      expertiseNames: [],
      criteria: [
        {
          key: 'who_it_affects',
          label: 'who',
          check: 'who',
          answeredBy: 'idea_owner',
          evidenceRule: 'answer',
          required: true,
        },
        {
          key: 'how_we_know',
          label: 'how',
          check: 'how',
          answeredBy: 'idea_owner',
          evidenceRule: 'source',
          required: true,
        },
        {
          key: 'nice_to_have',
          label: 'nice',
          check: 'nice',
          answeredBy: 'idea_owner',
          evidenceRule: 'answer',
          required: false,
        },
      ],
    },
  ],
};

interface MemIdea extends NewIdea {
  id: string;
}

/** The copy's own tables, over the piece world. Records every write it is asked to make. */
class MemoryImportStore implements ImportStorePort {
  readOnlyCalls = 0;
  async readOnly<T>(fn: (query: ReadQuery) => Promise<T>): Promise<T> {
    this.readOnlyCalls += 1;
    return fn(async () => {
      throw new Error('the fake reader never queries');
    });
  }
  ideas = new Map<string, MemIdea>();
  rows = new Map<string, NewImport & { goneAt: Date | null }>();
  refreshes: RefreshRow[] = [];
  review: ReviewRun | null = null;
  interviews = new Set<string>();
  /** The latest PRD document by idea: `mine` while it is the copy's own. */
  prds = new Map<string, { sections: OldPrdSections; mine: boolean }>();
  writes = 0;
  constructor(private readonly w: World) {}

  async imports(): Promise<ImportRow[]> {
    return [...this.rows.values()].map((r) => {
      const idea = this.ideas.get(r.ideaId)!;
      const facts = this.w.ideas.get(r.ideaId)!;
      return {
        ...r,
        id: r.oldItemId,
        state: facts.state,
        title: idea.title,
        words: idea.words,
        hasPersonEvidence: this.w.evidence.some(
          (e) =>
            e.recordedBy === 'person' &&
            this.w.ideaPieces.some(
              (p) => p.id === e.ideaPieceId && p.ideaId === r.ideaId,
            ),
        ),
        hasInterview: this.interviews.has(r.ideaId),
        hasPrdDocument: this.prds.has(r.ideaId),
      } as ImportRow;
    });
  }
  async reviewRun() {
    return this.review;
  }
  async typeIds() {
    return new Map([['feature', 't-feature']]);
  }
  productOwnerUserId: number | null = PRODUCT_OWNER;
  async owners(userIds: number[]) {
    return {
      productOwnerUserId: this.productOwnerUserId,
      users: new Set(userIds.filter((id) => id > 0)),
    };
  }
  async write<T>(_ideaId: string | null, fn: (tx: ImportTx) => Promise<T>) {
    this.writes += 1;
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the fake tx's methods need it
    const store = this;
    const tx: ImportTx = {
      async insertIdea(row) {
        const id = store.w.id('idea');
        store.ideas.set(id, { ...row, id });
        store.w.ideas.set(id, {
          id,
          ownerUserId: row.ownerUserId,
          state: row.state,
          typeId: row.typeId,
        });
        return id;
      },
      async updateIdea(id, patch) {
        Object.assign(store.ideas.get(id)!, patch);
        if (patch.state) store.w.ideas.get(id)!.state = patch.state;
      },
      codeTaken: async () => false,
      pieces(ideaId) {
        return new MemoryTx(store.w, ideaId);
      },
      async upsertImport(row) {
        const prev = store.rows.get(row.oldItemId);
        store.rows.set(row.oldItemId, {
          ...row,
          costUsd: (prev?.costUsd ?? 0) + row.costUsd,
          goneAt: null,
        });
      },
      async savePrd(ideaId, sections) {
        const was = store.prds.get(ideaId);
        if (!Object.keys(sections).length || (was && !was.mine)) return false;
        if (JSON.stringify(was?.sections) === JSON.stringify(sections))
          return false;
        store.prds.set(ideaId, { sections, mine: true });
        return true;
      },
      async touchImport(oldItemId, patch) {
        const r = store.rows.get(oldItemId)!;
        Object.assign(r, {
          factsHash: patch.factsHash,
          lastTouchedAt: patch.lastTouchedAt,
          refreshId: patch.refreshId,
        });
        if (patch.goneAt !== undefined) r.goneAt = patch.goneAt;
      },
    };
    return fn(tx);
  }
  async closeStale() {}
  async running() {
    return this.refreshes.find((r) => r.status === 'running') ?? null;
  }
  async insertRefresh(row: {
    trigger: 'manual' | 'scheduled';
    startedBy: number | null;
    reviewRunId: string | null;
    model: string;
    capUsd: number;
    itemCount: number;
  }) {
    const id = `r-${this.refreshes.length + 1}`;
    this.refreshes.unshift({
      id,
      ...row,
      status: 'running',
      costUsd: 0,
      counts: {
        added: 0,
        updated: 0,
        closed: 0,
        regraded: 0,
        reused: 0,
        unchanged: 0,
        kept: 0,
        leftOut: 0,
        notReached: 0,
        failed: 0,
      },
      createdAt: new Date(),
      updatedAt: new Date(),
      finishedAt: null,
    });
    return id;
  }
  async addCounts(
    id: string,
    counts: Partial<Record<ImportCount, number>>,
    cost: number,
  ) {
    const r = this.refreshes.find((x) => x.id === id)!;
    for (const [k, n] of Object.entries(counts))
      r.counts[k as ImportCount] += n ?? 0;
    r.costUsd += cost;
  }
  async finish(id: string, status: RefreshRow['status']) {
    const r = this.refreshes.find((x) => x.id === id)!;
    if (r.status === 'running' || r.status === 'stopped') {
      r.status = status;
      r.finishedAt = new Date();
    }
  }
  async stop(id: string) {
    const r = this.refreshes.find((x) => x.id === id && x.status === 'running');
    if (r) r.status = 'stopped';
    return !!r;
  }
  async status(id: string) {
    return this.refreshes.find((x) => x.id === id)?.status ?? null;
  }
  async history(limit: number) {
    return this.refreshes.slice(0, limit);
  }
  async importedCount() {
    return this.rows.size;
  }
}

function setup() {
  const w = new World();
  // The world's criteria for the case piece: who_it_affects (answer), how_we_know (source),
  // nice_to_have (optional). The design doc piece is required_if_ui.
  const store = new MemoryImportStore(w);
  const reader = new FakeReader();
  const grader = new FakeGrader();
  const holders: number[] = [ME];
  let canEdit = true;
  const service = new OldRoadmapImportService(
    store,
    {
      assertEdit: async () => {
        if (!canEdit) throw new ForbiddenException();
      },
    } as any,
    reader as any,
    { loadHubModel: async () => HUB } as any,
    { listEnabledHolderIds: async () => holders } as any,
    grader as any,
  );
  const run = async () => {
    const { refreshId } = await service.start(ME);
    await service.current;
    return store.refreshes.find((r) => r.id === refreshId)!;
  };
  const byCode = (code: string) => {
    const row = [...store.rows.values()].find((r) => r.code === code)!;
    return {
      row,
      idea: store.ideas.get(row?.ideaId),
      facts: w.ideas.get(row?.ideaId),
    };
  };
  const omit = (o: object, keys: string[]) =>
    Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
  const snapshot = () =>
    JSON.stringify({
      ideas: [...store.ideas.values()],
      states: [...w.ideas.values()],
      pieces: w.ideaPieces,
      // Timestamps move on every write; everything else must not.
      evidence: w.evidence.map((e) => omit(e, ['createdAt'])),
      events: w.events.map((e) => omit(e, ['createdAt'])),
      opps: w.opps.map((o) => omit(o, ['becameAt', 'lockedAt', 'updatedAt'])),
    });
  return {
    w,
    store,
    reader,
    grader,
    service,
    run,
    byCode,
    snapshot,
    holders,
    denyEdit: () => (canEdit = false),
  };
}

describe('Old Roadmap copy into the Hub (chunk 10a)', () => {
  const OLD_ENV = process.env.PRODUCT_HUB_OLD_ROADMAP_DAILY_REFRESH;
  afterEach(() => {
    process.env.PRODUCT_HUB_OLD_ROADMAP_DAILY_REFRESH = OLD_ENV;
  });

  it('brings every item over quietly, each where the rules land it', async () => {
    const t = setup();
    const r = await t.run();

    expect(r.status).toBe('done');
    expect(r.counts).toMatchObject({ added: 6, regraded: 2, failed: 0 });
    expect(t.byCode('OPP-0001').facts!.state).toBe('closed');
    expect(t.byCode('OPP-0002').facts!.state).toBe('opportunity');
    expect(t.byCode('OPP-0003').facts!.state).toBe('not_started');
    expect(t.byCode('OPP-0004').facts!.state).toBe('not_started');
    // Every idea is marked with its old code: "From the old Roadmap".
    for (const idea of t.store.ideas.values()) {
      expect(idea.oldRoadmapCode).toMatch(/^OPP-000\d$/);
    }
    // Asks nothing, tells nobody (HP9).
    expect(t.w.notifications).toEqual([]);
    expect(t.w.cards).toEqual([]);
    expect(t.w.moves).toEqual([]);
    expect(t.w.oppEvents).toEqual([]);
    // Every old Roadmap read went through the read-only transaction.
    expect(t.reader.readOnly.length).toBeGreaterThan(1);
    expect(t.reader.readOnly.every(Boolean)).toBe(true);
    expect(t.store.readOnlyCalls).toBe(t.reader.readOnly.length);
  });

  it('an item an agent filed goes to the product owner (PRD V3-7)', async () => {
    const t = setup();
    t.reader.items.push({
      id: 'old-agent',
      code: 'OPP-0009',
      stage: 'new',
      source: 'pm_agent',
      description: 'Trainers lose quiz scores when the app restarts',
      agent: true,
    });
    const r = await t.run();
    expect(r.counts).toMatchObject({ failed: 0 });
    const agentIdea = [...t.store.ideas.values()].find(
      (i) => i.oldRoadmapCode === 'OPP-0009',
    )!;
    expect(agentIdea.ownerUserId).toBe(PRODUCT_OWNER);
    // A person's item keeps its person.
    const mine = [...t.store.ideas.values()].find(
      (i) => i.oldRoadmapCode === 'OPP-0003',
    )!;
    expect(mine.ownerUserId).toBe(ME);
  });

  it('with no product owner set, an agent item waits for the next refresh', async () => {
    const t = setup();
    t.store.productOwnerUserId = null;
    t.reader.items.push({
      id: 'old-agent',
      code: 'OPP-0009',
      stage: 'new',
      source: 'pm_agent',
      description: 'Trainers lose quiz scores when the app restarts',
      agent: true,
    });
    const r = await t.run();
    expect(r.counts).toMatchObject({ added: 6, failed: 1 });
    expect(
      [...t.store.ideas.values()].some((i) => i.oldRoadmapCode === 'OPP-0009'),
    ).toBe(false);
  });

  it('keeps old OPP codes and never takes one from the sequence', async () => {
    const t = setup();
    const seq = t.w.seq;
    await t.run();
    expect(t.w.opps.map((o) => o.code)).toEqual(['OPP-0002']);
    expect(t.w.seq).toBe(seq);
  });

  it('pre-fills what the grade found and locks a piece only by the lock rule', async () => {
    const t = setup();
    await t.run();
    const { row } = t.byCode('OPP-0003');
    const pieces = t.w.ideaPieces.filter((p) => p.ideaId === row.ideaId);
    expect(pieces.map((p) => p.pieceId).sort()).toEqual(['p-case', 'p-design']);
    const ev = t.w.evidence.filter((e) =>
      pieces.some((p) => p.id === e.ideaPieceId),
    );
    expect(
      ev.map((e) => [e.criterionKey, e.kind, e.recordedBy, e.recordedByCheck]),
    ).toEqual([
      ['who_it_affects', 'answer', 'code_check', 'old_roadmap_import'],
      ['how_we_know', 'source', 'code_check', 'old_roadmap_import'],
    ]);
    // Both required checks of the case are met, so code locked it; the design doc stays open.
    expect(pieces.find((p) => p.pieceId === 'p-case')!.state).toBe('locked');
    expect(pieces.find((p) => p.pieceId === 'p-design')!.state).toBe('open');
    // Only an answer for OPP-0006: pre-filled, not locked.
    const six = t.byCode('OPP-0006').row;
    const sixCase = t.w.ideaPieces.find(
      (p) => p.ideaId === six.ideaId && p.pieceId === 'p-case',
    )!;
    expect(sixCase.state).toBe('open');
  });

  it('never sends end-person text to the model or into the Hub', async () => {
    const t = setup();
    await t.run();
    const { idea, row } = t.byCode('OPP-0005');
    expect(idea!.title).toBe('An app user’s report (OPP-0005)');
    expect(idea!.words).not.toContain('crashed');
    expect(row.gradedHash).toBeNull();
    expect(t.w.ideaPieces.some((p) => p.ideaId === row.ideaId)).toBe(false);
  });

  it('re-running the refresh twice changes nothing', async () => {
    const t = setup();
    await t.run();
    const before = t.snapshot();
    const calls = t.grader.calls;
    const second = await t.run();
    const third = await t.run();
    expect(t.snapshot()).toBe(before);
    expect(t.grader.calls).toBe(calls);
    for (const r of [second, third]) {
      expect(r.counts).toMatchObject({
        added: 0,
        updated: 0,
        closed: 0,
        regraded: 0,
        unchanged: 6,
      });
      expect(r.costUsd).toBe(0);
    }
  });

  it('an edited old item updates; only changed text is graded again', async () => {
    const t = setup();
    await t.run();
    const calls = t.grader.calls;
    const six = t.reader.items.find((o) => o.code === 'OPP-0006')!;
    six.description =
      'Supervisors want private notes beside each roleplay attempt';
    six.touched = new Date();
    // OPP-0003 was touched (a comment) but its text didn't change: no new grade.
    t.reader.items.find((o) => o.code === 'OPP-0003')!.touched = new Date();

    const r = await t.run();
    expect(r.counts).toMatchObject({ updated: 2, regraded: 1, unchanged: 4 });
    expect(t.grader.calls).toBe(calls + 1);
    const { idea, row } = t.byCode('OPP-0006');
    expect(idea!.words).toBe(six.description);
    const live = t.w.evidence.filter(
      (e) =>
        !e.withdrawnAt &&
        t.w.ideaPieces.some(
          (p) => p.id === e.ideaPieceId && p.ideaId === row.ideaId,
        ),
    );
    expect(live.map((e) => e.quote)).toEqual([six.description]);
  });

  it('an edited old item updates without losing interview answers', async () => {
    const t = setup();
    await t.run();
    const { row } = t.byCode('OPP-0006');
    // Its owner starts the interview and answers in the Hub.
    t.w.ideas.get(row.ideaId)!.state = 'in_interview';
    const casePiece = t.w.ideaPieces.find(
      (p) => p.ideaId === row.ideaId && p.pieceId === 'p-case',
    )!;
    await new MemoryTx(t.w, row.ideaId).insertEvidence({
      ideaPieceId: casePiece.id,
      criterionKey: 'nice_to_have',
      criteriaSetId: casePiece.criteriaSetId,
      kind: 'answer',
      grade: 'met',
      quote: 'Supervisors asked for this in three reviews',
      sourceRef: null,
      sourceLabel: null,
      linkedIdeaId: null,
      recordedBy: 'person',
      recordedByUserId: ME,
      recordedByCheck: null,
      counts: true,
    });
    t.store.interviews.add(row.ideaId);
    const evidenceBefore = JSON.stringify(t.w.evidence);
    const piecesBefore = JSON.stringify(t.w.ideaPieces);
    const calls = t.grader.calls;

    const six = t.reader.items.find((o) => o.code === 'OPP-0006')!;
    six.description =
      'Supervisors want private notes beside each roleplay attempt';
    six.touched = new Date();
    six.stage = 'archived';
    const r = await t.run();

    expect(r.counts).toMatchObject({ updated: 1, closed: 0, regraded: 0 });
    const { idea } = t.byCode('OPP-0006');
    expect(idea!.words).toBe(six.description);
    // The Hub owns it now: state, pieces and every answer are untouched, and nothing is graded.
    expect(t.w.ideas.get(row.ideaId)!.state).toBe('in_interview');
    expect(JSON.stringify(t.w.evidence)).toBe(evidenceBefore);
    expect(JSON.stringify(t.w.ideaPieces)).toBe(piecesBefore);
    expect(t.grader.calls).toBe(calls);
  });

  it('keeps a title changed in the Hub', async () => {
    const t = setup();
    await t.run();
    const { row, idea } = t.byCode('OPP-0004');
    idea!.title = 'Renamed in the Hub';
    t.reader.items.find((o) => o.code === 'OPP-0004')!.description =
      'Old one-liner, edited';
    t.reader.items.find((o) => o.code === 'OPP-0004')!.touched = ago(150);
    await t.run();
    expect(t.store.ideas.get(row.ideaId)!.title).toBe('Renamed in the Hub');
  });

  it('an archived or declined old item closes; a deleted one too', async () => {
    const t = setup();
    await t.run();
    t.reader.items.find((o) => o.code === 'OPP-0006')!.stage = 'archived';
    t.reader.items.find((o) => o.code === 'OPP-0003')!.reviewState = 'declined';
    t.reader.items = t.reader.items.filter((o) => o.code !== 'OPP-0004');
    const r = await t.run();
    expect(r.counts).toMatchObject({ closed: 3, added: 0 });
    for (const code of ['OPP-0003', 'OPP-0004', 'OPP-0006']) {
      expect(t.byCode(code).facts!.state).toBe('closed');
    }
    expect(t.w.notifications).toEqual([]);
    // Closing again changes nothing.
    const before = t.snapshot();
    await t.run();
    expect(t.snapshot()).toBe(before);
  });

  it('an item that moves to building becomes an Opportunity with its own code', async () => {
    const t = setup();
    await t.run();
    t.reader.items.find((o) => o.code === 'OPP-0006')!.planStage = 'building';
    await t.run();
    expect(t.byCode('OPP-0006').facts!.state).toBe('opportunity');
    expect(t.w.opps.map((o) => o.code).sort()).toEqual([
      'OPP-0002',
      'OPP-0006',
    ]);
  });

  it('a stage set by hand decides where an item lands, on the first copy and on a refresh', async () => {
    const t = setup();
    const item = (code: string) => t.reader.items.find((o) => o.code === code)!;
    item('OPP-0003').stageOverride = 'released';
    await t.run();
    expect(t.byCode('OPP-0003').facts!.state).toBe('opportunity');
    // Nobody edited these since; only the hand-set stage is new.
    item('OPP-0006').stageOverride = 'released';
    item('OPP-0004').stageOverride = 'not_pursuing';
    await t.run();
    expect(t.byCode('OPP-0006').facts!.state).toBe('opportunity');
    expect(t.byCode('OPP-0004').facts!.state).toBe('closed');
    expect(t.w.opps.map((o) => o.code).sort()).toEqual([
      'OPP-0002',
      'OPP-0003',
      'OPP-0006',
    ]);
    expect(t.w.notifications).toEqual([]);
  });

  it('brings PRDs and briefs, also for items copied before it did, and never over a newer one', async () => {
    const t = setup();
    const two = t.reader.items.find((o) => o.code === 'OPP-0002')!;
    const five = t.reader.items.find((o) => o.code === 'OPP-0005')!;
    two.prd = 'What we built';
    five.prd = 'An app user wrote this';
    await t.run();
    const doc = (code: string) => t.store.prds.get(t.byCode(code).row.ideaId);
    expect(doc('OPP-0002')!.sections).toEqual({ summary: 'What we built' });
    expect(Object.keys(doc('OPP-0003')!.sections)).toEqual(['evidence']);
    expect(doc('OPP-0005')).toBeUndefined();

    // As the December copy left it: no document, and nothing changed since.
    t.store.prds.clear();
    await t.run();
    expect(doc('OPP-0002')!.sections).toEqual({ summary: 'What we built' });

    // Someone edits it in the Hub, then the old one changes: theirs stays.
    doc('OPP-0002')!.mine = false;
    two.prd = 'Changed on the old Roadmap';
    two.touched = new Date(NOW + DAY);
    await t.run();
    expect(doc('OPP-0002')!.sections).toEqual({ summary: 'What we built' });
  });

  it("honours the dry run's review and reuses its grades", async () => {
    const t = setup();
    const verdicts = [
      {
        pieceKey: 'opportunity_case',
        criterionKey: 'who_it_affects',
        verdict: 'met',
        modelVerdict: 'met',
        evidence: [
          {
            sourceId: 'description',
            kind: 'answer',
            label: 'Description',
            quote: 'Supervisors want notes',
          },
        ],
        reason: null,
        note: null,
      },
    ];
    t.store.review = {
      id: 'run-1',
      createdAt: new Date(),
      criteriaVersions: {
        opportunity_case: { criteriaSetId: 's-case-1', version: 1 },
      },
      matrixVersion: 1,
      items: new Map([
        [
          'a',
          {
            oldItemId: 'a',
            landing: 'closed',
            landingReason: 'archived',
            overrideLanding: null,
            leftOut: true,
            graded: false,
            typeKey: 'feature',
            verdicts: [],
          },
        ],
        [
          'd',
          {
            oldItemId: 'd',
            landing: 'not_started',
            landingReason: 'thin_and_stale',
            overrideLanding: 'idea',
            leftOut: false,
            graded: false,
            typeKey: 'feature',
            verdicts: [],
          },
        ],
        [
          'f',
          {
            oldItemId: 'f',
            landing: 'idea',
            landingReason: 'everything_else',
            overrideLanding: null,
            leftOut: false,
            graded: true,
            typeKey: 'feature',
            verdicts: verdicts as any,
          },
        ],
      ]),
    };
    const r = await t.run();
    expect(r.counts).toMatchObject({ added: 5, leftOut: 1, reused: 1 });
    expect([...t.store.rows.values()].some((x) => x.code === 'OPP-0001')).toBe(
      false,
    );
    // OPP-0004 lands as an idea by the owner's word, so it is graded; OPP-0006 reuses its grade.
    expect(t.byCode('OPP-0004').row.landing).toBe('idea');
    expect(t.byCode('OPP-0006').row.verdicts).toEqual(verdicts);
    expect(t.grader.calls).toBe(2);
  });

  it('stops at the cost cap and leaves the rest for the next refresh', async () => {
    const t = setup();
    t.grader.costTokens = 60_000_000; // one call costs more than the cap
    const r = await t.run();
    expect(r.status).toBe('stopped_at_cap');
    expect(r.counts.notReached).toBeGreaterThan(0);
    t.grader.costTokens = 1000;
    const next = await t.run();
    expect(next.status).toBe('done');
    expect(t.store.rows.size).toBe(6);
  });

  it('refuses a second refresh while one runs, and people without Settings access', async () => {
    const t = setup();
    await t.service.start(ME);
    await expect(t.service.start(ME)).rejects.toBeInstanceOf(ConflictException);
    await t.service.current;
    t.denyEdit();
    await expect(t.service.start(ME)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(t.service.status(ME)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('the daily refresh runs only when switched on, after a first import, for toggle holders', async () => {
    const t = setup();
    process.env.PRODUCT_HUB_OLD_ROADMAP_DAILY_REFRESH = 'true';
    expect(await t.service.dailyTick()).toBeNull(); // no first import yet
    await t.run();
    delete process.env.PRODUCT_HUB_OLD_ROADMAP_DAILY_REFRESH;
    expect(await t.service.dailyTick()).toBeNull(); // switched off
    process.env.PRODUCT_HUB_OLD_ROADMAP_DAILY_REFRESH = 'true';
    t.holders.length = 0;
    expect(await t.service.dailyTick()).toBeNull(); // nobody holds PRODUCT_HUB
    t.holders.push(ME);
    const id = await t.service.dailyTick();
    await t.service.current;
    expect(id).toBeTruthy();
    expect(t.store.refreshes[0].trigger).toBe('scheduled');
  });

  it('status reports the last refresh time, counts and cost', async () => {
    const t = setup();
    await t.run();
    const s = await t.service.status(ME);
    expect(s.imported).toBe(6);
    expect(s.lastRefreshedAt).toBeTruthy();
    expect(s.latest!.counts.added).toBe(6);
    expect(s.latest!.costUsd).toBeGreaterThan(0);
    expect(s.dailyRefresh).toBe(false);
  });
});

describe('Old Roadmap copy: what its SQL may write', () => {
  it('writes only Hub ideas, pieces, evidence, Opportunities and its own tables', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const dir = path.join(__dirname, '..', 'old-roadmap');
    const sql = ['old-roadmap-import.store.ts', 'old-roadmap-import.service.ts']
      .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))
      .join('\n')
      // Code only: the comments say what is never done.
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    const targets = [
      ...sql.matchAll(/(?:INSERT INTO|UPDATE|DELETE FROM)\s+"([a-z_]+)"/g),
    ].map((m) => m[1]);
    expect([...new Set(targets)].sort()).toEqual([
      'product_hub_ideas',
      'product_hub_old_roadmap_imports',
      'product_hub_old_roadmap_refreshes',
      // An old item's PRD, as its idea's document; never over one the Hub or a person wrote.
      'product_hub_prd_versions',
    ]);
    // Pieces, evidence, lock events and Opportunities go through chunk 05/08's transactions,
    // whose writes are their own tables (pieces.store.ts, opportunities.store.ts). Never a
    // notification, a question card, a move or an email.
    expect(sql).not.toMatch(
      /notify\(|withdrawOutCards|nextCode|nextval|roadmap_opportunities/,
    );
  });
});

describe('Old Roadmap copy: nothing on the old Roadmap is written', () => {
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const code = (file: string) =>
    fs
      .readFileSync(path.join(__dirname, '..', '..', file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
  const WRITES =
    /\b(INSERT\s+INTO|UPDATE\s+"?[a-z_]+"?\s+SET|DELETE\s+FROM|ALTER\s+TABLE|DROP\s+TABLE|TRUNCATE|CREATE\s+TABLE|nextval|setval)\b/i;

  it('the reader only SELECTs', () => {
    const reader = code('product-hub/old-roadmap/old-roadmap.reader.ts');
    expect(reader).not.toMatch(WRITES);
  });

  it("the migration touches only the Hub's own tables", () => {
    const migration = code(
      'database/migrations/1994720000000-CreateProductHubOldRoadmapImport.ts',
    );
    const tables = [
      ...migration.matchAll(
        /(?:TABLE(?: IF (?:NOT )?EXISTS)?|ON|REFERENCES)\s+"([a-z_]+)"/g,
      ),
    ].map((m) => m[1]);
    expect(tables.length).toBeGreaterThan(0);
    // product_hub_assessment_runs and users are only referenced by a foreign key.
    expect(
      tables.filter((t) => !t.startsWith('product_hub_') && t !== 'users'),
    ).toEqual([]);
    expect(migration).not.toMatch(/"(roadmap|item|plan|builder)_/);
  });
});

// Keeps the type import used.
export type _State = IdeaState;
