import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { returnedRows } from '../front-door/hub-events';
import type {
  DecisionAnswer,
  DecisionFormatConfig,
  DecisionOption,
  DecisionSource,
  NewDecisionCard,
} from './decision-cards.rules';

export interface DecisionCardRow {
  id: string;
  source: string;
  externalRef: string;
  recipientUserId: number;
  title: string;
  context: string;
  format: string;
  formatConfig: DecisionFormatConfig | null;
  options: DecisionOption[];
  recommendedKey: string | null;
  recommendedReason: string | null;
  sources: DecisionSource[];
  allowFreeText: boolean;
  allowNotSure: boolean;
  priority: string;
  status: 'open' | 'answered' | 'withdrawn';
  answer: DecisionAnswer | null;
  answeredBy: number | null;
  answeredAt: Date | null;
  skippedAt: Date | null;
  resumedAt: Date | null;
  resumeError: string | null;
  history: Array<{
    answer: DecisionAnswer;
    answeredBy: number | null;
    at: string;
  }>;
  createdAt: Date;
}

export const DECISION_CARD_STORE = Symbol('DECISION_CARD_STORE');

export interface DecisionCardStorePort {
  /** Inserts the card; when `(source, externalRef)` exists, returns that row and `created: false`. */
  insert(
    c: NewDecisionCard,
  ): Promise<{ row: DecisionCardRow; created: boolean }>;
  one(id: string): Promise<DecisionCardRow | null>;
  byRef(source: string, externalRef: string): Promise<DecisionCardRow | null>;
  open(userId: number): Promise<DecisionCardRow[]>;
  answered(userId: number, limit: number): Promise<DecisionCardRow[]>;
  /** Every card of theirs from one source, whatever its status, newest first. */
  bySource(userId: number, source: string): Promise<DecisionCardRow[]>;
  /** First answer wins: true only when this call moved the card from open to answered. */
  answer(id: string, userId: number, a: DecisionAnswer): Promise<boolean>;
  skip(id: string, userId: number): Promise<boolean>;
  /** Answered back to open; the earlier answer goes to `history`. */
  reopen(id: string, userId: number): Promise<boolean>;
  withdraw(source: string, externalRef: string): Promise<boolean>;
  markResumed(id: string, error: string | null): Promise<void>;
}

const COLS = `"id", "source", "externalRef", "recipientUserId", "title", "context", "format",
  "formatConfig", "options", "recommendedKey", "recommendedReason", "sources", "allowFreeText",
  "allowNotSure", "priority", "status", "answer",
  "answeredBy", "answeredAt", "skippedAt", "resumedAt", "resumeError", "history", "createdAt"`;

@Injectable()
export class DecisionCardStore implements DecisionCardStorePort {
  constructor(private readonly dataSource: DataSource) {}

  async insert(c: NewDecisionCard) {
    const recommended = c.options.find((o) => o.recommended);
    const rows: DecisionCardRow[] = await this.dataSource.query(
      `INSERT INTO "product_hub_decision_cards"
         ("source", "externalRef", "recipientUserId", "title", "context", "options", "recommendedKey",
          "recommendedReason", "sources", "allowFreeText", "priority", "format", "formatConfig",
          "allowNotSure")
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9::jsonb, $10, $11, $12, $13::jsonb, $14)
       ON CONFLICT ("source", "externalRef") DO NOTHING
       RETURNING ${COLS}`,
      [
        c.source,
        c.externalRef,
        c.recipientUserId,
        c.title.trim(),
        c.context ?? '',
        JSON.stringify(c.options),
        recommended?.key ?? null,
        recommended ? (c.recommendedReason ?? '').trim() : null,
        JSON.stringify(c.sources),
        c.allowFreeText ?? false,
        c.priority ?? 'normal',
        c.format ?? 'pick_one',
        c.formatConfig ? JSON.stringify(c.formatConfig) : null,
        c.allowNotSure ?? false,
      ],
    );
    if (rows[0]) return { row: rows[0], created: true };
    const [existing] = await this.dataSource.query(
      `SELECT ${COLS} FROM "product_hub_decision_cards" WHERE "source" = $1 AND "externalRef" = $2`,
      [c.source, c.externalRef],
    );
    return { row: existing as DecisionCardRow, created: false };
  }

  async byRef(source: string, externalRef: string) {
    const [row] = await this.dataSource.query(
      `SELECT ${COLS} FROM "product_hub_decision_cards" WHERE "source" = $1 AND "externalRef" = $2`,
      [source, externalRef],
    );
    return (row as DecisionCardRow) ?? null;
  }

  async one(id: string) {
    const [row] = await this.dataSource.query(
      `SELECT ${COLS} FROM "product_hub_decision_cards" WHERE "id" = $1`,
      [id],
    );
    return (row as DecisionCardRow) ?? null;
  }

  open(userId: number): Promise<DecisionCardRow[]> {
    return this.dataSource.query(
      `SELECT ${COLS} FROM "product_hub_decision_cards"
        WHERE "recipientUserId" = $1 AND "status" = 'open'`,
      [userId],
    );
  }

  answered(userId: number, limit: number): Promise<DecisionCardRow[]> {
    return this.dataSource.query(
      `SELECT ${COLS} FROM "product_hub_decision_cards"
        WHERE "recipientUserId" = $1 AND "status" = 'answered'
        ORDER BY "answeredAt" DESC LIMIT $2`,
      [userId, limit],
    );
  }

  bySource(userId: number, source: string): Promise<DecisionCardRow[]> {
    return this.dataSource.query(
      `SELECT ${COLS} FROM "product_hub_decision_cards"
        WHERE "recipientUserId" = $1 AND "source" = $2
        ORDER BY "createdAt" DESC`,
      [userId, source],
    );
  }

  async answer(id: string, userId: number, a: DecisionAnswer) {
    const res = await this.dataSource.query(
      `UPDATE "product_hub_decision_cards"
          SET "status" = 'answered', "answer" = $3::jsonb, "answeredBy" = $2, "answeredAt" = now(),
              "resumedAt" = NULL, "resumeError" = NULL, "updatedAt" = now()
        WHERE "id" = $1 AND "recipientUserId" = $2 AND "status" = 'open'
        RETURNING "id"`,
      [id, userId, JSON.stringify(a)],
    );
    return returnedRows(res).length > 0;
  }

  async skip(id: string, userId: number) {
    const res = await this.dataSource.query(
      `UPDATE "product_hub_decision_cards" SET "skippedAt" = now(), "updatedAt" = now()
        WHERE "id" = $1 AND "recipientUserId" = $2 AND "status" = 'open' RETURNING "id"`,
      [id, userId],
    );
    return returnedRows(res).length > 0;
  }

  async reopen(id: string, userId: number) {
    const res = await this.dataSource.query(
      `UPDATE "product_hub_decision_cards"
          SET "status" = 'open',
              "history" = "history" || jsonb_build_array(jsonb_build_object(
                'answer', "answer", 'answeredBy', "answeredBy", 'at', "answeredAt")),
              "answer" = NULL, "answeredBy" = NULL, "answeredAt" = NULL, "skippedAt" = NULL,
              "updatedAt" = now()
        WHERE "id" = $1 AND "recipientUserId" = $2 AND "status" = 'answered' RETURNING "id"`,
      [id, userId],
    );
    return returnedRows(res).length > 0;
  }

  async withdraw(source: string, externalRef: string) {
    const res = await this.dataSource.query(
      `UPDATE "product_hub_decision_cards" SET "status" = 'withdrawn', "updatedAt" = now()
        WHERE "source" = $1 AND "externalRef" = $2 AND "status" = 'open' RETURNING "id"`,
      [source, externalRef],
    );
    return returnedRows(res).length > 0;
  }

  async markResumed(id: string, error: string | null) {
    await this.dataSource.query(
      `UPDATE "product_hub_decision_cards"
          SET "resumedAt" = CASE WHEN $2::text IS NULL THEN now() ELSE NULL END,
              "resumeError" = $2, "updatedAt" = now()
        WHERE "id" = $1`,
      [id, error],
    );
  }
}
