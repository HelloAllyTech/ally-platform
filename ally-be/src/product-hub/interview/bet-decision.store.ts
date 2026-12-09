import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { IdeaState } from '../capture/capture.constants';
import { recordHubEvent, returnedRows } from '../front-door/hub-events';
import type { BetDecisionStatus } from './interview.constants';
import type { BetDecisionFacts } from './interview.rules';

/** A decision on an "outside the strategy bets" answer, as the Hub reads it. */
export interface BetDecisionRow extends BetDecisionFacts {
  ideaId: string;
  runId: string | null;
  deciderUserId: number | null;
  deciderName?: string | null;
  reason: string;
  answerEvidenceIds: string[];
  decidedByUserId: number | null;
  decidedByName?: string | null;
  note: string | null;
  /** When its one Needs you reminder went to the decider (null: not yet). */
  remindedAt?: Date | null;
  createdAt: Date;
}

/** With its idea, for Needs you and deciding. */
export interface HeldBetDecision extends BetDecisionRow {
  ideaTitle: string;
  ideaState: IdeaState;
  ownerUserId: number;
  ownerName: string | null;
}

export interface NewBetDecision {
  ideaId: string;
  ideaPieceId: string;
  runId: string | null;
  criterionKey: string;
  deciderUserId: number;
  reason: string;
  answerEvidenceIds: string[];
}

/**
 * `product_hub_bet_decisions`: the only table this writes. Every status change is conditional on
 * the row still being `open`, so two people (or a double click) can't both decide it.
 */
export interface BetDecisionStorePort {
  forIdea(ideaId: string): Promise<BetDecisionRow[]>;
  get(id: string): Promise<HeldBetDecision | null>;
  /** Open decisions waiting on this person, on ideas still In interview, oldest first. */
  heldBy(userId: number): Promise<HeldBetDecision[]>;
  /**
   * Open decisions on ideas still In interview or an Opportunity, held by one of these people and
   * not reminded yet, oldest first (the 15-minute tick's reminder pass).
   */
  unreminded(holderIds: number[]): Promise<HeldBetDecision[]>;
  /** Stamps the one reminder; false when it isn't open, isn't theirs or was reminded already. */
  markReminded(id: string, deciderUserId: number): Promise<boolean>;
  /** Null when one is already open or accepted for this piece and check. */
  insert(row: NewBetDecision): Promise<string | null>;
  /** Moves an open decision on; false when it isn't open any more. */
  settle(
    id: string,
    patch: {
      status: Exclude<BetDecisionStatus, 'open'>;
      decidedByUserId: number | null;
      note: string | null;
    },
  ): Promise<boolean>;
}

export const BET_DECISION_STORE = Symbol('BET_DECISION_STORE');

const SELECT = `SELECT d."id", d."ideaId", d."ideaPieceId", d."runId", d."criterionKey", d."status",
    d."deciderUserId", du."name" AS "deciderName", d."reason", d."answerEvidenceIds",
    d."decidedByUserId", bu."name" AS "decidedByName", d."note", d."decidedAt", d."remindedAt", d."createdAt"`;
const JOINS = `FROM "product_hub_bet_decisions" d
    LEFT JOIN "users" du ON du."id" = d."deciderUserId"
    LEFT JOIN "users" bu ON bu."id" = d."decidedByUserId"`;
const HELD = `${SELECT}, i."title" AS "ideaTitle", i."state" AS "ideaState", i."ownerUserId",
    o."name" AS "ownerName"
  ${JOINS}
  JOIN "product_hub_ideas" i ON i."id" = d."ideaId" AND i."archivedAt" IS NULL
  LEFT JOIN "users" o ON o."id" = i."ownerUserId"`;

const isUniqueViolation = (e: unknown) =>
  (e as { code?: string })?.code === '23505';

@Injectable()
export class BetDecisionStore implements BetDecisionStorePort {
  constructor(private readonly db: DataSource) {}

  async forIdea(ideaId: string): Promise<BetDecisionRow[]> {
    return this.db.query(
      `${SELECT} ${JOINS} WHERE d."ideaId" = $1 ORDER BY d."createdAt"`,
      [ideaId],
    );
  }

  async get(id: string): Promise<HeldBetDecision | null> {
    const [row] = await this.db.query(`${HELD} WHERE d."id" = $1`, [id]);
    return row ? { ...row, ownerUserId: Number(row.ownerUserId) } : null;
  }

  async heldBy(userId: number): Promise<HeldBetDecision[]> {
    const rows: HeldBetDecision[] = await this.db.query(
      `${HELD}
        WHERE d."status" = 'open' AND d."deciderUserId" = $1 AND i."state" IN ('in_interview', 'opportunity')
        ORDER BY d."createdAt" ASC
        LIMIT 100`,
      [userId],
    );
    return rows.map((r) => ({ ...r, ownerUserId: Number(r.ownerUserId) }));
  }

  async unreminded(holderIds: number[]): Promise<HeldBetDecision[]> {
    if (!holderIds.length) return [];
    const rows: HeldBetDecision[] = await this.db.query(
      `${HELD}
        WHERE d."status" = 'open' AND d."remindedAt" IS NULL
          AND d."deciderUserId" = ANY($1::int[]) AND i."state" IN ('in_interview', 'opportunity')
        ORDER BY d."createdAt" ASC
        LIMIT 200`,
      [holderIds],
    );
    return rows.map((r) => ({
      ...r,
      ownerUserId: Number(r.ownerUserId),
      deciderUserId: r.deciderUserId == null ? null : Number(r.deciderUserId),
    }));
  }

  async markReminded(id: string, deciderUserId: number): Promise<boolean> {
    const rows = await this.db.query(
      `UPDATE "product_hub_bet_decisions" SET "remindedAt" = now()
        WHERE "id" = $1 AND "status" = 'open' AND "deciderUserId" = $2 AND "remindedAt" IS NULL
        RETURNING "id"`,
      [id, deciderUserId],
    );
    return returnedRows(rows).length > 0;
  }

  async insert(row: NewBetDecision): Promise<string | null> {
    try {
      return await this.db.transaction(async (m) => {
        const [out] = await m.query(
          `INSERT INTO "product_hub_bet_decisions"
             ("ideaId", "ideaPieceId", "runId", "criterionKey", "deciderUserId", "reason",
              "answerEvidenceIds")
           VALUES ($1, $2, $3, $4, $5, $6, $7::uuid[]) RETURNING "id"`,
          [
            row.ideaId,
            row.ideaPieceId,
            row.runId,
            row.criterionKey,
            row.deciderUserId,
            row.reason,
            row.answerEvidenceIds,
          ],
        );
        await recordHubEvent(m, {
          kind: 'bet_decision_raised',
          ideaId: row.ideaId,
          actorKind: row.runId ? 'agent' : 'code',
          payload: {
            decisionId: out.id,
            criterionKey: row.criterionKey,
            deciderUserId: row.deciderUserId,
          },
        });
        return out.id as string;
      });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  async settle(
    id: string,
    patch: Parameters<BetDecisionStorePort['settle']>[1],
  ): Promise<boolean> {
    return this.db.transaction(async (m) => {
      const rows = returnedRows<{ ideaId: string; criterionKey: string }>(
        await m.query(
          `UPDATE "product_hub_bet_decisions"
              SET "status" = $2, "decidedByUserId" = $3, "note" = $4, "decidedAt" = now(),
                  "updatedAt" = now()
            WHERE "id" = $1 AND "status" = 'open'
            RETURNING "id", "ideaId", "criterionKey"`,
          [id, patch.status, patch.decidedByUserId, patch.note],
        ),
      );
      if (!rows.length) return false;
      await recordHubEvent(m, {
        kind: 'bet_decision_decided',
        ideaId: rows[0].ideaId,
        actorKind: patch.decidedByUserId ? 'person' : 'code',
        actorUserId: patch.decidedByUserId,
        payload: {
          decisionId: id,
          criterionKey: rows[0].criterionKey,
          status: patch.status,
        },
      });
      return true;
    });
  }
}
