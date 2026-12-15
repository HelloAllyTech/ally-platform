import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CAPTURE_LIMITS } from './capture.constants';
import type { CaptureSource, IdeaState } from './capture.constants';
import {
  deleteBlocker,
  type DeleteBlocker,
  type TypeOption,
} from './capture.rules';
import { recordHubEvent, returnedRows } from '../front-door/hub-events';

export interface IdeaRow {
  id: string;
  state: IdeaState;
  words: string;
  source: CaptureSource;
  title: string;
  typeId: string | null;
  area: string | null;
  understanding: Record<string, unknown> | null;
  ownerUserId: number;
  readyForInterviewAt: Date | null;
  /** Copied from the old Roadmap (chunk 10a): its old code. */
  oldRoadmapCode?: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** The list read only: its latest activity, a question asked or answered included (chunk 10d). */
  activityAt?: Date;
}

export interface SimilarRow {
  id: string;
  state: IdeaState;
  title: string;
  words: string;
  ownerUserId: number;
  ownerName: string | null;
  createdAt: Date;
}

export interface LinkRow {
  linkedId: string;
  kind: string;
  title: string;
  linkedState: IdeaState;
  ownerName: string | null;
  createdAt: Date;
}

export type IdeaPatch = Partial<
  Pick<
    IdeaRow,
    'state' | 'title' | 'typeId' | 'area' | 'readyForInterviewAt' | 'words'
  >
>;

/**
 * Every read and write capture makes. Writes go only to `product_hub_ideas` and `_idea_links`,
 * except chunk 10i's delete, which removes an idea's own Hub rows with it.
 */
export interface CaptureStorePort {
  currentTypes(): Promise<TypeOption[]>;
  /** The idea's Opportunity code, when it is one (the idea page's closing card links to it). */
  opportunityCodeOf?(ideaId: string): Promise<string | null>;
  areas(): Promise<string[]>;
  understandCallsSince(userId: number, since: Date): Promise<number>;
  insert(row: {
    words: string;
    source: CaptureSource;
    title: string;
    ownerUserId: number;
  }): Promise<IdeaRow>;
  /** `actorUserId`: who changed the state (chunk 10c's inbox); absent means code did. */
  update(
    id: string,
    patch: IdeaPatch & { understanding?: unknown },
    actorUserId?: number,
  ): Promise<void>;
  find(id: string): Promise<IdeaRow | null>;
  /** The caller's ideas, newest first; one state, or every state when null. */
  listOwn(userId: number, state: IdeaState | null): Promise<IdeaRow[]>;
  similarCandidates(excludeId: string): Promise<SimilarRow[]>;
  links(ideaId: string): Promise<LinkRow[]>;
  addLink(link: {
    ideaId: string;
    linkedId: string;
    kind: string;
    createdBy: number;
  }): Promise<void>;
  removeLink(ideaId: string, linkedId: string): Promise<void>;
  /** Chunk 10i: whether the idea has an Opportunity row or an old Roadmap import row. */
  deleteFacts(ideaId: string): Promise<DeleteFacts>;
  /**
   * Chunk 10i: deletes the idea and every Hub row hanging off it in one transaction, after
   * re-checking `deleteBlocker` on the locked row. Never touches an old Roadmap table.
   */
  deleteIdea(ideaId: string, userId: number): Promise<DeleteOutcome>;
  /**
   * Hub-fixes 12-10: closes the owner's Not started or In interview idea that has no Opportunity,
   * in one transaction: its waiting cards (asked or passed) and open bet decisions are withdrawn
   * with it. Re-checks the state and the Opportunity on the locked row.
   */
  closeIdea(ideaId: string, userId: number): Promise<CloseOutcome>;
}

export type CloseOutcome =
  | { closed: true; withdrawnCards: number; withdrawnDecisions: number }
  | {
      closed: false;
      reason: 'not_found' | 'not_owner' | 'state' | 'opportunity';
    };

export interface DeleteFacts {
  opportunity: boolean;
  imported: boolean;
}

export type DeleteOutcome =
  | { deleted: true; title: string }
  | { deleted: false; reason: DeleteBlocker | 'not_found' };

export const CAPTURE_STORE = Symbol('CAPTURE_STORE');

const IDEA_COLUMNS = `"id", "state", "words", "source", "title", "typeId", "area",
  "understanding", "ownerUserId", "readyForInterviewAt", "oldRoadmapCode", "createdAt", "updatedAt"`;

@Injectable()
export class CaptureStore implements CaptureStorePort {
  constructor(private readonly dataSource: DataSource) {}

  async currentTypes(): Promise<TypeOption[]> {
    return this.dataSource.query(
      `SELECT "id", "key", "name" FROM "product_hub_types"
        WHERE "archivedAt" IS NULL ORDER BY "position", "name"`,
    );
  }

  /** Areas already in use: Settings' people's areas and earlier captures'. Small Hub tables only. */
  async areas(): Promise<string[]> {
    const rows: { area: string }[] = await this.dataSource.query(
      `SELECT "area" FROM (
         SELECT "area", MAX("createdAt") AS "at" FROM "product_hub_ideas"
          WHERE "area" IS NOT NULL AND "archivedAt" IS NULL GROUP BY "area"
         UNION ALL
         SELECT a."area", MAX(p."updatedAt") AS "at"
           FROM "product_hub_person_expertise" p
          CROSS JOIN LATERAL jsonb_array_elements_text(p."areas") AS a("area")
          WHERE jsonb_typeof(p."areas") = 'array' AND a."area" <> ''
          GROUP BY a."area"
       ) a GROUP BY "area" ORDER BY MAX("at") DESC LIMIT $1`,
      [CAPTURE_LIMITS.AREAS_MAX],
    );
    return rows.map((r) => r.area);
  }

  async understandCallsSince(userId: number, since: Date): Promise<number> {
    const [row] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS "n" FROM "product_hub_ideas"
        WHERE "ownerUserId" = $1 AND "createdAt" >= $2
          AND ("understanding"->>'called')::boolean IS TRUE`,
      [userId, since],
    );
    return Number(row?.n ?? 0);
  }

  async insert(row: {
    words: string;
    source: CaptureSource;
    title: string;
    ownerUserId: number;
  }): Promise<IdeaRow> {
    return this.dataSource.transaction(async (m) => {
      const [created] = await m.query(
        // `kind` and `status` are pre-HP10 columns, still NOT NULL-checked: filled, never read.
        `INSERT INTO "product_hub_ideas"
           ("kind", "status", "state", "words", "source", "title", "ownerUserId")
         VALUES ('idea', 'new', 'not_started', $1, $2, $3, $4) RETURNING ${IDEA_COLUMNS}`,
        [row.words, row.source, row.title, row.ownerUserId],
      );
      // Chunk 10c: the inbox row, in the same transaction.
      await recordHubEvent(m, {
        kind: 'idea_created',
        ideaId: created.id,
        actorKind: 'person',
        actorUserId: row.ownerUserId,
        payload: { source: row.source },
      });
      return created as IdeaRow;
    });
  }

  async update(
    id: string,
    patch: IdeaPatch & { understanding?: unknown },
    actorUserId?: number,
  ): Promise<void> {
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      values.push(key === 'understanding' ? JSON.stringify(value) : value);
      sets.push(`"${key}" = $${values.length}`);
    }
    if (!sets.length) return;
    values.push(id);
    const sql = `UPDATE "product_hub_ideas" SET ${sets.join(', ')}, "updatedAt" = now()
        WHERE "id" = $${values.length}`;
    if (!patch.state) {
      await this.dataSource.query(sql, values);
      return;
    }
    // Chunk 10c: a state change and its inbox row, in one transaction.
    await this.dataSource.transaction(async (m) => {
      const [before] = await m.query(
        `SELECT "state" FROM "product_hub_ideas" WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      await m.query(sql, values);
      if (before && before.state !== patch.state) {
        await recordHubEvent(m, {
          kind: 'idea_state_changed',
          ideaId: id,
          actorKind: actorUserId ? 'person' : 'code',
          actorUserId: actorUserId ?? null,
          payload: { from: before.state, to: patch.state },
        });
      }
    });
  }

  async find(id: string): Promise<IdeaRow | null> {
    const [row] = await this.dataSource.query(
      `SELECT ${IDEA_COLUMNS} FROM "product_hub_ideas"
        WHERE "id" = $1 AND "archivedAt" IS NULL`,
      [id],
    );
    return (row as IdeaRow) ?? null;
  }

  async listOwn(userId: number, state: IdeaState | null): Promise<IdeaRow[]> {
    return this.dataSource.query(
      `SELECT ${IDEA_COLUMNS},
              GREATEST("createdAt", "updatedAt", (SELECT MAX(GREATEST(q."createdAt", COALESCE(q."answeredAt", q."createdAt")))
                 FROM "product_hub_interview_questions" q WHERE q."ideaId" = "product_hub_ideas"."id")) AS "activityAt"
         FROM "product_hub_ideas"
        WHERE "ownerUserId" = $1 AND ($2::text IS NULL OR "state" = $2)
          AND "archivedAt" IS NULL
        ORDER BY "createdAt" DESC LIMIT $3`,
      [userId, state, CAPTURE_LIMITS.LIST_MAX],
    );
  }

  async similarCandidates(excludeId: string): Promise<SimilarRow[]> {
    return this.dataSource.query(
      `SELECT i."id", i."state", i."title", i."words", i."ownerUserId",
              u."name" AS "ownerName", i."createdAt"
         FROM "product_hub_ideas" i
         LEFT JOIN "users" u ON u."id" = i."ownerUserId"
        WHERE i."id" <> $1 AND i."archivedAt" IS NULL
        ORDER BY i."createdAt" DESC LIMIT $2`,
      [excludeId, CAPTURE_LIMITS.SIMILAR_SCAN],
    );
  }

  async opportunityCodeOf(ideaId: string): Promise<string | null> {
    const [row] = await this.dataSource.query(
      `SELECT "code" FROM "product_hub_opportunities" WHERE "ideaId" = $1`,
      [ideaId],
    );
    return (row?.code as string | undefined) ?? null;
  }

  async links(ideaId: string): Promise<LinkRow[]> {
    return this.dataSource.query(
      `SELECT l."linkedId", l."kind", i."title", i."state" AS "linkedState",
              u."name" AS "ownerName", l."createdAt"
         FROM "product_hub_idea_links" l
         JOIN "product_hub_ideas" i ON i."id" = l."linkedId" AND i."archivedAt" IS NULL
         LEFT JOIN "users" u ON u."id" = i."ownerUserId"
        WHERE l."ideaId" = $1 ORDER BY l."createdAt"`,
      [ideaId],
    );
  }

  async addLink(link: {
    ideaId: string;
    linkedId: string;
    kind: string;
    createdBy: number;
  }): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO "product_hub_idea_links" ("ideaId", "linkedId", "kind", "createdBy")
       VALUES ($1, $2, $3, $4) ON CONFLICT ("ideaId", "linkedId", "kind") DO NOTHING`,
      [link.ideaId, link.linkedId, link.kind, link.createdBy],
    );
  }

  async removeLink(ideaId: string, linkedId: string): Promise<void> {
    await this.dataSource.query(
      `DELETE FROM "product_hub_idea_links" WHERE "ideaId" = $1 AND "linkedId" = $2`,
      [ideaId, linkedId],
    );
  }

  async deleteFacts(ideaId: string): Promise<DeleteFacts> {
    return factsOf(this.dataSource, ideaId);
  }

  /**
   * Every Hub row that hangs off an idea goes with it through the FKs' ON DELETE CASCADE
   * (`DELETE_CASCADE_TABLES`; capture-delete.spec.ts reads the migrations to keep that list
   * true). The one FK that doesn't cascade is evidence on ANOTHER idea that points here
   * (`linkedIdeaId`, ON DELETE SET NULL): a row whose only content is that pointer would break
   * its CHECK once nulled, so it is deleted first; one with a quote or source keeps them.
   */
  async deleteIdea(ideaId: string, userId: number): Promise<DeleteOutcome> {
    return this.dataSource.transaction(async (m) => {
      const [idea] = await m.query(
        `SELECT "id", "title", "state", "ownerUserId", "oldRoadmapCode"
           FROM "product_hub_ideas" WHERE "id" = $1 AND "archivedAt" IS NULL FOR UPDATE`,
        [ideaId],
      );
      if (!idea) return { deleted: false, reason: 'not_found' } as const;
      const blocker = deleteBlocker(idea, await factsOf(m, ideaId), userId);
      if (blocker) return { deleted: false, reason: blocker } as const;
      await m.query(
        `DELETE FROM "product_hub_criterion_evidence"
          WHERE "linkedIdeaId" = $1 AND "ideaId" <> $1
            AND "quote" IS NULL AND "sourceRef" IS NULL`,
        [ideaId],
      );
      await m.query(`DELETE FROM "product_hub_ideas" WHERE "id" = $1`, [
        ideaId,
      ]);
      return { deleted: true, title: idea.title as string } as const;
    });
  }

  async closeIdea(ideaId: string, userId: number): Promise<CloseOutcome> {
    return this.dataSource.transaction(async (m) => {
      const [idea] = await m.query(
        `SELECT "id", "state", "ownerUserId" FROM "product_hub_ideas"
          WHERE "id" = $1 AND "archivedAt" IS NULL FOR UPDATE`,
        [ideaId],
      );
      if (!idea) return { closed: false, reason: 'not_found' } as const;
      if (Number(idea.ownerUserId) !== userId)
        return { closed: false, reason: 'not_owner' } as const;
      if (idea.state !== 'not_started' && idea.state !== 'in_interview')
        return { closed: false, reason: 'state' } as const;
      if ((await factsOf(m, ideaId)).opportunity)
        return { closed: false, reason: 'opportunity' } as const;
      const cards: {
        id: string;
        status: string;
        holderUserId: number | null;
      }[] = await m.query(
        `SELECT "id", "status", "holderUserId" FROM "product_hub_interview_questions"
          WHERE "ideaId" = $1 AND "status" IN ('asked', 'passed') FOR UPDATE`,
        [ideaId],
      );
      if (cards.length) {
        await m.query(
          `UPDATE "product_hub_interview_questions"
              SET "status" = 'withdrawn', "holderUserId" = NULL
            WHERE "id" = ANY($1::uuid[])`,
          [cards.map((c) => c.id)],
        );
      }
      for (const c of cards) {
        if (c.status !== 'passed' || c.holderUserId == null) continue;
        await m.query(
          `INSERT INTO "product_hub_question_moves" ("questionId", "ideaId", "kind", "fromUserId", "toUserId", "note")
           VALUES ($1, $2, 'withdrawn', $3, NULL, $4)`,
          [c.id, ideaId, c.holderUserId, 'Its idea was closed.'],
        );
      }
      const decisions = returnedRows(
        await m.query(
          `UPDATE "product_hub_bet_decisions"
              SET "status" = 'withdrawn', "decidedAt" = now(), "updatedAt" = now()
            WHERE "ideaId" = $1 AND "status" = 'open'
            RETURNING "id"`,
          [ideaId],
        ),
      );
      await m.query(
        `UPDATE "product_hub_ideas" SET "state" = 'closed', "updatedAt" = now() WHERE "id" = $1`,
        [ideaId],
      );
      await recordHubEvent(m, {
        kind: 'idea_state_changed',
        ideaId,
        actorKind: 'person',
        actorUserId: userId,
        payload: { from: idea.state, to: 'closed' },
      });
      return {
        closed: true,
        withdrawnCards: cards.length,
        withdrawnDecisions: decisions.length,
      } as const;
    });
  }
}

/** Chunk 10i: every table whose rows go with a deleted idea, by FK cascade from it or its rows. */
export const DELETE_CASCADE_TABLES = [
  'product_hub_idea_links',
  'product_hub_idea_pieces',
  'product_hub_criterion_evidence',
  'product_hub_piece_events',
  'product_hub_interview_runs',
  'product_hub_interview_questions',
  'product_hub_question_moves',
  'product_hub_notifications',
  'product_hub_strategy_conflicts',
  'product_hub_bet_decisions',
  'product_hub_events',
  'product_hub_composer_turns',
  // Chunk 10p: the PRD document's versions.
  'product_hub_prd_versions',
  'product_hub_check_reopens',
  // Revamp R6: notes in the draft PRD's margin.
  'product_hub_draft_notes',
  // Revamp R9: an Opportunity's chat.
  'product_hub_opportunity_chat',
  // 12-15 (HP11): the product owners' decisions and changes asked for on the draft.
  'product_hub_owner_decisions',
  'product_hub_draft_changes',
] as const;

async function factsOf(
  q: { query(sql: string, params?: unknown[]): Promise<unknown> },
  ideaId: string,
): Promise<DeleteFacts> {
  const rows = (await q.query(
    `SELECT EXISTS (SELECT 1 FROM "product_hub_opportunities" WHERE "ideaId" = $1) AS "opportunity",
            EXISTS (SELECT 1 FROM "product_hub_old_roadmap_imports" WHERE "ideaId" = $1) AS "imported"`,
    [ideaId],
  )) as { opportunity: boolean; imported: boolean }[];
  return {
    opportunity: Boolean(rows[0]?.opportunity),
    imported: Boolean(rows[0]?.imported),
  };
}
