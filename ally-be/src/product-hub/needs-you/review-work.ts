import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  PRD_DOC_HEADINGS,
  type PrdDocSectionKey,
} from '../prd-document/prd-document.constants';

/**
 * Revamp R7: two more kinds of work Needs you lists, read from what is stored (no table of its
 * own, so nothing can drift out of step):
 *
 *  - Edits to review: an Opportunity's PRD section a person edited, for which the Hub has newer
 *    text set aside (`body.proposals` on its latest version). Who may edit the PRD reviews it: the
 *    idea's owner, its leader, the product owner. Taking or keeping (the PRD's own review) clears it.
 *  - Replies: an open thread in a draft PRD's margin I'm part of (the idea is mine, I started the
 *    thread or replied in it) whose latest word is someone else's. Replying or resolving clears it.
 */
export interface EditToReview {
  code: string;
  title: string;
  ideaId: string;
  section: string;
  heading: string;
  baseVersion: number;
  editedBy: string | null;
  proposedAt: string | null;
}

export interface ReplyWaiting {
  ideaId: string;
  ideaTitle: string;
  noteId: string;
  kind: 'hub' | 'comment';
  quote: string | null;
  from: string | null;
  text: string;
  at: Date;
}

/** Revamp R8: an idea of mine In interview (whether it is ready is decided after). */
export interface InterviewIdea {
  ideaId: string;
  title: string;
  updatedAt: Date;
}

@Injectable()
export class ReviewWork {
  constructor(private readonly ds: DataSource) {}

  async edits(userId: number): Promise<EditToReview[]> {
    const rows: {
      code: string;
      title: string;
      ideaId: string;
      version: number;
      body: {
        proposals?: Record<
          string,
          { at?: string; by?: { name?: string | null } | null }
        >;
        edits?: Record<string, { name?: string | null }>;
      };
    }[] = await this.ds.query(
      `SELECT o."code", i."title", o."ideaId", v."version", v."body"
         FROM "product_hub_opportunities" o
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
         JOIN LATERAL (
           SELECT pv."version", pv."body" FROM "product_hub_prd_versions" pv
            WHERE pv."ideaId" = o."ideaId" AND pv."status" = 'written' AND pv."version" IS NOT NULL
            ORDER BY pv."version" DESC LIMIT 1
         ) v ON TRUE
        WHERE o."archivedAt" IS NULL AND i."archivedAt" IS NULL
          AND v."body" -> 'proposals' IS NOT NULL AND v."body" -> 'proposals' <> '{}'::jsonb
          AND (i."ownerUserId" = $1 OR o."leaderUserId" = $1
               OR EXISTS (SELECT 1 FROM "product_hub_settings" s
                           WHERE s."id" = 1 AND s."productOwnerUserId" = $1))`,
      [userId],
    );
    return rows.flatMap((r) =>
      Object.entries(r.body?.proposals ?? {}).map(([section, p]) => ({
        code: r.code,
        title: r.title,
        ideaId: r.ideaId,
        section,
        heading: PRD_DOC_HEADINGS[section as PrdDocSectionKey] ?? section,
        baseVersion: Number(r.version),
        // Revamp R9: an edit suggested in the chat is credited to who told the Hub.
        editedBy: r.body?.edits?.[section]?.name ?? p?.by?.name ?? null,
        proposedAt: p?.at ?? null,
      })),
    );
  }

  /** My ideas In interview (one moved back from an Opportunity too): the candidates for "Ready". */
  async interviewing(userId: number): Promise<InterviewIdea[]> {
    return this.ds.query(
      `SELECT i."id" AS "ideaId", i."title", i."updatedAt"
         FROM "product_hub_ideas" i
        WHERE i."ownerUserId" = $1 AND i."state" = 'in_interview' AND i."archivedAt" IS NULL
        ORDER BY i."updatedAt" ASC
        LIMIT 50`,
      [userId],
    );
  }

  async replies(userId: number): Promise<ReplyWaiting[]> {
    return this.ds.query(
      `WITH thread AS (
         SELECT n."id", n."ideaId", n."kind", n."quote", n."userId",
                (SELECT x FROM "product_hub_draft_notes" x
                  WHERE x."id" = n."id" OR x."parentId" = n."id"
                  ORDER BY x."createdAt" DESC LIMIT 1) AS last
           FROM "product_hub_draft_notes" n
           JOIN "product_hub_ideas" i ON i."id" = n."ideaId"
          WHERE n."parentId" IS NULL AND n."resolvedAt" IS NULL AND i."archivedAt" IS NULL
            AND i."state" IN ('in_interview', 'opportunity')
            AND (i."ownerUserId" = $1 OR n."userId" = $1
                 OR EXISTS (SELECT 1 FROM "product_hub_draft_notes" r
                             WHERE r."parentId" = n."id" AND r."userId" = $1))
       )
       SELECT t."ideaId", i."title" AS "ideaTitle", t."id" AS "noteId", t."kind", t."quote",
              u."name" AS "from", (t.last)."body" AS "text", (t.last)."createdAt" AS "at"
         FROM thread t
         JOIN "product_hub_ideas" i ON i."id" = t."ideaId"
         LEFT JOIN "users" u ON u."id" = (t.last)."userId"
        WHERE (t.last)."userId" IS DISTINCT FROM $1
        ORDER BY (t.last)."createdAt" ASC`,
      [userId],
    );
  }
}
