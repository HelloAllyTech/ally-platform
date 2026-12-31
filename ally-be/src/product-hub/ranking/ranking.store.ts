import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { testWords } from '../generator/generator.store';
import { RANK_LIMITS, type Rank } from './ranking.rules';

/** A proposal that waits: an agent's (`draftId`, a card or a decision) or a person's. */
export interface ToRank {
  draftId: string | null;
  decisionId: string | null;
  title: string;
  summary: string;
  rank: Rank | null;
  people: number;
  sources: number;
}

export interface PastDecision {
  id: string;
  title: string;
  summary: string;
  accepted: boolean;
  reason: string;
  opportunityId?: string | null;
}

export interface RankingStorePort {
  waiting(): Promise<ToRank[]>;
  /** Accepted and turned down by a product owner, newest first; never one made while testing. */
  past(): Promise<PastDecision[]>;
  save(row: ToRank, rank: Rank): Promise<void>;
}

export const RANKING_STORE = Symbol('RANKING_STORE');

/**
 * A note about the same thing that reached the agent after the draft was written: the run put it
 * under the draft's theme, and the draft does not cite it.
 */
export const newerNotesOf = (draft: string) => `
  FROM "product_hub_note_topics" nt
  JOIN "product_hub_notes" nn ON nn."id" = nt."noteId"
 WHERE nt."themeKey" = ${draft}."themeKey" AND nt."createdAt" > ${draft}."createdAt"
   AND NOT EXISTS (SELECT 1 FROM "product_hub_draft_signals" ns
                    WHERE ns."draftId" = ${draft}."id" AND ns."noteId" = nt."noteId")`;

@Injectable()
export class RankingStore implements RankingStorePort {
  constructor(private readonly db: DataSource) {}

  waiting(): Promise<ToRank[]> {
    return this.db.query(
      `SELECT g."id" AS "draftId", NULL::uuid AS "decisionId", g."title", g."summary", g."rank",
              (SELECT count(DISTINCT p."who")::int FROM (
                 SELECT COALESCE(s."authorUserId"::text, s."noteId"::text) AS "who"
                   FROM "product_hub_draft_signals" s
                  WHERE s."draftId" = g."id" AND s."source" = 'notes'
                 UNION SELECT COALESCE(nn."authorUserId"::text, nn."id"::text) ${newerNotesOf('g')}
              ) p) AS "people",
              (SELECT count(DISTINCT s."source")::int FROM "product_hub_draft_signals" s
                WHERE s."draftId" = g."id" AND s."source" NOT IN ('notes', 'codebase', 'context_library', 'watch_list')) AS "sources"
         FROM "product_hub_generated_drafts" g
        WHERE g."state" = 'with_owner' OR (g."state" = 'candidate' AND g."draftRunId" IS NULL)
       UNION ALL
       SELECT NULL, d."id", COALESCE(i."title", ''), left(COALESCE(i."words", ''), 700), d."rank", 1, 0
         FROM "product_hub_owner_decisions" d
         JOIN "product_hub_ideas" i ON i."id" = d."ideaId" AND i."archivedAt" IS NULL
        WHERE d."status" = 'waiting' AND d."origin" = 'manual'
        LIMIT $1`,
      [RANK_LIMITS.READ],
    );
  }

  past(): Promise<PastDecision[]> {
    return this.db.query(
      `SELECT * FROM (
         SELECT d."id", COALESCE(g."title", i."title", '') AS "title",
                COALESCE(g."summary", left(i."words", 300), '') AS "summary",
                d."status" = 'accepted' AS "accepted", COALESCE(d."feedback", '') AS "reason",
                d."decidedAt" AS "at", d."opportunityId"
           FROM "product_hub_owner_decisions" d
           LEFT JOIN "product_hub_generated_drafts" g ON g."id" = d."generatedDraftId"
           LEFT JOIN "product_hub_ideas" i ON i."id" = d."ideaId"
          WHERE d."status" IN ('accepted', 'rejected')
         UNION ALL
         SELECT g."id", g."title", g."summary", false,
                concat_ws('. ', replace(g."reactionReason", '_', ' '), g."reactionNote"), g."reactedAt", NULL::uuid
           FROM "product_hub_generated_drafts" g
          WHERE g."state" = 'declined' AND g."reactedBy" IS NOT NULL
       ) p
        WHERE p."title" <> '' AND NOT ${testWords('p."reason"')} AND NOT ${testWords('p."title"')}
        ORDER BY p."at" DESC LIMIT $1`,
      [RANK_LIMITS.DECISIONS],
    );
  }

  async save(row: ToRank, rank: Rank): Promise<void> {
    const [table, id] = row.draftId
      ? ['product_hub_generated_drafts', row.draftId]
      : ['product_hub_owner_decisions', row.decisionId];
    await this.db.query(
      `UPDATE "${table}" SET "rank" = $2::jsonb WHERE "id" = $1`,
      [id, JSON.stringify(rank)],
    );
  }
}
