import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { STILL_BUILDING } from '../shelf/page-changes.store';
import { RELEASE_SOURCE, type ReleaseAskFacts } from './release-ask.rules';

export interface ReleaseAskStorePort {
  /** PRDs being built that have someone leading them, each with how it was last asked. */
  building(): Promise<ReleaseAskFacts[]>;
  /** Cards that wait for a PRD released or closed since, or for someone who no longer leads it. */
  stale(): Promise<string[]>;
  code(opportunityId: string): Promise<string | null>;
}

export const RELEASE_ASK_STORE = Symbol('RELEASE_ASK_STORE');

const OF_PRD = `c."source" = '${RELEASE_SOURCE}' AND split_part(c."externalRef", ':', 1) = o."id"::text`;

@Injectable()
export class ReleaseAskStore implements ReleaseAskStorePort {
  constructor(private readonly db: DataSource) {}

  /** An imported one is released on the old Roadmap, so it is left out. */
  building(): Promise<ReleaseAskFacts[]> {
    return this.db.query(
      `SELECT o."id", o."code", i."title", o."leaderUserId", o."stageOverrideAt" AS "stageSetAt",
              o."builderSessionId", n."asked",
              l."status" AS "lastStatus", l."answer" ->> 'optionKey' AS "lastAnswer",
              l."answeredAt" AS "lastAnsweredAt"
         FROM "product_hub_opportunities" o
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
         LEFT JOIN LATERAL (
           SELECT count(*)::int AS "asked" FROM "product_hub_decision_cards" c WHERE ${OF_PRD}) n ON true
         LEFT JOIN LATERAL (
           SELECT c."status", c."answer", c."answeredAt" FROM "product_hub_decision_cards" c
            WHERE ${OF_PRD}
            ORDER BY split_part(c."externalRef", ':', 2)::int DESC LIMIT 1) l ON true
        WHERE ${STILL_BUILDING} AND o."leaderUserId" IS NOT NULL
          AND o."code" IS DISTINCT FROM i."oldRoadmapCode"
        ORDER BY o."becameAt"`,
    );
  }

  async stale(): Promise<string[]> {
    const rows: { ref: string }[] = await this.db.query(
      `SELECT c."externalRef" AS "ref" FROM "product_hub_decision_cards" c
        WHERE c."source" = $1 AND c."status" = 'open' AND NOT EXISTS (
          SELECT 1 FROM "product_hub_opportunities" o
            JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
           WHERE ${OF_PRD} AND ${STILL_BUILDING} AND o."leaderUserId" = c."recipientUserId")`,
      [RELEASE_SOURCE],
    );
    return rows.map((r) => r.ref);
  }

  async code(opportunityId: string) {
    const [row] = await this.db.query(
      `SELECT "code" FROM "product_hub_opportunities" WHERE "id" = $1`,
      [opportunityId],
    );
    return (row?.code as string) ?? null;
  }
}
