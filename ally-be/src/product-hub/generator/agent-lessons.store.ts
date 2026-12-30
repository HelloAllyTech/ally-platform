import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { returnedRows } from '../front-door/hub-events';
import {
  type ChangedLessonRow,
  type KeptLesson,
  type ProposalResult,
  sameLesson,
} from './agent-lessons.rules';
import {
  ASK_LIMITS,
  type LessonChanged,
  type LessonFrom,
  type LessonView,
  type OverruleView,
} from './ask.constants';
import {
  peoplesEdits,
  restsOnTestNote,
  testWords,
  type WrittenRow,
} from './generator.store';
import type { LessonCareChange } from './lessons.port';

export const AGENT_LESSONS_STORE = Symbol('AGENT_LESSONS_STORE');

/** `moved`: what stands there now was changed or removed since. */
export type RestoreResult = 'done' | 'missing' | 'moved' | 'full';

export interface AgentLessonsStorePort {
  /** People's first, then the newest. */
  active(): Promise<LessonView[]>;
  /** The newest first. */
  removedTexts(limit: number): Promise<string[]>;
  /** Saves what `next` makes of the lists, one run at a time. Returns how many are new. */
  update(
    next: (active: KeptLesson[], removed: string[]) => KeptLesson[],
  ): Promise<number>;
  /** False when there is no such lesson. */
  remove(id: string, userId: number): Promise<boolean>;
  /** Saves what a run that read the list at `at` made of it. Returns how many changes it saved. */
  care(
    changes: LessonCareChange[],
    looked: string[],
    at: Date,
  ): Promise<number>;
  /** What the agent changed in the last `days`, the newest first. */
  changed(days: number): Promise<ChangedLessonRow[]>;
  /** Undoes one of its changes: the lessons as they were, never changed by the agent again. */
  restore(id: string, userId: number): Promise<RestoreResult>;
  /** Per check, what people decided on the proposals it doubted. */
  overrules(min: number): Promise<OverruleView[]>;
  /** Every proposal sent to the product owners, and what came of it. No tests. */
  results(): Promise<ProposalResult[]>;
}

/** Serialises every change to the lessons. */
const LESSONS_LOCK_KEY = 1996660001;
const NEWER: LessonChanged = { kind: 'newer', count: 0, of: 0 };
const FULL: LessonChanged = { kind: 'full', count: 0, of: 0 };

@Injectable()
export class AgentLessonsStore implements AgentLessonsStorePort {
  constructor(private readonly db: DataSource) {}

  async active(): Promise<LessonView[]> {
    const rows: (Omit<LessonView, 'createdAt' | 'lookedAt'> & {
      createdAt: Date;
      lookedAt: Date | null;
    })[] = await this.db.query(
      `SELECT l."id", l."text", l."source" AS "from", g."title" AS "about", l."createdAt",
                l."lookedAt", l."pinned"
           FROM "product_hub_agent_lessons" l
           LEFT JOIN "product_hub_generated_drafts" g ON g."id" = l."draftId"
          WHERE l."status" = 'active'
          ORDER BY (l."source" = 'check'), l."createdAt" DESC, l."id"`,
    );
    return rows.map((r) => ({
      ...r,
      createdAt: new Date(r.createdAt).toISOString(),
      lookedAt: r.lookedAt ? new Date(r.lookedAt).toISOString() : null,
    }));
  }

  async removedTexts(limit: number): Promise<string[]> {
    const rows: { text: string }[] = await this.db.query(
      `SELECT "text" FROM "product_hub_agent_lessons"
        WHERE "status" IN ('removed', 'retired') ORDER BY "updatedAt" DESC LIMIT $1`,
      [limit],
    );
    return rows.map((r) => r.text);
  }

  async update(
    next: (active: KeptLesson[], removed: string[]) => KeptLesson[],
  ): Promise<number> {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [LESSONS_LOCK_KEY]);
      const rows: (KeptLesson & { id: string; status: string })[] =
        await m.query(
          `SELECT "id", "text", "source" AS "from", "draftId", "status", "pinned"
             FROM "product_hub_agent_lessons"
            WHERE "status" IN ('active', 'removed', 'retired') ORDER BY "createdAt", "id"`,
        );
      const active = rows.filter((r) => r.status === 'active');
      const kept = next(
        active,
        rows.filter((r) => r.status !== 'active').map((r) => r.text),
      );
      const ids = new Set(kept.map((k) => k.id));
      const gone = new Set(
        active.filter((a) => !ids.has(a.id)).map((a) => a.id),
      );
      const fresh = kept.filter((k) => !k.id);
      for (const l of kept) {
        const id = l.id ?? (await this.add(m, l));
        const olds = (l.replaces ?? []).filter((x) => gone.delete(x));
        await this.setAside(m, olds, NEWER, id);
      }
      await this.setAside(m, [...gone], FULL);
      return fresh.length;
    });
  }

  // clock_timestamp(): lessons of one run keep their order. A draft that is gone names none.
  private async add(
    m: EntityManager,
    l: { text: string; from: LessonFrom; draftId?: string | null },
  ): Promise<string> {
    const out = await m.query(
      `INSERT INTO "product_hub_agent_lessons" ("text", "source", "draftId", "createdAt")
       VALUES ($1, $2,
               (SELECT "id" FROM "product_hub_generated_drafts" WHERE "id"::text = $3),
               clock_timestamp())
       RETURNING "id"`,
      [l.text, l.from, l.draftId ?? null],
    );
    return returnedRows<{ id: string }>(out)[0].id;
  }

  /** Off the list, with why. `by`: the lesson that stands there now, if one does. */
  private async setAside(
    m: EntityManager,
    ids: string[],
    change: LessonChanged,
    by: string | null = null,
  ): Promise<void> {
    if (ids.length)
      await m.query(
        `UPDATE "product_hub_agent_lessons"
            SET "status" = $2, "change" = $3::jsonb, "replacedById" = $4, "updatedAt" = now()
          WHERE "id" = ANY($1::uuid[])`,
        [
          ids,
          // One that only made room may be learned again; the agent's own no may not.
          by || change === FULL ? 'replaced' : 'retired',
          JSON.stringify(change),
          by,
        ],
      );
  }

  async care(
    changes: LessonCareChange[],
    looked: string[],
    at: Date,
  ): Promise<number> {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [LESSONS_LOCK_KEY]);
      let saved = 0;
      for (const { ids, kind, text, count, of } of changes) {
        const rows: { text: string; from: LessonFrom; draftId: string }[] =
          await m.query(
            `SELECT "text", "source" AS "from", "draftId" FROM "product_hub_agent_lessons"
              WHERE "id" = ANY($1::uuid[]) AND "status" = 'active' AND NOT "pinned"
              ORDER BY ("source" = 'check'), "createdAt" DESC`,
            [ids],
          );
        if (rows.length !== ids.length) continue;
        if (text) {
          const removed: { text: string }[] = await m.query(
            `SELECT "text" FROM "product_hub_agent_lessons" WHERE "status" = 'removed'`,
          );
          if (removed.some((r) => sameLesson(r.text, text))) continue;
        }
        // The new words still come from whoever taught the first, a person before a check.
        const by = text ? await this.add(m, { ...rows[0], text }) : null;
        await this.setAside(m, ids, { kind, count, of }, by);
        saved++;
      }
      await m.query(
        `UPDATE "product_hub_agent_lessons" SET "lookedAt" = $2
          WHERE "id" = ANY($1::uuid[]) AND "status" = 'active'`,
        [looked, at],
      );
      return saved;
    });
  }

  changed(days: number): Promise<ChangedLessonRow[]> {
    return this.db.query(
      `SELECT l."id", l."text", l."change", l."replacedById", l."updatedAt" AS "at",
              n."text" AS "now", n."status" AS "nowStatus"
         FROM "product_hub_agent_lessons" l
         LEFT JOIN "product_hub_agent_lessons" n ON n."id" = l."replacedById"
        WHERE l."status" IN ('replaced', 'retired') AND l."change" IS NOT NULL
          AND l."updatedAt" > now() - $1::int * interval '1 day'
        ORDER BY l."updatedAt" DESC, l."createdAt" DESC, l."id"`,
      [days],
    );
  }

  async restore(id: string, userId: number): Promise<RestoreResult> {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [LESSONS_LOCK_KEY]);
      const olds: { id: string; text: string; by: string | null }[] =
        await m.query(
          `SELECT o."id", o."text", o."replacedById" AS "by"
             FROM "product_hub_agent_lessons" x
             JOIN "product_hub_agent_lessons" o
               ON o."id" = x."id" OR o."replacedById" = x."replacedById"
            WHERE x."id" = $1 AND x."change" IS NOT NULL
              AND x."status" IN ('replaced', 'retired')
              AND o."status" IN ('replaced', 'retired')
            ORDER BY o."createdAt" DESC`,
          [id],
        );
      if (!olds.length) return 'missing';
      const by = olds[0].by;
      const list: { id: string }[] = await m.query(
        `SELECT "id" FROM "product_hub_agent_lessons" WHERE "status" = 'active'`,
      );
      if (by && !list.some((l) => l.id === by)) return 'moved';
      if (list.length - (by ? 1 : 0) + olds.length > ASK_LIMITS.LESSONS_MAX)
        return 'full';
      if (by)
        await m.query(
          `UPDATE "product_hub_agent_lessons"
              SET "status" = 'removed', "removedBy" = $2, "updatedAt" = now()
            WHERE "id" = $1`,
          [by, userId],
        );
      await m.query(
        `UPDATE "product_hub_agent_lessons"
            SET "status" = 'active', "pinned" = true, "change" = NULL, "replacedById" = NULL,
                "updatedAt" = now()
          WHERE "id" = ANY($1::uuid[])`,
        [olds.map((o) => o.id)],
      );
      await this.audit(m, id, userId, {
        before: { lessonBack: null },
        after: { lessonBack: olds.map((o) => o.text).join(' ') },
      });
      return 'done';
    });
  }

  /** As updateHubAgent audits, so it shows in the Agent tab's History. */
  private audit(
    m: EntityManager,
    id: string,
    userId: number,
    detail: Record<string, unknown>,
  ) {
    return m.query(
      `INSERT INTO "product_hub_settings_audit" ("area", "action", "targetId", "detail", "actorUserId")
       VALUES ('general', 'hub_agent', $1, $2::jsonb, $3)`,
      [id, JSON.stringify(detail), userId],
    );
  }

  /** One a run has just replaced can still be removed, so it is never learned again. */
  async remove(id: string, userId: number): Promise<boolean> {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [LESSONS_LOCK_KEY]);
      const [lesson] = returnedRows<{ text: string }>(
        await m.query(
          `UPDATE "product_hub_agent_lessons"
              SET "status" = 'removed', "removedBy" = $2, "updatedAt" = now()
            WHERE "id" = $1 AND "status" <> 'removed'
            RETURNING "text"`,
          [id, userId],
        ),
      );
      if (!lesson) {
        const [there] = await m.query(
          `SELECT 1 FROM "product_hub_agent_lessons" WHERE "id" = $1`,
          [id],
        );
        return !!there;
      }
      await this.audit(m, id, userId, {
        before: { lesson: lesson.text },
        after: { lesson: null },
      });
      return true;
    });
  }

  async results(): Promise<ProposalResult[]> {
    const rows: (Omit<WrittenRow, 'edits'> & {
      state: string;
      lessonIds: string[];
      sentAt: Date;
      decidedAt: Date | null;
      versions: WrittenRow['edits'][] | null;
    })[] = await this.db.query(
      `SELECT g."state", g."lessonIds", COALESCE(g."withOwnerAt", g."createdAt") AS "sentAt",
              d."decidedAt", g."summary", g."prd", g."miniPrd", g."onePage", g."caseCriteriaSetId",
              -- Every version: a later rewrite of the PRD can drop what someone changed.
              CASE WHEN g."state" = 'accepted' THEN (
                SELECT jsonb_agg(p."body"->'edits') FROM "product_hub_prd_versions" p
                  JOIN "product_hub_opportunities" o ON o."ideaId" = p."ideaId"
                 WHERE o."id" = g."opportunityId" AND p."status" = 'written') END AS "versions"
         FROM "product_hub_generated_drafts" g
         LEFT JOIN LATERAL (
           SELECT x."status", x."feedback", x."decidedAt" FROM "product_hub_owner_decisions" x
            WHERE x."generatedDraftId" = g."id" AND x."origin" = 'agent'
              AND x."decidedBy" IS NOT NULL AND x."status" IN ('accepted', 'rejected')
            ORDER BY x."decidedAt" DESC LIMIT 1) d ON d."status" = g."state"
        WHERE (g."state" = 'with_owner' OR d."status" IS NOT NULL)
          AND ltrim(g."title") NOT ILIKE '[TEST]%'
          AND NOT ${testWords('d."feedback"')}
          AND NOT ${restsOnTestNote('g."id"', '^\\s*')}`,
    );
    return rows.map((r) => ({
      lessonIds: r.lessonIds,
      sentAt: new Date(r.sentAt),
      decidedAt: r.decidedAt ? new Date(r.decidedAt) : null,
      result:
        r.state === 'with_owner'
          ? 'waiting'
          : r.state === 'rejected'
            ? 'rejected'
            : (r.versions ?? []).some(
                  (edits) => peoplesEdits({ ...r, edits }).length,
                )
              ? 'edited'
              : 'accepted',
    }));
  }

  async overrules(min: number): Promise<OverruleView[]> {
    return this.db.query(
      `WITH decided AS (
         SELECT DISTINCT ON ("generatedDraftId") "generatedDraftId", "status"
           FROM "product_hub_owner_decisions"
          WHERE "origin" = 'agent' AND "status" IN ('accepted', 'rejected')
            AND "decidedBy" IS NOT NULL
          ORDER BY "generatedDraftId", "decidedAt" DESC)
       SELECT c."check",
              count(*) FILTER (WHERE d."status" = 'accepted')::int AS "accepted",
              count(*) FILTER (WHERE d."status" = 'rejected')::int AS "rejected"
         FROM decided d
         JOIN "product_hub_generated_drafts" g
           ON g."id" = d."generatedDraftId" AND g."state" = d."status"
        CROSS JOIN LATERAL (
              SELECT DISTINCT x->>'check' AS "check" FROM jsonb_array_elements(g."doubts") x) c
        WHERE ltrim(g."title") NOT ILIKE '[TEST]%'
          AND NOT EXISTS (
              SELECT 1 FROM "product_hub_draft_signals" s
                JOIN "product_hub_notes" n ON n."id" = s."noteId"
               WHERE s."draftId" = g."id" AND ltrim(n."body") ILIKE '[TEST]%')
        GROUP BY c."check"
       HAVING count(*) >= $1`,
      [min],
    );
  }
}
