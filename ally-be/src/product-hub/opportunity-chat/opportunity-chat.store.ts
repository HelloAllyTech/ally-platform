import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface ChatSuggestionRow {
  section: string;
  heading: string;
  markdown: string;
  /** The section's Markdown when it was suggested, so the chat can show what changes. */
  before?: string;
  note: string | null;
  version: number;
}

export interface ChatTurnRow {
  id: string;
  ideaId: string;
  code: string;
  userId: number | null;
  userName: string | null;
  body: string;
  status: 'working' | 'answered' | 'failed';
  answer: string | null;
  citations: unknown[] | null;
  suggestion: ChatSuggestionRow | null;
  createdAt: Date;
}

export interface OpportunityChatStorePort {
  idea(ideaId: string): Promise<{
    id: string;
    state: string;
    ownerUserId: number;
    archivedAt: Date | null;
  } | null>;
  userName(userId: number): Promise<string | null>;
  turns(code: string, limit: number): Promise<ChatTurnRow[]>;
  insert(turn: {
    ideaId: string;
    code: string;
    userId: number;
    body: string;
  }): Promise<string>;
  answer(
    id: string,
    out: {
      status: 'answered' | 'failed';
      text: string | null;
      citations: unknown[];
      runId: string | null;
      suggestion: ChatSuggestionRow | null;
    },
  ): Promise<void>;
  reapWorking(code: string, before: Date): Promise<void>;
}

export const OPPORTUNITY_CHAT_STORE = Symbol('OPPORTUNITY_CHAT_STORE');

/** `product_hub_opportunity_chat`: the only table this writes. */
@Injectable()
export class OpportunityChatStore implements OpportunityChatStorePort {
  constructor(private readonly ds: DataSource) {}

  async idea(ideaId: string) {
    const rows = await this.ds.query(
      `SELECT "id", "state", "ownerUserId", "archivedAt" FROM "product_hub_ideas" WHERE "id" = $1`,
      [ideaId],
    );
    return rows[0] ?? null;
  }

  async userName(userId: number): Promise<string | null> {
    const rows = await this.ds.query(
      `SELECT "name" FROM "users" WHERE "id" = $1`,
      [userId],
    );
    return rows[0]?.name ?? null;
  }

  async turns(code: string, limit: number): Promise<ChatTurnRow[]> {
    return this.ds.query(
      `SELECT * FROM (
         SELECT c."id", c."ideaId", c."code", c."userId", u."name" AS "userName", c."body",
                c."status", c."answer", c."citations", c."suggestion", c."createdAt"
           FROM "product_hub_opportunity_chat" c
           LEFT JOIN "users" u ON u."id" = c."userId"
          WHERE c."code" = $1
          ORDER BY c."createdAt" DESC
          LIMIT $2) t
        ORDER BY t."createdAt" ASC`,
      [code, limit],
    );
  }

  async insert(turn: {
    ideaId: string;
    code: string;
    userId: number;
    body: string;
  }): Promise<string> {
    const rows = await this.ds.query(
      `INSERT INTO "product_hub_opportunity_chat" ("ideaId", "code", "userId", "body")
       VALUES ($1, $2, $3, $4) RETURNING "id"`,
      [turn.ideaId, turn.code, turn.userId, turn.body],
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
      suggestion: ChatSuggestionRow | null;
    },
  ): Promise<void> {
    await this.ds.query(
      `UPDATE "product_hub_opportunity_chat"
          SET "status" = $2, "answer" = $3, "citations" = $4, "runId" = $5, "suggestion" = $6,
              "updatedAt" = now()
        WHERE "id" = $1`,
      [
        id,
        out.status,
        out.text?.slice(0, 4000) ?? null,
        JSON.stringify(out.citations ?? []),
        out.runId,
        out.suggestion ? JSON.stringify(out.suggestion) : null,
      ],
    );
  }

  async reapWorking(code: string, before: Date): Promise<void> {
    await this.ds.query(
      `UPDATE "product_hub_opportunity_chat" SET "status" = 'failed', "updatedAt" = now()
        WHERE "code" = $1 AND "status" = 'working' AND "createdAt" < $2`,
      [code, before],
    );
  }
}
