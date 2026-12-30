import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { returnedRows } from '../front-door/hub-events';
import type { OnePage } from '../shelf/one-page.rules';
import { APPROVED_PAGE, APPROVED_PAGE_JOIN } from './bet-result.store';
import { istDay } from './bet-result.rules';
import {
  OUTCOME_LIMITS,
  type OutcomeAnswer,
  type OutcomeCheckStatus,
  type OutcomeFigure,
} from './outcomes.constants';
import type { OutcomeCardFacts } from './outcomes.rules';

/** A question still waiting for its answer, with what its card shows. */
export interface OpenOutcomeCheck extends OutcomeCardFacts {
  askedUserIds: number[];
  movedAt: Date;
  leaderUserId: number | null;
  opportunityId?: string;
  /** 12-30: the page it was approved on, when it carries a bet. */
  page?: OnePage | null;
  /** Still released, and not set aside since it was asked. */
  live: boolean;
}

/** One round as the Opportunity page shows it. */
export interface OutcomeCheckView {
  round: number;
  status: OutcomeCheckStatus;
  askedAt: Date;
  figureAfter: OutcomeFigure | null;
  answer: OutcomeAnswer | null;
  note: string | null;
  answeredBy: { userId: number; name: string | null } | null;
  answeredAt: Date | null;
}

export const OUTCOME_STORE = Symbol('OUTCOME_STORE');

export interface OutcomeStorePort {
  /**
   * The success signal of an accepted proposal with no figure yet; null: nothing to capture. One
   * with a bet needs none: its metric is measured.
   */
  toCapture(opportunityId: string): Promise<{ signal: string | null } | null>;
  saveBefore(opportunityId: string, figure: OutcomeFigure): Promise<void>;
  /** Opens the round of every Opportunity released, or last "too early", before `cutoff`. */
  openDue(cutoff: Date, now: Date): Promise<void>;
  open(): Promise<OpenOutcomeCheck[]>;
  /** Keeps the first figure saved, and returns the one kept. */
  saveAfter(id: string, figure: OutcomeFigure): Promise<OutcomeFigure>;
  /** False when another server moved it first. */
  ask(id: string, was: number[], to: number[], now: Date): Promise<boolean>;
  /** The first answer wins: null when it was already settled, else everyone who was asked. */
  settle(
    id: string,
    answer: OutcomeAnswer,
    note: string | null,
    userId: number,
    now: Date,
  ): Promise<number[] | null>;
  /** No longer asked: the round is free to be asked again after a new release. */
  withdraw(id: string): Promise<void>;
  of(opportunityId: string): Promise<OutcomeCheckView[]>;
  reminderWorkingDays(): Promise<number>;
}

/** The draft's own answer; before case drafts (12-18), its PRD section. */
const SIGNAL = `COALESCE(NULLIF(g."prd"->>'success_signal', ''), NULLIF(g."prd"->>'success', ''))`;
const LIVE = `i."archivedAt" IS NULL AND o."archivedAt" IS NULL AND o."notPursuingAt" IS NULL`;

@Injectable()
export class OutcomeStore implements OutcomeStorePort {
  constructor(private readonly db: DataSource) {}

  async toCapture(opportunityId: string) {
    const [row] = await this.db.query(
      `SELECT ${SIGNAL} AS "signal"
         FROM "product_hub_opportunities" o
         JOIN "product_hub_generated_drafts" g ON g."opportunityId" = o."id"
        WHERE o."id" = $1 AND o."figureBefore" IS NULL AND g."onePage" IS NULL LIMIT 1`,
      [opportunityId],
    );
    return row ?? null;
  }

  async saveBefore(opportunityId: string, figure: OutcomeFigure) {
    await this.db.query(
      `UPDATE "product_hub_opportunities" SET "figureBefore" = $2::jsonb
        WHERE "id" = $1 AND "figureBefore" IS NULL`,
      [opportunityId, JSON.stringify(figure)],
    );
  }

  async openDue(cutoff: Date, now: Date) {
    // The unique round makes this safe when two servers run it at once.
    await this.db.query(
      `INSERT INTO "product_hub_outcome_checks" ("opportunityId", "round", "movedAt", "createdAt")
       SELECT o."id", COALESCE(last."round", 0) + 1, $2, $2
         FROM "product_hub_opportunities" o
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
         LEFT JOIN "product_hub_generated_drafts" g ON g."opportunityId" = o."id" AND g."state" = 'accepted'
         ${APPROVED_PAGE_JOIN}
         JOIN "product_hub_settings" s ON s."id" = 1 AND o."becameAt" >= s."outcomesSince"
         LEFT JOIN LATERAL (
           SELECT c."round", c."answer", c."answeredAt" FROM "product_hub_outcome_checks" c
            WHERE c."opportunityId" = o."id" ORDER BY c."round" DESC LIMIT 1) last ON true
        WHERE ${LIVE} AND o."releasedAt" <= $1
          -- With a bet, not before the day it named (compared as text: a wrong date can't fail this).
          AND (g."id" IS NOT NULL OR ${APPROVED_PAGE} IS NOT NULL)
          AND (${APPROVED_PAGE} IS NULL OR ${APPROVED_PAGE}->'bet'->>'by' <= $4)
          AND o."code" IS DISTINCT FROM i."oldRoadmapCode"
          AND (last."round" IS NULL
               OR (last."answer" = 'too_early' AND last."answeredAt" <= $1 AND last."round" < $3))
       ON CONFLICT ("opportunityId", "round") DO NOTHING`,
      [cutoff, now, OUTCOME_LIMITS.ROUNDS_MAX, istDay(now)],
    );
  }

  open(): Promise<OpenOutcomeCheck[]> {
    return this.db.query(
      `SELECT c."id", c."round", c."askedUserIds", c."movedAt", c."figureAfter",
              o."id" AS "opportunityId", ${APPROVED_PAGE} AS "page", o."code", o."leaderUserId", o."releasedAt", o."figureBefore", i."title",
              COALESCE(g."problem", '') AS "problem",
              COALESCE(${LIVE} AND o."releasedAt" <= c."createdAt", false) AS "live"
         FROM "product_hub_outcome_checks" c
         JOIN "product_hub_opportunities" o ON o."id" = c."opportunityId"
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
         ${APPROVED_PAGE_JOIN}
         LEFT JOIN LATERAL (
           SELECT COALESCE(NULLIF(g."card"->>'problem', ''), g."summary") AS "problem"
             FROM "product_hub_generated_drafts" g WHERE g."opportunityId" = o."id" LIMIT 1) g ON true
        WHERE c."status" = 'open' ORDER BY c."createdAt", c."id"`,
    );
  }

  async saveAfter(id: string, figure: OutcomeFigure) {
    const [row] = returnedRows<{ figureAfter: OutcomeFigure }>(
      await this.db.query(
        `UPDATE "product_hub_outcome_checks"
            SET "figureAfter" = COALESCE("figureAfter", $2::jsonb)
          WHERE "id" = $1 RETURNING "figureAfter"`,
        [id, JSON.stringify(figure)],
      ),
    );
    return row?.figureAfter ?? figure;
  }

  async ask(id: string, was: number[], to: number[], now: Date) {
    const rows = returnedRows(
      await this.db.query(
        `UPDATE "product_hub_outcome_checks" SET "askedUserIds" = $3::int[], "movedAt" = $4
          WHERE "id" = $1 AND "status" = 'open' AND "askedUserIds" = $2::int[] RETURNING "id"`,
        [id, was, to, now],
      ),
    );
    return rows.length > 0;
  }

  async settle(
    id: string,
    answer: OutcomeAnswer,
    note: string | null,
    userId: number,
    now: Date,
  ) {
    const [row] = returnedRows<{ askedUserIds: number[] }>(
      await this.db.query(
        `UPDATE "product_hub_outcome_checks"
            SET "status" = CASE WHEN $2::text = 'too_early' AND "round" >= $6 THEN 'closed'
                                ELSE 'answered' END,
                "answer" = $2, "note" = $3, "answeredBy" = $4, "answeredAt" = $5
          WHERE "id" = $1 AND "status" = 'open' RETURNING "askedUserIds"`,
        [id, answer, note, userId, now, OUTCOME_LIMITS.ROUNDS_MAX],
      ),
    );
    return row?.askedUserIds ?? null;
  }

  async withdraw(id: string) {
    await this.db.query(
      `DELETE FROM "product_hub_outcome_checks" WHERE "id" = $1 AND "status" = 'open'`,
      [id],
    );
  }

  of(opportunityId: string): Promise<OutcomeCheckView[]> {
    return this.db.query(
      `SELECT c."round", c."status", c."createdAt" AS "askedAt",
              c."figureAfter" - 'sql' AS "figureAfter", c."answer",
              c."note", c."answeredAt",
              CASE WHEN u."id" IS NOT NULL
                   THEN jsonb_build_object('userId', u."id", 'name', u."name") END AS "answeredBy"
         FROM "product_hub_outcome_checks" c
         LEFT JOIN "users" u ON u."id" = c."answeredBy"
        WHERE c."opportunityId" = $1 ORDER BY c."round"`,
      [opportunityId],
    );
  }

  async reminderWorkingDays(): Promise<number> {
    const [row] = await this.db.query(
      `SELECT "reminderWorkingDays" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    return Number(row?.reminderWorkingDays ?? 2);
  }
}
