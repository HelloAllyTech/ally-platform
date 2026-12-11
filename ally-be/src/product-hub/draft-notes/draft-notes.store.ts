import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** An idea as the draft's margin needs it. */
export interface DraftIdeaRow {
  id: string;
  title: string;
  state: string;
  ownerUserId: number;
  archivedAt: Date | null;
  ownerName?: string | null;
}

export interface DraftNoteRow {
  id: string;
  ideaId: string;
  parentId: string | null;
  pieceId: string | null;
  quote: string | null;
  kind: 'hub' | 'comment';
  userId: number | null;
  userName: string | null;
  body: string;
  hubStatus: 'working' | 'answered' | 'failed' | null;
  hubAnswer: string | null;
  hubCitations: unknown[] | null;
  resolvedAt: Date | null;
  resolvedBy: number | null;
  createdAt: Date;
}

export interface NewDraftNote {
  ideaId: string;
  parentId: string | null;
  pieceId: string | null;
  quote: string | null;
  kind: 'hub' | 'comment';
  userId: number;
  body: string;
  hubStatus: 'working' | null;
}

export interface DraftNotesStorePort {
  idea(ideaId: string): Promise<DraftIdeaRow | null>;
  pieceName(ideaId: string, pieceId: string): Promise<string | null>;
  notes(ideaId: string): Promise<DraftNoteRow[]>;
  note(id: string): Promise<DraftNoteRow | null>;
  insert(note: NewDraftNote): Promise<string>;
  answer(
    id: string,
    out: {
      status: 'answered' | 'failed';
      text: string | null;
      citations: unknown[];
      runId: string | null;
    },
  ): Promise<void>;
  /** Notes still `working` from before `before` fail (a deploy cut their run). */
  reapWorking(ideaId: string, before: Date): Promise<void>;
  resolve(id: string, userId: number): Promise<boolean>;
}

export const DRAFT_NOTES_STORE = Symbol('DRAFT_NOTES_STORE');

/** `product_hub_draft_notes`: the only table this writes. */
@Injectable()
export class DraftNotesStore implements DraftNotesStorePort {
  constructor(private readonly ds: DataSource) {}

  async idea(ideaId: string): Promise<DraftIdeaRow | null> {
    const rows = await this.ds.query(
      `SELECT i."id", i."title", i."state", i."ownerUserId", i."archivedAt", u."name" AS "ownerName"
         FROM "product_hub_ideas" i LEFT JOIN "users" u ON u."id" = i."ownerUserId"
        WHERE i."id" = $1`,
      [ideaId],
    );
    return rows[0] ?? null;
  }

  async pieceName(ideaId: string, pieceId: string): Promise<string | null> {
    const rows = await this.ds.query(
      `SELECT p."name" FROM "product_hub_idea_pieces" ip
         JOIN "product_hub_pieces" p ON p."id" = ip."pieceId"
        WHERE ip."ideaId" = $1 AND (ip."id" = $2 OR ip."pieceId" = $2)
        LIMIT 1`,
      [ideaId, pieceId],
    );
    return rows[0]?.name ?? null;
  }

  async notes(ideaId: string): Promise<DraftNoteRow[]> {
    return this.ds.query(
      `${SELECT} WHERE n."ideaId" = $1 ORDER BY n."createdAt" ASC`,
      [ideaId],
    );
  }

  async note(id: string): Promise<DraftNoteRow | null> {
    const rows = await this.ds.query(`${SELECT} WHERE n."id" = $1`, [id]);
    return rows[0] ?? null;
  }

  async insert(n: NewDraftNote): Promise<string> {
    const rows = await this.ds.query(
      `INSERT INTO "product_hub_draft_notes"
         ("ideaId", "parentId", "pieceId", "quote", "kind", "userId", "body", "hubStatus")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING "id"`,
      [
        n.ideaId,
        n.parentId,
        n.pieceId,
        n.quote,
        n.kind,
        n.userId,
        n.body,
        n.hubStatus,
      ],
    );
    return rows[0].id;
  }

  async answer(
    id: string,
    out: {
      status: 'answered' | 'failed';
      text: string | null;
      citations: unknown[];
      runId: string | null;
    },
  ): Promise<void> {
    await this.ds.query(
      `UPDATE "product_hub_draft_notes"
          SET "hubStatus" = $2, "hubAnswer" = $3, "hubCitations" = $4::jsonb,
              "hubRunId" = $5, "updatedAt" = now()
        WHERE "id" = $1 AND "hubStatus" = 'working'`,
      [
        id,
        out.status,
        out.text,
        JSON.stringify(out.citations ?? []),
        out.runId,
      ],
    );
  }

  async reapWorking(ideaId: string, before: Date): Promise<void> {
    await this.ds.query(
      `UPDATE "product_hub_draft_notes" SET "hubStatus" = 'failed', "updatedAt" = now()
        WHERE "ideaId" = $1 AND "hubStatus" = 'working' AND "createdAt" < $2`,
      [ideaId, before],
    );
  }

  async resolve(id: string, userId: number): Promise<boolean> {
    const rows = await this.ds.query(
      `UPDATE "product_hub_draft_notes" SET "resolvedAt" = now(), "resolvedBy" = $2, "updatedAt" = now()
        WHERE "id" = $1 AND "parentId" IS NULL AND "resolvedAt" IS NULL RETURNING "id"`,
      [id, userId],
    );
    return (Array.isArray(rows[0]) ? rows[0] : rows).length > 0;
  }
}

const SELECT = `
  SELECT n."id", n."ideaId", n."parentId", n."pieceId", n."quote", n."kind", n."userId",
         u."name" AS "userName",
         n."body", n."hubStatus", n."hubAnswer", n."hubCitations", n."resolvedAt",
         n."resolvedBy", n."createdAt"
    FROM "product_hub_draft_notes" n
    LEFT JOIN "users" u ON u."id" = n."userId"`;
