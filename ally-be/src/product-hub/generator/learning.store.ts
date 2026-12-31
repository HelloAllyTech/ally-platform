import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { returnedRows } from '../front-door/hub-events';
import type { AgentProposalKind } from '../entity/product-hub-agent-proposal.entity';
import type { AcceptedItem, DecidedItem } from './learning.rules';

export type AgentProposalStatus =
  | 'proposed'
  | 'applied'
  | 'dismissed'
  | 'not_yet'
  | 'made_bet'
  | 'not_strategy';

export interface AgentProposalRow {
  id: string;
  kind: AgentProposalKind;
  subject: string;
  payload: Record<string, unknown>;
  status: AgentProposalStatus;
  askAgainAt: Date | null;
  strategyCardId: string | null;
  decidedBy: number | null;
  decidedAt: Date | null;
  createdAt: Date;
}

export const LEARNING_STORE = Symbol('LEARNING_STORE');

/** Piece 10: the learning job's reads over the Hub agent's decisions, and its proposals. */
export interface LearningStorePort {
  decided(since: Date): Promise<DecidedItem[]>;
  decisionsSince(since: Date): Promise<number>;
  accepted(): Promise<AcceptedItem[]>;
  acceptedLaneIds(since: Date): Promise<Set<string>>;
  firstCandidatesAt(): Promise<Date | null>;
  lastOf(
    kind: AgentProposalKind,
    subject?: string,
  ): Promise<AgentProposalRow | null>;
  open(now: Date): Promise<AgentProposalRow[]>;
  proposal(id: string): Promise<AgentProposalRow | null>;
  insert(row: {
    kind: AgentProposalKind;
    subject: string;
    payload: Record<string, unknown>;
    status?: AgentProposalStatus;
    strategyCardId?: string | null;
  }): Promise<string>;
  /** Moves a proposal on, once: only from `from`. Null when it had already moved. */
  decide(
    id: string,
    from: AgentProposalStatus[],
    to: AgentProposalStatus,
    userId: number,
    extra?: { askAgainAt?: Date | null; strategyCardId?: string | null },
  ): Promise<AgentProposalRow | null>;
}

const SELECT = `
  SELECT "id", "kind", "subject", "payload", "status", "askAgainAt", "strategyCardId", "decidedBy",
         "decidedAt", "createdAt"
    FROM "product_hub_agent_proposals"`;

/** What a draft's evidence came from. Context (CONTEXT_SOURCES) is left out. */
const SOURCES = `
  (SELECT COALESCE(array_agg(DISTINCT s."source"), '{}')
     FROM "product_hub_draft_signals" s
    WHERE s."draftId" = g."id" AND s."source" NOT IN ('codebase', 'context_library', 'watch_list'))`;

@Injectable()
export class LearningStore implements LearningStorePort {
  constructor(private readonly db: DataSource) {}

  // A 👍 by nobody is the agent's own pick (12-24), so it never counts as a person's.
  async decided(since: Date): Promise<DecidedItem[]> {
    const rows = await this.db.query(
      `SELECT g."themeKey", g."bucket", g."laneId",
              COALESCE(g."reactionReason",
                (SELECT d."reason" FROM "product_hub_owner_decisions" d
                  WHERE d."generatedDraftId" = g."id" AND d."status" = 'rejected' LIMIT 1)) AS "reason",
              (g."state" = 'accepted'
                OR (g."reaction" = 'up' AND g."reactedBy" IS NOT NULL AND g."state" NOT IN ('rejected', 'dropped'))) AS "liked",
              (SELECT count(DISTINCT s."sourceRef")::int
                 FROM "product_hub_draft_signals" s
                WHERE s."draftId" = g."id" AND s."source" NOT IN ('codebase', 'context_library', 'watch_list')) AS "signalCount",
              ${SOURCES} AS "sources"
         FROM "product_hub_generated_drafts" g
        WHERE (g."reaction" = 'down'
            OR (g."reaction" = 'up' AND g."reactedBy" IS NOT NULL AND g."state" NOT IN ('waiting', 'lapsed'))
            OR g."state" IN ('accepted', 'rejected'))
          AND COALESCE(g."decidedAt", g."reactedAt") >= $1`,
      [since],
    );
    return rows.map((r: DecidedItem) => ({
      ...r,
      liked: !!r.liked,
      signalCount: Number(r.signalCount ?? 0),
      sources: r.sources ?? [],
    }));
  }

  async decisionsSince(since: Date): Promise<number> {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_generated_drafts" g
        WHERE (g."reaction" = 'down'
            OR (g."reaction" = 'up' AND g."reactedBy" IS NOT NULL AND g."state" NOT IN ('waiting', 'lapsed'))
            OR g."state" IN ('accepted', 'rejected'))
          AND COALESCE(g."decidedAt", g."reactedAt") >= $1`,
      [since],
    );
    return Number(row?.n ?? 0);
  }

  async accepted(): Promise<AcceptedItem[]> {
    const rows = await this.db.query(
      `SELECT g."themeKey", g."title", g."bucket", ${SOURCES} AS "sources"
         FROM "product_hub_generated_drafts" g
        WHERE g."state" = 'accepted' AND g."bucket" IS NOT NULL`,
    );
    return rows.map((r: AcceptedItem) => ({ ...r, sources: r.sources ?? [] }));
  }

  async acceptedLaneIds(since: Date): Promise<Set<string>> {
    const rows: { laneId: string }[] = await this.db.query(
      `SELECT DISTINCT "laneId" FROM "product_hub_generated_drafts"
        WHERE "state" = 'accepted' AND "laneId" IS NOT NULL AND "decidedAt" >= $1`,
      [since],
    );
    return new Set(rows.map((r) => r.laneId));
  }

  async firstCandidatesAt(): Promise<Date | null> {
    const [row] = await this.db.query(
      `SELECT min("createdAt") AS "at" FROM "product_hub_generated_drafts" WHERE "card" IS NOT NULL`,
    );
    return row?.at ? new Date(row.at) : null;
  }

  async lastOf(
    kind: AgentProposalKind,
    subject?: string,
  ): Promise<AgentProposalRow | null> {
    const rows = await this.db.query(
      `${SELECT} WHERE "kind" = $1 AND ($2::varchar IS NULL OR "subject" = $2::varchar)
        ORDER BY "createdAt" DESC LIMIT 1`,
      [kind, subject ?? null],
    );
    return rows[0] ?? null;
  }

  open(now: Date): Promise<AgentProposalRow[]> {
    return this.db.query(
      `${SELECT}
        WHERE "kind" IN ('bar', 'source_weight', 'theme_bucket', 'strategy')
          AND ("status" = 'proposed' OR ("status" = 'not_yet' AND "askAgainAt" <= $1))
        ORDER BY "createdAt" ASC LIMIT 50`,
      [now],
    );
  }

  async proposal(id: string): Promise<AgentProposalRow | null> {
    const rows = await this.db.query(`${SELECT} WHERE "id" = $1`, [id]);
    return rows[0] ?? null;
  }

  async insert(row: Parameters<LearningStorePort['insert']>[0]) {
    const out = await this.db.query(
      `INSERT INTO "product_hub_agent_proposals" ("kind", "subject", "payload", "status", "strategyCardId")
       VALUES ($1, $2, $3::jsonb, $4, $5) RETURNING "id"`,
      [
        row.kind,
        row.subject.slice(0, 120),
        JSON.stringify(row.payload),
        row.status ?? 'proposed',
        row.strategyCardId ?? null,
      ],
    );
    return returnedRows<{ id: string }>(out)[0].id;
  }

  async decide(
    id: string,
    from: AgentProposalStatus[],
    to: AgentProposalStatus,
    userId: number,
    extra: { askAgainAt?: Date | null; strategyCardId?: string | null } = {},
  ): Promise<AgentProposalRow | null> {
    const out = await this.db.query(
      `UPDATE "product_hub_agent_proposals"
          SET "status" = $3, "decidedBy" = $4, "decidedAt" = now(),
              "askAgainAt" = $5, "strategyCardId" = COALESCE($6, "strategyCardId")
        WHERE "id" = $1 AND "status" = ANY($2::varchar[])
        RETURNING "id"`,
      [
        id,
        from,
        to,
        userId,
        extra.askAgainAt ?? null,
        extra.strategyCardId ?? null,
      ],
    );
    if (!returnedRows(out).length) return null;
    return this.proposal(id);
  }
}
