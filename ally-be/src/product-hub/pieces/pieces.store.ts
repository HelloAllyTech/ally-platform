import { Injectable } from '@nestjs/common';
import { recordHubEvent } from '../front-door/hub-events';
import { DataSource, EntityManager } from 'typeorm';
import type {
  ProductHubAgent,
  ProductHubAnswerer,
  ProductHubDecisionRole,
  ProductHubEvidenceRule,
  ProductHubHolderKind,
} from '../constants/product-hub.constants';
import {
  IDEA_LOCK_NAMESPACE,
  PIECE_LIMITS,
  type EvidenceGrade,
  type EvidenceKind,
  type EvidenceRecorder,
  type IdeaPieceState,
  type PieceEventActor,
  type PieceEventKind,
  type PinnedRequirement,
  type ProposalStatus,
} from './pieces.constants';
import { asAsked, type CheckWho } from './agent-written.rules';
import type { MatrixCell, PinRow } from './pieces.rules';
import { INTERVIEW_AGENTS } from '../interview/interview.constants';
import type { IdeaState } from '../capture/capture.constants';
import {
  SqlOpportunityTx,
  type OpportunityTx,
} from '../opportunities/opportunities.store';

export interface IdeaFacts {
  id: string;
  ownerUserId: number;
  state: IdeaState;
  typeId: string | null;
}

export interface IdeaPieceRow {
  id: string;
  ideaId: string;
  pieceId: string;
  pieceKey: string;
  pieceName: string;
  pieceAgent: ProductHubAgent;
  piecePosition: number;
  criteriaSetId: string;
  criteriaVersion: number;
  /** The piece's current criteria set in Settings, when it is newer than the pinned one. */
  currentCriteriaSetId: string | null;
  currentCriteriaVersion: number | null;
  matrixVersionId: string;
  requirement: PinnedRequirement;
  needed: boolean | null;
  state: IdeaPieceState;
  lockedAt: Date | null;
}

export interface CriterionRow {
  criteriaSetId: string;
  key: string;
  label: string;
  check: string;
  required: boolean;
  evidenceRule: ProductHubEvidenceRule;
  answeredBy: ProductHubAnswerer;
  expertiseTagId: string | null;
  /** Who answers it (12-23); null on a set from before that. */
  who?: CheckWho | null;
  position: number;
}

export interface EvidenceRow {
  id: string;
  ideaPieceId: string;
  criterionKey: string;
  criteriaSetId: string;
  kind: EvidenceKind;
  grade: EvidenceGrade;
  quote: string | null;
  sourceRef: string | null;
  sourceLabel: string | null;
  linkedIdeaId: string | null;
  recordedBy: EvidenceRecorder;
  recordedByUserId: number | null;
  recordedByName: string | null;
  recordedByCheck: string | null;
  counts: boolean;
  withdrawnAt: Date | null;
  withdrawnBy: number | null;
  withdrawnByName: string | null;
  withdrawnReason: string | null;
  createdAt: Date;
}

export type NewEvidence = Omit<
  EvidenceRow,
  | 'id'
  | 'createdAt'
  | 'recordedByName'
  | 'withdrawnAt'
  | 'withdrawnBy'
  | 'withdrawnByName'
  | 'withdrawnReason'
>;

export interface EventRow {
  id: string;
  ideaPieceId: string;
  kind: PieceEventKind;
  actor: PieceEventActor;
  actorUserId: number | null;
  actorName: string | null;
  actorCheck: string | null;
  detail: Record<string, unknown>;
  status: ProposalStatus | null;
  decidedBy: number | null;
  decidedByName: string | null;
  decidedAt: Date | null;
  createdAt: Date;
}

export type NewEvent = Pick<
  EventRow,
  | 'ideaPieceId'
  | 'kind'
  | 'actor'
  | 'actorUserId'
  | 'actorCheck'
  | 'detail'
  | 'status'
>;

export interface ReopenHolderRow {
  holderKind: ProductHubHolderKind;
  holderRole: ProductHubDecisionRole | null;
  holderUserId: number | null;
}

/** One idea's reads and writes. Writes go only to the three chunk 05 tables. */
export interface PieceTx {
  idea(): Promise<IdeaFacts | null>;
  pieces(): Promise<IdeaPieceRow[]>;
  criteria(criteriaSetIds: string[]): Promise<CriterionRow[]>;
  evidence(): Promise<EvidenceRow[]>;
  events(): Promise<EventRow[]>;
  currentMatrixForType(
    typeId: string,
  ): Promise<{ matrixVersionId: string; cells: MatrixCell[] } | null>;
  currentSets(
    pieceIds: string[],
  ): Promise<{ pieceId: string; criteriaSetId: string }[]>;
  /**
   * 12-23: what a manual idea pins now, from Settings › How things get decided, whatever its type.
   * Null when nothing is saved there (absent in older specs): its type decides, as before.
   */
  manualPins?(): Promise<{
    matrixVersionId: string;
    rulesVersion?: number;
    rows: PinRow[];
  } | null>;
  /** 12-23: the version of How things get decided this idea keeps (absent in older specs). */
  pinRules?(version: number): Promise<void>;
  /** 12-23: how the idea doesn't fit the definitions, or null (absent in older specs). */
  fitRemark?(): Promise<string | null>;
  reopenHolder(): Promise<ReopenHolderRow | null>;
  productOwnerUserId(): Promise<number | null>;
  /** The tag ids a person holds in Settings. */
  tagsOf(userId: number): Promise<Set<string>>;
  /** Each pinned piece's default expertise tags. */
  pieceTags(pieceIds: string[]): Promise<Map<string, string[]>>;
  /** The Hub notes and ideas this idea is linked to as evidence (chunk 04). */
  linkedIdeas(): Promise<{ id: string; title: string; words: string }[]>;

  insertPieces(matrixVersionId: string, rows: PinRow[]): Promise<void>;
  updatePiece(
    id: string,
    patch: Partial<
      Pick<IdeaPieceRow, 'state' | 'lockedAt' | 'needed' | 'criteriaSetId'>
    >,
  ): Promise<void>;
  insertEvidence(row: NewEvidence): Promise<string>;
  withdrawEvidence(
    ids: string[],
    by: number | null,
    reason: string,
  ): Promise<void>;
  insertEvent(row: NewEvent): Promise<string>;
  decideProposal(
    id: string,
    status: Exclude<ProposalStatus, 'open'>,
    by: number,
  ): Promise<void>;
  /** Chunk 08: the idea's Opportunity, written in this same transaction. */
  opportunity(): OpportunityTx;
}

export interface PieceStorePort {
  /** Reads, without the idea's write lock. */
  read<T>(ideaId: string, fn: (tx: PieceTx) => Promise<T>): Promise<T>;
  /** One transaction holding the idea's advisory lock (HP4: one writer per idea). */
  write<T>(ideaId: string, fn: (tx: PieceTx) => Promise<T>): Promise<T>;
  /** "n of m pieces locked" for a person's own pinned ideas. */
  summaries(
    userId: number,
  ): Promise<
    { ideaId: string; locked: number; needed: number; pinned: number }[]
  >;
}

export const PIECE_STORE = Symbol('PIECE_STORE');

const PIECE_SELECT = `
  SELECT ip."id", ip."ideaId", ip."pieceId", p."key" AS "pieceKey", p."name" AS "pieceName",
         p."agent" AS "pieceAgent", p."position" AS "piecePosition",
         ip."criteriaSetId", cs."version" AS "criteriaVersion",
         cur."id" AS "currentCriteriaSetId", cur."version" AS "currentCriteriaVersion",
         ip."matrixVersionId", ip."requirement", ip."needed", ip."state", ip."lockedAt"
    FROM "product_hub_idea_pieces" ip
    JOIN "product_hub_pieces" p ON p."id" = ip."pieceId"
    JOIN "product_hub_criteria_sets" cs ON cs."id" = ip."criteriaSetId"
    LEFT JOIN "product_hub_criteria_sets" cur
      ON cur."pieceId" = ip."pieceId" AND cur."isCurrent" AND cur."id" <> ip."criteriaSetId"
     AND NOT cs."forNotes"
   WHERE ip."ideaId" = $1
   ORDER BY p."position", p."name"`;

/** Exported for the old Roadmap copy (chunk 10a), which writes pieces inside its own transaction. */
export class SqlPieceTx implements PieceTx {
  constructor(
    private readonly m: EntityManager,
    private readonly ideaId: string,
  ) {}

  opportunity(): OpportunityTx {
    return new SqlOpportunityTx(this.m, this.ideaId);
  }

  async idea(): Promise<IdeaFacts | null> {
    const [row] = await this.m.query(
      `SELECT "id", "ownerUserId", "state", "typeId" FROM "product_hub_ideas"
        WHERE "id" = $1 AND "archivedAt" IS NULL`,
      [this.ideaId],
    );
    return row ?? null;
  }

  async pieces(): Promise<IdeaPieceRow[]> {
    return this.m.query(PIECE_SELECT, [this.ideaId]);
  }

  async criteria(criteriaSetIds: string[]): Promise<CriterionRow[]> {
    if (!criteriaSetIds.length) return [];
    const rows: CriterionRow[] = await this.m.query(
      `SELECT "criteriaSetId", "key", "label", "check", "required", "evidenceRule",
              "answeredBy", "expertiseTagId", "who", "position"
         FROM "product_hub_criteria" WHERE "criteriaSetId" = ANY($1::uuid[])
        ORDER BY "position", "key"`,
      [criteriaSetIds],
    );
    return rows.map(asAsked);
  }

  async evidence(): Promise<EvidenceRow[]> {
    return this.m.query(
      `SELECT e."id", e."ideaPieceId", e."criterionKey", e."criteriaSetId", e."kind", e."grade",
              e."quote", e."sourceRef", e."sourceLabel", e."linkedIdeaId", e."recordedBy",
              e."recordedByUserId", u."name" AS "recordedByName", e."recordedByCheck", e."counts",
              e."withdrawnAt", e."withdrawnBy", w."name" AS "withdrawnByName",
              e."withdrawnReason", e."createdAt"
         FROM "product_hub_criterion_evidence" e
         LEFT JOIN "users" u ON u."id" = e."recordedByUserId"
         LEFT JOIN "users" w ON w."id" = e."withdrawnBy"
        WHERE e."ideaId" = $1 ORDER BY e."createdAt", e."id"`,
      [this.ideaId],
    );
  }

  async events(): Promise<EventRow[]> {
    return this.m.query(
      `SELECT ev."id", ev."ideaPieceId", ev."kind", ev."actor", ev."actorUserId",
              u."name" AS "actorName", ev."actorCheck", ev."detail", ev."status",
              ev."decidedBy", d."name" AS "decidedByName", ev."decidedAt", ev."createdAt"
         FROM "product_hub_piece_events" ev
         LEFT JOIN "users" u ON u."id" = ev."actorUserId"
         LEFT JOIN "users" d ON d."id" = ev."decidedBy"
        WHERE ev."ideaId" = $1 ORDER BY ev."createdAt" DESC, ev."id"`,
      [this.ideaId],
    );
  }

  async currentMatrixForType(typeId: string) {
    const [version] = await this.m.query(
      `SELECT "id" FROM "product_hub_matrix_versions" WHERE "isCurrent" LIMIT 1`,
    );
    if (!version) return null;
    const cells: MatrixCell[] = await this.m.query(
      `SELECT c."pieceId", c."requirement" FROM "product_hub_matrix_cells" c
         JOIN "product_hub_pieces" p ON p."id" = c."pieceId" AND p."archivedAt" IS NULL
        WHERE c."matrixVersionId" = $1 AND c."typeId" = $2`,
      [version.id, typeId],
    );
    return { matrixVersionId: version.id as string, cells };
  }

  async currentSets(pieceIds: string[]) {
    if (!pieceIds.length) return [];
    return this.m.query(
      `SELECT "pieceId", "id" AS "criteriaSetId" FROM "product_hub_criteria_sets"
        WHERE "isCurrent" AND "pieceId" = ANY($1::uuid[])`,
      [pieceIds],
    );
  }

  async manualPins() {
    const sets: {
      matrixVersionId: string;
      rulesVersion: number;
      pieceId: string;
      criteriaSetId: string;
      needed: boolean;
    }[] = await this.m.query(
      `SELECT v."id" AS "matrixVersionId", r."version" AS "rulesVersion", s."id" AS "criteriaSetId", s."pieceId",
                EXISTS (SELECT 1 FROM "product_hub_criteria" c
                         WHERE c."criteriaSetId" = s."id" AND c."required") AS "needed"
           FROM "product_hub_decision_rules" r
           CROSS JOIN LATERAL jsonb_array_elements(r."manualSets") e
           JOIN "product_hub_criteria_sets" s ON s."id" = (e->>'criteriaSetId')::uuid
           JOIN "product_hub_matrix_versions" v ON v."isCurrent"
          WHERE r."isCurrent"`,
    );
    if (!sets.length) return null;
    return {
      matrixVersionId: sets[0].matrixVersionId,
      rulesVersion: sets[0].rulesVersion,
      rows: sets.map((s) => ({
        pieceId: s.pieceId,
        criteriaSetId: s.criteriaSetId,
        requirement: s.needed ? ('required' as const) : ('optional' as const),
        needed: s.needed,
      })),
    };
  }

  async pinRules(version: number): Promise<void> {
    await this.m.query(
      `UPDATE "product_hub_ideas" SET "rulesVersion" = $2 WHERE "id" = $1`,
      [this.ideaId, version],
    );
  }

  async fitRemark(): Promise<string | null> {
    const [row] = await this.m.query(
      `SELECT "fitRemark" FROM "product_hub_ideas" WHERE "id" = $1`,
      [this.ideaId],
    );
    return row?.fitRemark ?? null;
  }

  async reopenHolder(): Promise<ReopenHolderRow | null> {
    const [row] = await this.m.query(
      `SELECT "holderKind", "holderRole", "holderUserId" FROM "product_hub_decisions"
        WHERE "key" = 'reopen_piece'`,
    );
    return row ?? null;
  }

  async productOwnerUserId(): Promise<number | null> {
    const [row] = await this.m.query(
      `SELECT "productOwnerUserId" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    return row?.productOwnerUserId ?? null;
  }

  async tagsOf(userId: number): Promise<Set<string>> {
    const rows: { tagId: string }[] = await this.m.query(
      `SELECT "tagId" FROM "product_hub_person_expertise" WHERE "userId" = $1`,
      [userId],
    );
    return new Set(rows.map((r) => r.tagId));
  }

  async pieceTags(pieceIds: string[]): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>();
    if (!pieceIds.length) return out;
    const rows: { pieceId: string; tagId: string }[] = await this.m.query(
      `SELECT "pieceId", "tagId" FROM "product_hub_piece_expertise"
        WHERE "pieceId" = ANY($1::uuid[])`,
      [pieceIds],
    );
    for (const r of rows) {
      out.set(r.pieceId, [...(out.get(r.pieceId) ?? []), r.tagId]);
    }
    return out;
  }

  async linkedIdeas() {
    return this.m.query(
      `SELECT i."id", i."title", i."words" FROM "product_hub_idea_links" l
         JOIN "product_hub_ideas" i ON i."id" = l."linkedId" AND i."archivedAt" IS NULL
        WHERE l."ideaId" = $1`,
      [this.ideaId],
    );
  }

  async insertPieces(matrixVersionId: string, rows: PinRow[]): Promise<void> {
    for (const row of rows) {
      await this.m.query(
        `INSERT INTO "product_hub_idea_pieces"
           ("ideaId", "pieceId", "criteriaSetId", "matrixVersionId", "requirement", "needed")
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT ("ideaId", "pieceId") DO NOTHING`,
        [
          this.ideaId,
          row.pieceId,
          row.criteriaSetId,
          matrixVersionId,
          row.requirement,
          row.needed,
        ],
      );
    }
  }

  async updatePiece(
    id: string,
    patch: Partial<
      Pick<IdeaPieceRow, 'state' | 'lockedAt' | 'needed' | 'criteriaSetId'>
    >,
  ): Promise<void> {
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      values.push(value);
      sets.push(`"${key}" = $${values.length}`);
    }
    if (!sets.length) return;
    values.push(id, this.ideaId);
    await this.m.query(
      `UPDATE "product_hub_idea_pieces" SET ${sets.join(', ')}, "updatedAt" = now()
        WHERE "id" = $${values.length - 1} AND "ideaId" = $${values.length}`,
      values,
    );
  }

  async insertEvidence(row: NewEvidence): Promise<string> {
    const [created] = await this.m.query(
      `INSERT INTO "product_hub_criterion_evidence"
         ("ideaId", "ideaPieceId", "criterionKey", "criteriaSetId", "kind", "grade", "quote",
          "sourceRef", "sourceLabel", "linkedIdeaId", "recordedBy", "recordedByUserId",
          "recordedByCheck", "counts")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING "id"`,
      [
        this.ideaId,
        row.ideaPieceId,
        row.criterionKey,
        row.criteriaSetId,
        row.kind,
        row.grade,
        row.quote,
        row.sourceRef,
        row.sourceLabel,
        row.linkedIdeaId,
        row.recordedBy,
        row.recordedByUserId,
        row.recordedByCheck,
        row.counts,
      ],
    );
    // Chunk 10c: a check met, in the piece transaction.
    if (row.grade === 'met' && row.counts) {
      await recordHubEvent(this.m, {
        kind: 'check_met',
        ideaId: this.ideaId,
        actorKind:
          row.recordedBy === 'person'
            ? 'person'
            : row.recordedBy === 'code_check'
              ? 'code'
              : 'agent',
        actorUserId: row.recordedByUserId,
        payload: {
          ideaPieceId: row.ideaPieceId,
          criterionKey: row.criterionKey,
          evidenceId: created.id,
        },
      });
    }
    return created.id as string;
  }

  async withdrawEvidence(
    ids: string[],
    by: number | null,
    reason: string,
  ): Promise<void> {
    if (!ids.length) return;
    await this.m.query(
      `UPDATE "product_hub_criterion_evidence"
          SET "withdrawnAt" = now(), "withdrawnBy" = $1, "withdrawnReason" = $2
        WHERE "id" = ANY($3::uuid[]) AND "ideaId" = $4 AND "withdrawnAt" IS NULL`,
      [by, reason.slice(0, PIECE_LIMITS.REASON_MAX), ids, this.ideaId],
    );
  }

  async insertEvent(row: NewEvent): Promise<string> {
    const [created] = await this.m.query(
      `INSERT INTO "product_hub_piece_events"
         ("ideaId", "ideaPieceId", "kind", "actor", "actorUserId", "actorCheck", "detail", "status")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING "id"`,
      [
        this.ideaId,
        row.ideaPieceId,
        row.kind,
        row.actor,
        row.actorUserId,
        row.actorCheck,
        JSON.stringify(row.detail),
        row.status,
      ],
    );
    // Chunk 10c: a lock or reopen, in the piece transaction.
    if (row.kind === 'locked' || row.kind === 'reopened') {
      await recordHubEvent(this.m, {
        kind: row.kind === 'locked' ? 'piece_locked' : 'piece_reopened',
        ideaId: this.ideaId,
        actorKind:
          row.actor === 'person'
            ? 'person'
            : row.actor === 'code_check'
              ? 'code'
              : 'agent',
        actorUserId: row.actorUserId,
        payload: { ideaPieceId: row.ideaPieceId, pieceEventId: created.id },
      });
    }
    return created.id as string;
  }

  async decideProposal(
    id: string,
    status: Exclude<ProposalStatus, 'open'>,
    by: number,
  ): Promise<void> {
    await this.m.query(
      `UPDATE "product_hub_piece_events"
          SET "status" = $1, "decidedBy" = $2, "decidedAt" = now()
        WHERE "id" = $3 AND "ideaId" = $4 AND "status" = 'open'`,
      [status, by, id, this.ideaId],
    );
  }
}

/** Every read and write piece state makes. Writes go only to the chunk 05 tables. */
@Injectable()
export class PieceStore implements PieceStorePort {
  constructor(private readonly dataSource: DataSource) {}

  read<T>(ideaId: string, fn: (tx: PieceTx) => Promise<T>): Promise<T> {
    return fn(new SqlPieceTx(this.dataSource.manager, ideaId));
  }

  write<T>(ideaId: string, fn: (tx: PieceTx) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
        IDEA_LOCK_NAMESPACE,
        ideaId,
      ]);
      return fn(new SqlPieceTx(m, ideaId));
    });
  }

  async summaries(userId: number) {
    const rows: {
      ideaId: string;
      locked: number;
      needed: number;
      pinned: number;
    }[] = await this.dataSource.query(
      // Only pieces the idea's type needs and an agent interviews, as the idea page's progress
      // line and the Opportunity rule count them: an Engineering doc no agent writes yet isn't one.
      `SELECT ip."ideaId",
              COUNT(*) FILTER (WHERE ip."state" = 'locked' AND ip."needed" = true AND p."agent" = ANY($3))::int AS "locked",
              COUNT(*) FILTER (WHERE ip."needed" = true AND p."agent" = ANY($3))::int AS "needed",
              COUNT(*)::int AS "pinned"
         FROM "product_hub_idea_pieces" ip
         JOIN "product_hub_pieces" p ON p."id" = ip."pieceId"
         JOIN "product_hub_ideas" i ON i."id" = ip."ideaId"
        WHERE i."ownerUserId" = $1 AND i."archivedAt" IS NULL
        GROUP BY ip."ideaId" LIMIT $2`,
      [userId, PIECE_LIMITS.SUMMARY_MAX, [...INTERVIEW_AGENTS]],
    );
    return rows;
  }
}
