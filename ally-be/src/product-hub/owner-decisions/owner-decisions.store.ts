import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { IDEA_LOCK_NAMESPACE } from '../pieces/pieces.constants';
import { SqlPieceTx, type PieceTx } from '../pieces/pieces.store';
import { newerNotesOf } from '../ranking/ranking.store';
import type { Rank } from '../ranking/ranking.rules';
import type {
  OwnerDecisionAssignee,
  OwnerDecisionOrigin,
  OwnerDecisionStatus,
} from './owner-decisions.constants';

export interface OwnerDecisionRow {
  id: string;
  /** `manual`: a person's idea (`ideaId`). `agent`: a Hub agent draft (`generatedDraftId`). */
  origin: OwnerDecisionOrigin;
  /** Set for `manual` rows only (CHECK in migration 1995920000000). */
  ideaId: string | null;
  /** Set for `agent` rows only; no FK until the generated-drafts table exists. */
  generatedDraftId: string | null;
  round: number;
  submittedBy: number | null;
  submittedAt: Date;
  status: OwnerDecisionStatus;
  decidedBy: number | null;
  decidedAt: Date | null;
  assignee: OwnerDecisionAssignee | null;
  assigneeUserId: number | null;
  assigneeSeenAt: Date | null;
  feedback: string | null;
  /** 12-28: the quick reason of a no; 12-29: also why it left the shelf undecided. */
  reason?: string | null;
  opportunityId: string | null;
}

/**
 * A row with what the Decisions list and the chat show beside it. The idea's fields are null on
 * an `agent` row: a generated draft has no creator.
 */
export interface OwnerDecisionListRow extends OwnerDecisionRow {
  title: string | null;
  /** 12-24: a manual row's idea in its creator's words, for the same reason. */
  ideaWords?: string | null;
  /** 12-22: an agent row's draft summary, so its Decisions card reads without opening it. */
  draftSummary?: string | null;
  ideaState: string | null;
  ownerUserId: number | null;
  ownerName: string | null;
  decidedByName: string | null;
  assigneeName: string | null;
  code: string | null;
  /** 12-28: what its place in Decisions was worked out from; null until it is judged. */
  rank?: Rank | null;
  /** 12-29: the one page a person's idea was sent with. */
  ideaPageId?: string | null;
  notNowAt?: Date | null;
  /** The newest note about the same thing since an agent's draft was written, and how many. */
  supportedAt?: Date | null;
  newNotes?: number;
}

/** A rejection's feedback, for the weekly generator's packer (both origins). */
export interface RejectionFeedbackRow {
  decisionId: string;
  origin: OwnerDecisionOrigin;
  ideaId: string | null;
  generatedDraftId: string | null;
  round: number;
  feedback: string;
  decidedBy: number | null;
  decidedAt: Date;
}

export interface DraftChangeRow {
  id: string;
  ideaId: string;
  userId: number | null;
  userName: string | null;
  body: string;
  status: 'working' | 'applied' | 'unchanged' | 'failed';
  reply: string | null;
  section: string | null;
  heading: string | null;
  version: number | null;
  createdAt: Date;
}

/** The claim a decision makes, inside the idea's lock. */
export type DecisionClaim =
  | {
      status: 'accepted';
      decidedBy: number;
      assignee: OwnerDecisionAssignee;
      assigneeUserId: number | null;
    }
  | {
      status: 'rejected';
      decidedBy: number;
      feedback: string;
      reason?: string | null;
    }
  | {
      /** 12-29: sent back to be written again: not a decision, so it leaves the list undecided. */
      status: 'withdrawn';
      decidedBy: number;
      feedback: string;
      reason: string;
    };

export interface OwnerDecisionStorePort {
  /** Every row of an idea, newest first. */
  forIdea(ideaId: string): Promise<OwnerDecisionListRow[]>;
  one(id: string): Promise<OwnerDecisionListRow | null>;
  /** Rows still waiting, oldest first. */
  waiting(limit: number): Promise<OwnerDecisionListRow[]>;
  /** Accepted rows someone else assigned to this person that they have not opened yet. */
  assignedTo(userId: number, limit: number): Promise<OwnerDecisionListRow[]>;
  /** What this person accepted or rejected, newest first. */
  decidedBy(userId: number, limit: number): Promise<OwnerDecisionListRow[]>;
  /**
   * Sends an idea: a new waiting row (round = one past the last). Null when one already waits
   * (the one-waiting index) or, with `firstOnly`, when the idea was ever sent. `pageId` (12-29): the
   * one page that passed the checks; null too when it is no longer the idea's latest.
   */
  submit(
    ideaId: string,
    by: number,
    opts: { firstOnly: boolean; pageId?: string },
  ): Promise<OwnerDecisionRow | null>;
  /**
   * The first decision wins: under the idea's lock, the row leaves `waiting` only if it still
   * waits; `then` runs in the same transaction (making the Opportunity, closing the idea) and its
   * throw undoes the claim. Null: someone decided first, or the row is gone.
   */
  decide<T>(
    id: string,
    ideaId: string,
    claim: DecisionClaim,
    then: (tx: PieceTx, m: EntityManager) => Promise<T>,
  ): Promise<{ row: OwnerDecisionRow; out: T } | null>;
  /**
   * As `decide`, for an `agent` row: locked on the generated draft, no idea transaction. `then`
   * runs in the same transaction and its throw undoes the claim.
   */
  decideGenerated<T>(
    id: string,
    generatedDraftId: string,
    claim: DecisionClaim,
    then: (m: EntityManager) => Promise<T>,
  ): Promise<{ row: OwnerDecisionRow; out: T } | null>;
  /** Rejections decided after `since`, oldest first, both origins. */
  rejectionFeedbackSince(
    since: Date,
    limit: number,
  ): Promise<RejectionFeedbackRow[]>;
  setOpportunity(
    m: EntityManager,
    id: string,
    opportunityId: string,
  ): Promise<void>;
  /** The creator closed the idea while it waited. */
  withdrawWaiting(ideaId: string): Promise<number>;
  markSeen(id: string, userId: number): Promise<boolean>;
  /** 12-28: put off (or brought back), only while it waits. False: it was decided. */
  setNotNow(id: string, userId: number, on: boolean): Promise<boolean>;
  names(ids: number[]): Promise<Map<number, string>>;
  /** Settings' product owners: the list, or the product owner alone when it is empty. */
  ownerIds(): Promise<number[]>;

  insertChange(row: {
    ideaId: string;
    userId: number;
    body: string;
  }): Promise<string>;
  finishChange(
    id: string,
    patch: {
      status: DraftChangeRow['status'];
      reply: string | null;
      section?: string | null;
      heading?: string | null;
      version?: number | null;
    },
  ): Promise<void>;
  changes(ideaId: string, limit: number): Promise<DraftChangeRow[]>;
  reapChanges(ideaId: string, before: Date): Promise<void>;
}

export const OWNER_DECISION_STORE = Symbol('OWNER_DECISION_STORE');

/**
 * Every read ends `WHERE … AND <filter>`: an `agent` row has no idea, so the idea is LEFT JOINed
 * and only a manual row whose idea is gone (archived) is left out.
 */
const LIST_SQL = `
  SELECT d."id", d."origin", d."ideaId", d."generatedDraftId", d."round", d."submittedBy", d."submittedAt", d."status",
         d."decidedBy", d."decidedAt", d."assignee", d."assigneeUserId", d."assigneeSeenAt",
         d."feedback", d."reason", d."opportunityId", d."ideaPageId",
         COALESCE(i."title", g."title") AS "title", g."summary" AS "draftSummary", left(i."words", 400) AS "ideaWords",
         i."state" AS "ideaState", i."ownerUserId",
         ou."name" AS "ownerName", du."name" AS "decidedByName", au."name" AS "assigneeName",
         o."code", COALESCE(g."rank", d."rank") AS "rank", d."notNowAt",
         nw."supportedAt", COALESCE(nw."newNotes", 0) AS "newNotes"
    FROM "product_hub_owner_decisions" d
    LEFT JOIN "product_hub_ideas" i ON i."id" = d."ideaId" AND i."archivedAt" IS NULL
    -- Chunk 13g: an agent row takes its title from its generated draft.
    LEFT JOIN "product_hub_generated_drafts" g ON g."id" = d."generatedDraftId"
    LEFT JOIN "users" ou ON ou."id" = i."ownerUserId"
    LEFT JOIN "users" du ON du."id" = d."decidedBy"
    LEFT JOIN "users" au ON au."id" = d."assigneeUserId"
    LEFT JOIN "product_hub_opportunities" o ON o."id" = d."opportunityId"
    LEFT JOIN LATERAL (SELECT max(nt."createdAt") AS "supportedAt",
                              count(DISTINCT nt."noteId")::int AS "newNotes" ${newerNotesOf('g')}) nw
           ON d."status" = 'waiting'
   WHERE (d."ideaId" IS NULL OR i."id" IS NOT NULL)`;

const ROW_COLUMNS = `"id", "origin", "ideaId", "generatedDraftId", "round", "submittedBy", "submittedAt", "status", "decidedBy",
  "decidedAt", "assignee", "assigneeUserId", "assigneeSeenAt", "feedback", "opportunityId"`;

@Injectable()
export class OwnerDecisionStore implements OwnerDecisionStorePort {
  constructor(private readonly dataSource: DataSource) {}

  async forIdea(ideaId: string): Promise<OwnerDecisionListRow[]> {
    return this.dataSource.query(
      `${LIST_SQL} AND d."ideaId" = $1 ORDER BY d."round" DESC, d."submittedAt" DESC`,
      [ideaId],
    );
  }

  async one(id: string): Promise<OwnerDecisionListRow | null> {
    const [row] = await this.dataSource.query(`${LIST_SQL} AND d."id" = $1`, [
      id,
    ]);
    return row ?? null;
  }

  async waiting(limit: number): Promise<OwnerDecisionListRow[]> {
    return this.dataSource.query(
      `${LIST_SQL} AND d."status" = 'waiting' ORDER BY d."submittedAt" ASC LIMIT $1`,
      [limit],
    );
  }

  async assignedTo(
    userId: number,
    limit: number,
  ): Promise<OwnerDecisionListRow[]> {
    return this.dataSource.query(
      `${LIST_SQL}
          AND d."status" = 'accepted' AND d."assignee" = 'person'
          AND d."assigneeUserId" = $1 AND d."assigneeSeenAt" IS NULL
          AND d."decidedBy" IS DISTINCT FROM $1
        ORDER BY d."decidedAt" DESC LIMIT $2`,
      [userId, limit],
    );
  }

  async decidedBy(
    userId: number,
    limit: number,
  ): Promise<OwnerDecisionListRow[]> {
    return this.dataSource.query(
      `${LIST_SQL}
          AND d."status" IN ('accepted', 'rejected') AND d."decidedBy" = $1
        ORDER BY d."decidedAt" DESC LIMIT $2`,
      [userId, limit],
    );
  }

  async submit(
    ideaId: string,
    by: number,
    opts: { firstOnly: boolean; pageId?: string },
  ) {
    if (!opts.pageId)
      return this.send(this.dataSource, ideaId, by, opts.firstOnly, null);
    const pageId = opts.pageId;
    return this.dataSource.transaction(async (m) => {
      // The lock a new check takes, so what is sent is what passed.
      await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
        IDEA_LOCK_NAMESPACE,
        ideaId,
      ]);
      const [last] = await m.query(
        `SELECT "id", "passed" FROM "product_hub_idea_pages"
          WHERE "ideaId" = $1 ORDER BY "createdAt" DESC, "id" LIMIT 1`,
        [ideaId],
      );
      return last?.id === pageId && last.passed
        ? this.send(m, ideaId, by, opts.firstOnly, pageId)
        : null;
    });
  }

  private async send(
    db: Pick<EntityManager, 'query'>,
    ideaId: string,
    by: number,
    firstOnly: boolean,
    pageId: string | null,
  ) {
    const rows: OwnerDecisionRow[] = await db.query(
      `INSERT INTO "product_hub_owner_decisions" ("ideaId", "round", "submittedBy", "submittedAt", "ideaPageId")
       SELECT $1::uuid,
              COALESCE((SELECT MAX("round") FROM "product_hub_owner_decisions" WHERE "ideaId" = $1::uuid), 0) + 1,
              $2, now(), $4::uuid
        WHERE ($3::boolean = false
               -- "Automatic": never sent, or the last round was withdrawn (closed while waiting).
               OR COALESCE((SELECT "status" FROM "product_hub_owner_decisions"
                             WHERE "ideaId" = $1::uuid ORDER BY "round" DESC LIMIT 1),
                           'withdrawn') = 'withdrawn')
       ON CONFLICT ("ideaId") WHERE "status" = 'waiting' DO NOTHING
       RETURNING ${ROW_COLUMNS}`,
      [ideaId, by, firstOnly, pageId],
    );
    return rows[0] ?? null;
  }

  async decide<T>(
    id: string,
    ideaId: string,
    claim: DecisionClaim,
    then: (tx: PieceTx, m: EntityManager) => Promise<T>,
  ) {
    return this.dataSource.transaction(async (m) => {
      const row = await this.claim(m, id, 'ideaId', ideaId, claim);
      if (!row) return null;
      const out = await then(new SqlPieceTx(m, ideaId), m);
      return { row, out };
    });
  }

  async decideGenerated<T>(
    id: string,
    generatedDraftId: string,
    claim: DecisionClaim,
    then: (m: EntityManager) => Promise<T>,
  ) {
    return this.dataSource.transaction(async (m) => {
      const row = await this.claim(
        m,
        id,
        'generatedDraftId',
        generatedDraftId,
        claim,
      );
      if (!row) return null;
      return { row, out: await then(m) };
    });
  }

  /** Under the subject's lock, the row leaves `waiting` once. Null: someone decided first. */
  private async claim(
    m: EntityManager,
    id: string,
    column: 'ideaId' | 'generatedDraftId',
    subject: string,
    claim: DecisionClaim,
  ): Promise<OwnerDecisionRow | null> {
    await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
      IDEA_LOCK_NAMESPACE,
      subject,
    ]);
    const rows: OwnerDecisionRow[] = await m.query(
      `UPDATE "product_hub_owner_decisions"
          SET "status" = $3, "decidedBy" = $4, "decidedAt" = now(),
              "assignee" = $5, "assigneeUserId" = $6, "feedback" = $7, "reason" = $8,
              "updatedAt" = now()
        WHERE "id" = $1 AND "${column}" = $2 AND "status" = 'waiting'
        RETURNING ${ROW_COLUMNS}`,
      [
        id,
        subject,
        claim.status,
        claim.decidedBy,
        claim.status === 'accepted' ? claim.assignee : null,
        claim.status === 'accepted' ? claim.assigneeUserId : null,
        claim.status === 'accepted' ? null : claim.feedback,
        claim.status === 'accepted' ? null : (claim.reason ?? null),
      ],
    );
    // TypeORM returns [rows, count] for UPDATE … RETURNING on Postgres.
    const list = (
      Array.isArray(rows[0]) ? rows[0] : rows
    ) as OwnerDecisionRow[];
    return list[0] ?? null;
  }

  async rejectionFeedbackSince(
    since: Date,
    limit: number,
  ): Promise<RejectionFeedbackRow[]> {
    return this.dataSource.query(
      `SELECT "id" AS "decisionId", "origin", "ideaId", "generatedDraftId", "round",
              "feedback", "decidedBy", "decidedAt"
         FROM "product_hub_owner_decisions"
        WHERE "status" = 'rejected' AND "feedback" IS NOT NULL AND "decidedAt" > $1
        ORDER BY "decidedAt" ASC, "id" ASC LIMIT $2`,
      [since, limit],
    );
  }

  async setOpportunity(m: EntityManager, id: string, opportunityId: string) {
    await m.query(
      `UPDATE "product_hub_owner_decisions" SET "opportunityId" = $2, "updatedAt" = now() WHERE "id" = $1`,
      [id, opportunityId],
    );
  }

  async withdrawWaiting(ideaId: string) {
    const out = await this.dataSource.query(
      `UPDATE "product_hub_owner_decisions"
          SET "status" = 'withdrawn', "updatedAt" = now()
        WHERE "ideaId" = $1 AND "status" = 'waiting'`,
      [ideaId],
    );
    return Array.isArray(out) ? Number(out[1] ?? 0) : 0;
  }

  async markSeen(id: string, userId: number) {
    const out = await this.dataSource.query(
      `UPDATE "product_hub_owner_decisions"
          SET "assigneeSeenAt" = now(), "updatedAt" = now()
        WHERE "id" = $1 AND "assigneeUserId" = $2 AND "assigneeSeenAt" IS NULL`,
      [id, userId],
    );
    return Array.isArray(out) ? Number(out[1] ?? 0) > 0 : false;
  }

  async setNotNow(id: string, userId: number, on: boolean) {
    const out = await this.dataSource.query(
      `UPDATE "product_hub_owner_decisions"
          SET "notNowAt" = CASE WHEN $3 THEN now() END, "notNowBy" = CASE WHEN $3 THEN $2::int END,
              "updatedAt" = now()
        WHERE "id" = $1 AND "status" = 'waiting'`,
      [id, userId, on],
    );
    return Array.isArray(out) ? Number(out[1] ?? 0) > 0 : false;
  }

  async ownerIds() {
    const [row] = await this.dataSource.query(
      `SELECT "decisionOwnerUserIds", "productOwnerUserId" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    if (!row) return [];
    const list = ((row.decisionOwnerUserIds as number[] | null) ?? []).map(
      Number,
    );
    if (list.length) return list;
    return row.productOwnerUserId ? [Number(row.productOwnerUserId)] : [];
  }

  async names(ids: number[]) {
    const clean = [...new Set(ids.filter((n) => Number.isInteger(n)))];
    if (!clean.length) return new Map<number, string>();
    const rows: { id: number; name: string }[] = await this.dataSource.query(
      `SELECT "id", "name" FROM "users" WHERE "id" = ANY($1)`,
      [clean],
    );
    return new Map(rows.map((r) => [Number(r.id), r.name]));
  }

  async insertChange(row: { ideaId: string; userId: number; body: string }) {
    const [out] = await this.dataSource.query(
      `INSERT INTO "product_hub_draft_changes" ("ideaId", "userId", "body") VALUES ($1, $2, $3) RETURNING "id"`,
      [row.ideaId, row.userId, row.body],
    );
    return out.id as string;
  }

  async finishChange(
    id: string,
    patch: {
      status: DraftChangeRow['status'];
      reply: string | null;
      section?: string | null;
      heading?: string | null;
      version?: number | null;
    },
  ) {
    await this.dataSource.query(
      `UPDATE "product_hub_draft_changes"
          SET "status" = $2, "reply" = $3, "section" = $4, "heading" = $5, "version" = $6,
              "updatedAt" = now()
        WHERE "id" = $1`,
      [
        id,
        patch.status,
        patch.reply,
        patch.section ?? null,
        patch.heading ?? null,
        patch.version ?? null,
      ],
    );
  }

  async changes(ideaId: string, limit: number) {
    return this.dataSource.query(
      `SELECT c."id", c."ideaId", c."userId", u."name" AS "userName", c."body", c."status",
              c."reply", c."section", c."heading", c."version", c."createdAt"
         FROM "product_hub_draft_changes" c
         LEFT JOIN "users" u ON u."id" = c."userId"
        WHERE c."ideaId" = $1
        ORDER BY c."createdAt" DESC LIMIT $2`,
      [ideaId, limit],
    ) as Promise<DraftChangeRow[]>;
  }

  async reapChanges(ideaId: string, before: Date) {
    await this.dataSource.query(
      `UPDATE "product_hub_draft_changes" SET "status" = 'failed', "updatedAt" = now()
        WHERE "ideaId" = $1 AND "status" = 'working' AND "createdAt" < $2`,
      [ideaId, before],
    );
  }
}
