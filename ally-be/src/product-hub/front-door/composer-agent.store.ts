import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ActionResult } from './composer-agent.rules';
import { returnedRows } from './hub-events';

export interface ComposerTurnRow {
  id: string;
  askerUserId: number;
  ideaId: string | null;
  questionId: string | null;
  words: string;
  source: string;
  mode: 'agent' | 'rule';
  actions: ActionResult[];
  reply: string | null;
  model: string | null;
  error: string | null;
  createdAt: Date;
}

export interface OtherIdeaRow {
  id: string;
  title: string;
  words: string;
}

/** Reads and writes for the composer agent's turn log (chunk 10f). Hub tables only. */
export interface ComposerAgentStorePort {
  composerAgentOn(): Promise<boolean>;
  agentCallsSince(userId: number, since: Date): Promise<number>;
  insertTurn(row: Omit<ComposerTurnRow, 'id' | 'createdAt'>): Promise<string>;
  turn(id: string): Promise<ComposerTurnRow | null>;
  setActions(id: string, actions: ActionResult[]): Promise<void>;
  /** The asker's latest turn in this chat (on Home with no idea: their latest turn since `since`). */
  previousTurn(
    userId: number,
    ideaId: string | null,
    since: Date,
  ): Promise<ComposerTurnRow | null>;
  /** The asker's turns in one idea's chat, oldest first. */
  turnsForIdea(
    userId: number,
    ideaId: string,
    limit: number,
  ): Promise<ComposerTurnRow[]>;
  /** The asker's own open ideas other than `exceptId`, newest first. */
  otherIdeas(
    userId: number,
    exceptId: string | null,
    limit: number,
  ): Promise<OtherIdeaRow[]>;
}

export const COMPOSER_AGENT_STORE = Symbol('COMPOSER_AGENT_STORE');

const COLS = `"id", "askerUserId", "ideaId", "questionId", "words", "source", "mode", "actions",
  "reply", "model", "error", "createdAt"`;

@Injectable()
export class ComposerAgentStore implements ComposerAgentStorePort {
  constructor(private readonly db: DataSource) {}

  async composerAgentOn() {
    const rows = await this.db.query(
      `SELECT "composerAgent" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    return !!rows[0]?.composerAgent;
  }

  async agentCallsSince(userId: number, since: Date) {
    const rows = await this.db.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_composer_turns"
        WHERE "askerUserId" = $1 AND "mode" = 'agent' AND "createdAt" >= $2`,
      [userId, since],
    );
    return Number(rows[0]?.n ?? 0);
  }

  async insertTurn(row: Omit<ComposerTurnRow, 'id' | 'createdAt'>) {
    const rows = returnedRows<{ id: string }>(
      await this.db.query(
        `INSERT INTO "product_hub_composer_turns"
           ("askerUserId", "ideaId", "questionId", "words", "source", "mode", "actions",
            "reply", "model", "error")
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)
         RETURNING "id"`,
        [
          row.askerUserId,
          row.ideaId,
          row.questionId,
          row.words,
          row.source,
          row.mode,
          JSON.stringify(row.actions),
          row.reply,
          row.model,
          row.error?.slice(0, 500) ?? null,
        ],
      ),
    );
    return rows[0].id;
  }

  async turn(id: string) {
    const rows = await this.db.query(
      `SELECT ${COLS} FROM "product_hub_composer_turns" WHERE "id" = $1`,
      [id],
    );
    return (rows[0] as ComposerTurnRow) ?? null;
  }

  async setActions(id: string, actions: ActionResult[]) {
    await this.db.query(
      `UPDATE "product_hub_composer_turns" SET "actions" = $2::jsonb WHERE "id" = $1`,
      [id, JSON.stringify(actions)],
    );
  }

  async previousTurn(userId: number, ideaId: string | null, since: Date) {
    const rows = ideaId
      ? await this.db.query(
          `SELECT ${COLS} FROM "product_hub_composer_turns"
            WHERE "askerUserId" = $1 AND "ideaId" = $2
            ORDER BY "createdAt" DESC LIMIT 1`,
          [userId, ideaId],
        )
      : await this.db.query(
          `SELECT ${COLS} FROM "product_hub_composer_turns"
            WHERE "askerUserId" = $1 AND "createdAt" >= $2
            ORDER BY "createdAt" DESC LIMIT 1`,
          [userId, since],
        );
    return (rows[0] as ComposerTurnRow) ?? null;
  }

  async turnsForIdea(userId: number, ideaId: string, limit: number) {
    const rows = await this.db.query(
      `SELECT * FROM (
         SELECT ${COLS} FROM "product_hub_composer_turns"
          WHERE "askerUserId" = $1 AND "ideaId" = $2
          ORDER BY "createdAt" DESC LIMIT $3
       ) t ORDER BY "createdAt" ASC`,
      [userId, ideaId, limit],
    );
    return rows as ComposerTurnRow[];
  }

  async otherIdeas(userId: number, exceptId: string | null, limit: number) {
    const rows = await this.db.query(
      `SELECT "id", "title", "words" FROM "product_hub_ideas"
        WHERE "ownerUserId" = $1 AND "archivedAt" IS NULL AND "state" <> 'closed'
          AND ($2::uuid IS NULL OR "id" <> $2::uuid)
        ORDER BY "createdAt" DESC LIMIT $3`,
      [userId, exceptId, limit],
    );
    return rows as OtherIdeaRow[];
  }
}
