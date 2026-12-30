import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { MetricDay, ReleasedBet } from './bet-result.rules';

/**
 * The page a Hub PRD stands on: its newest approved change (12-30), else the agent's draft or the
 * page a person sent, as it was approved.
 */
export const APPROVED_PAGE_JOIN = `
  LEFT JOIN LATERAL (
    SELECT x."onePage" FROM "product_hub_generated_drafts" x
     WHERE x."opportunityId" = o."id" AND x."state" = 'accepted' AND x."onePage" IS NOT NULL LIMIT 1) ap ON true
  LEFT JOIN LATERAL (
    SELECT p."onePage" FROM "product_hub_owner_decisions" d
      JOIN "product_hub_idea_pages" p ON p."id" = d."ideaPageId"
     WHERE d."ideaId" = o."ideaId" AND d."status" = 'accepted' AND p."onePage" IS NOT NULL
     ORDER BY d."decidedAt" DESC LIMIT 1) pp ON true
  LEFT JOIN LATERAL (
    SELECT c."page" FROM "product_hub_page_changes" c
     WHERE c."opportunityId" = o."id" AND c."status" = 'accepted'
     ORDER BY c."decidedAt" DESC LIMIT 1) cp ON true`;
export const APPROVED_PAGE = `COALESCE(cp."page", ap."onePage", pp."onePage")`;

export interface DecidedCounts {
  approved: number;
  rejected: number;
}

export interface BetResultStorePort {
  /** Every approved PRD with a bet that is still pursued, newest release first; or only one. */
  bets(opportunityId?: string): Promise<ReleasedBet[]>;
  /** Every measured day of these metrics, archived ones too, oldest first. */
  days(metricIds: string[]): Promise<Map<string, MetricDay[]>>;
  /** One-page PRDs a product owner decided. */
  decided(): Promise<DecidedCounts>;
}

export const BET_RESULT_STORE = Symbol('BET_RESULT_STORE');

@Injectable()
export class BetResultStore implements BetResultStorePort {
  constructor(private readonly db: DataSource) {}

  bets(opportunityId?: string): Promise<ReleasedBet[]> {
    return this.db.query(
      `SELECT o."id" AS "opportunityId", o."code", i."title", ${APPROVED_PAGE} AS "page",
              o."releasedAt", rep."answer", rep."note"
         FROM "product_hub_opportunities" o
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
         ${APPROVED_PAGE_JOIN}
         LEFT JOIN LATERAL (
           SELECT c."answer", c."note" FROM "product_hub_outcome_checks" c
            WHERE c."opportunityId" = o."id" AND c."answeredAt" >= o."releasedAt"
              AND (c."answer" <> 'too_early' OR c."status" = 'closed')
            ORDER BY c."round" DESC LIMIT 1) rep ON true
        WHERE ${APPROVED_PAGE} IS NOT NULL AND ($1::uuid IS NULL OR o."id" = $1::uuid)
          AND i."archivedAt" IS NULL
          AND ($1::uuid IS NOT NULL OR (o."archivedAt" IS NULL AND o."notPursuingAt" IS NULL))
        ORDER BY o."releasedAt" DESC NULLS LAST, o."id"`,
      [opportunityId ?? null],
    );
  }

  async days(metricIds: string[]) {
    const out = new Map<string, MetricDay[]>();
    if (!metricIds.length) return out;
    // One value a day: a correction is a newer row for the same day.
    const rows: (MetricDay & { metricId: string })[] = await this.db.query(
      `SELECT DISTINCT ON (v."metricId", v."measuredOn") v."metricId", v."value",
              to_char(v."measuredOn", 'YYYY-MM-DD') AS "measuredOn"
         FROM "product_hub_metric_values" v WHERE v."metricId" = ANY($1::uuid[])
        ORDER BY v."metricId", v."measuredOn", v."createdAt" DESC`,
      [metricIds],
    );
    for (const { metricId, ...d } of rows) {
      const list = out.get(metricId);
      if (list) list.push(d);
      else out.set(metricId, [d]);
    }
    return out;
  }

  async decided(): Promise<DecidedCounts> {
    const [row] = await this.db.query(
      `SELECT count(*) FILTER (WHERE d."status" = 'accepted')::int AS "approved",
              count(*) FILTER (WHERE d."status" = 'rejected')::int AS "rejected"
         FROM "product_hub_owner_decisions" d
         LEFT JOIN "product_hub_generated_drafts" g ON g."id" = d."generatedDraftId"
        WHERE d."status" IN ('accepted', 'rejected')
          AND (g."onePage" IS NOT NULL OR d."ideaPageId" IS NOT NULL)`,
    );
    return {
      approved: Number(row?.approved ?? 0),
      rejected: Number(row?.rejected ?? 0),
    };
  }
}
