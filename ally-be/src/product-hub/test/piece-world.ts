import type {
  PieceGradingJudge,
  PieceGradingResult,
} from '../pieces/piece-grading.judge';
import type {
  CriterionRow,
  EventRow,
  EvidenceRow,
  IdeaFacts,
  IdeaPieceRow,
  PieceStorePort,
  PieceTx,
  ReopenHolderRow,
} from '../pieces/pieces.store';
import type { MatrixCell, PinRow } from '../pieces/pieces.rules';

/** Chunk 05's in-memory Hub world (Settings and piece rows), shared by the pieces and interview specs. */
export const ME = 7;
export const OTHER = 8;
export const PO = 9;
export const IDEA = 'idea-1';

/** Settings and Hub rows, in memory, with the same scoping and writes as PieceStore. */
export class World {
  ideas = new Map<string, IdeaFacts>();
  pieces = [
    {
      id: 'p-case',
      key: 'opportunity_case',
      name: 'Opportunity case',
      agent: 'idea',
      position: 0,
    },
    {
      id: 'p-design',
      key: 'design_doc',
      name: 'Design doc',
      agent: 'design',
      position: 1,
    },
  ];
  sets: { id: string; pieceId: string; version: number; isCurrent: boolean }[] =
    [
      { id: 's-case-1', pieceId: 'p-case', version: 1, isCurrent: true },
      { id: 's-design-1', pieceId: 'p-design', version: 1, isCurrent: true },
    ];
  criteria: CriterionRow[] = [
    crit('s-case-1', 'who_it_affects', 'answer'),
    crit('s-case-1', 'how_we_know', 'source'),
    crit('s-case-1', 'nice_to_have', 'answer', false),
    {
      ...crit('s-design-1', 'screen_states', 'answer'),
      answeredBy: 'piece_expertise',
    },
  ];
  matrix: { id: string; cells: (MatrixCell & { typeId: string })[] } | null = {
    id: 'm-1',
    cells: [
      { typeId: 't-feature', pieceId: 'p-case', requirement: 'required' },
      {
        typeId: 't-feature',
        pieceId: 'p-design',
        requirement: 'required_if_ui',
      },
    ],
  };
  ideaPieces: Omit<
    IdeaPieceRow,
    | 'pieceKey'
    | 'pieceName'
    | 'pieceAgent'
    | 'piecePosition'
    | 'criteriaVersion'
    | 'currentCriteriaSetId'
    | 'currentCriteriaVersion'
  >[] = [];
  evidence: EvidenceRow[] = [];
  events: EventRow[] = [];
  holder: ReopenHolderRow | null = null;
  productOwner: number | null = PO;
  tags = new Map<number, string[]>();
  pieceTagRows = [{ pieceId: 'p-design', tagId: 'tag-design' }];
  links: { ideaId: string; id: string; title: string; words: string }[] = [];
  locks = 0;
  private n = 0;
  id(prefix: string) {
    this.n += 1;
    return `${prefix}-${this.n}`;
  }
}

export function crit(
  criteriaSetId: string,
  key: string,
  evidenceRule: CriterionRow['evidenceRule'],
  required = true,
): CriterionRow {
  return {
    criteriaSetId,
    key,
    label: key.replace(/_/g, ' '),
    check: `${key} is clear`,
    required,
    evidenceRule,
    answeredBy: 'idea_owner',
    expertiseTagId: null,
    position: 0,
  };
}

export class MemoryTx implements PieceTx {
  constructor(
    private readonly w: World,
    private readonly ideaId: string,
  ) {}
  async idea() {
    return this.w.ideas.get(this.ideaId) ?? null;
  }
  async pieces(): Promise<IdeaPieceRow[]> {
    return this.w.ideaPieces
      .filter((p) => p.ideaId === this.ideaId)
      .map((p) => {
        const piece = this.w.pieces.find((x) => x.id === p.pieceId)!;
        const set = this.w.sets.find((s) => s.id === p.criteriaSetId)!;
        const cur = this.w.sets.find(
          (s) =>
            s.pieceId === p.pieceId && s.isCurrent && s.id !== p.criteriaSetId,
        );
        return {
          ...p,
          pieceKey: piece.key,
          pieceName: piece.name,
          pieceAgent: piece.agent as IdeaPieceRow['pieceAgent'],
          piecePosition: piece.position,
          criteriaVersion: set.version,
          currentCriteriaSetId: cur?.id ?? null,
          currentCriteriaVersion: cur?.version ?? null,
        };
      });
  }
  async criteria(ids: string[]) {
    return this.w.criteria.filter((c) => ids.includes(c.criteriaSetId));
  }
  async evidence() {
    return this.w.evidence.filter((e) =>
      this.w.ideaPieces.some(
        (p) => p.id === e.ideaPieceId && p.ideaId === this.ideaId,
      ),
    );
  }
  async events() {
    return this.w.events
      .filter((e) =>
        this.w.ideaPieces.some(
          (p) => p.id === e.ideaPieceId && p.ideaId === this.ideaId,
        ),
      )
      .slice()
      .reverse();
  }
  async currentMatrixForType(typeId: string) {
    if (!this.w.matrix) return null;
    return {
      matrixVersionId: this.w.matrix.id,
      cells: this.w.matrix.cells
        .filter((c) => c.typeId === typeId)
        .map(({ pieceId, requirement }) => ({ pieceId, requirement })),
    };
  }
  async currentSets(pieceIds: string[]) {
    return this.w.sets
      .filter((s) => s.isCurrent && pieceIds.includes(s.pieceId))
      .map((s) => ({ pieceId: s.pieceId, criteriaSetId: s.id }));
  }
  async reopenHolder() {
    return this.w.holder;
  }
  async productOwnerUserId() {
    return this.w.productOwner;
  }
  async tagsOf(userId: number) {
    return new Set(this.w.tags.get(userId) ?? []);
  }
  async pieceTags(pieceIds: string[]) {
    const out = new Map<string, string[]>();
    for (const r of this.w.pieceTagRows.filter((r) =>
      pieceIds.includes(r.pieceId),
    )) {
      out.set(r.pieceId, [...(out.get(r.pieceId) ?? []), r.tagId]);
    }
    return out;
  }
  async linkedIdeas() {
    return this.w.links
      .filter((l) => l.ideaId === this.ideaId)
      .map(({ id, title, words }) => ({ id, title, words }));
  }
  async insertPieces(matrixVersionId: string, rows: PinRow[]) {
    for (const r of rows) {
      this.w.ideaPieces.push({
        id: this.w.id('ip'),
        ideaId: this.ideaId,
        pieceId: r.pieceId,
        criteriaSetId: r.criteriaSetId,
        matrixVersionId,
        requirement: r.requirement,
        needed: r.needed,
        state: 'open',
        lockedAt: null,
      });
    }
  }
  async updatePiece(id: string, patch: Partial<IdeaPieceRow>) {
    const row = this.w.ideaPieces.find(
      (p) => p.id === id && p.ideaId === this.ideaId,
    )!;
    Object.assign(
      row,
      Object.fromEntries(
        Object.entries(patch).filter(([, v]) => v !== undefined),
      ),
    );
    if (row.state === 'open') row.lockedAt = null;
  }
  async insertEvidence(row: Parameters<PieceTx['insertEvidence']>[0]) {
    const id = this.w.id('ev');
    this.w.evidence.push({
      ...row,
      id,
      recordedByName: row.recordedByUserId
        ? `User ${row.recordedByUserId}`
        : null,
      withdrawnAt: null,
      withdrawnBy: null,
      withdrawnByName: null,
      withdrawnReason: null,
      createdAt: new Date(),
    });
    return id;
  }
  async withdrawEvidence(ids: string[], by: number | null, reason: string) {
    for (const e of this.w.evidence.filter(
      (e) => ids.includes(e.id) && !e.withdrawnAt,
    )) {
      Object.assign(e, {
        withdrawnAt: new Date(),
        withdrawnBy: by,
        withdrawnReason: reason,
      });
    }
  }
  async insertEvent(row: Parameters<PieceTx['insertEvent']>[0]) {
    const id = this.w.id('evt');
    this.w.events.push({
      ...row,
      id,
      actorName: null,
      decidedBy: null,
      decidedByName: null,
      decidedAt: null,
      createdAt: new Date(),
    });
    return id;
  }
  async decideProposal(
    id: string,
    status: 'accepted' | 'declined',
    by: number,
  ) {
    const e = this.w.events.find((x) => x.id === id && x.status === 'open');
    if (e) Object.assign(e, { status, decidedBy: by, decidedAt: new Date() });
  }
}

export class MemoryStore implements PieceStorePort {
  constructor(private readonly w: World) {}
  async read<T>(ideaId: string, fn: (tx: PieceTx) => Promise<T>) {
    return fn(new MemoryTx(this.w, ideaId));
  }
  async write<T>(ideaId: string, fn: (tx: PieceTx) => Promise<T>) {
    this.w.locks += 1;
    return fn(new MemoryTx(this.w, ideaId));
  }
  async summaries() {
    return [];
  }
}

export class FakeJudge implements PieceGradingJudge {
  result: PieceGradingResult = { verdicts: [], model: 'fake-critic' };
  calls = 0;
  onGrade?: () => void;
  async grade() {
    this.calls += 1;
    this.onGrade?.();
    return this.result;
  }
}
