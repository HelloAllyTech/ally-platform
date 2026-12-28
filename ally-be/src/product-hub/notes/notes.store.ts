import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { returnedRows } from '../front-door/hub-events';
import type {
  NoteBugRow,
  NoteDraftRow,
  NoteMoveRow,
  NoteTopicRow,
} from './note-journey.rules';
import type { NoteInput, NoteSort, NoteSource } from './notes.rules';

export const NOTES_STORE = Symbol('NOTES_STORE');

export interface NoteRow {
  id: string;
  /** Who wrote it: a person, or (later) the product PM Agent. */
  source: NoteSource;
  /** Always set for a person's note. */
  authorUserId: number | null;
  authorName: string | null;
  body: string;
  /** How the words came in. */
  input: NoteInput;
  createdAt: Date;
  withdrawnAt: Date | null;
  /** When a generator run first read it; the author cannot withdraw it after. */
  readByAgentAt: Date | null;
  /** What a copied note came from (`plan:<path>`, `pm_card:<id>`); null on one written in Home. */
  sourceRef?: string | null;
  /** 12-28: an idea from the old Roadmap: when it was first written, and the item it was. */
  writtenAt?: Date | null;
  oldRoadmapCode?: string | null;
  /** 12-28: which batch the Hub agent reads an old Roadmap idea in, lowest first. */
  agentTurn?: number | null;
  /** 12-28: a product owner moved it to the Roadmap. */
  movedAt?: Date | null;
}

/**
 * Where a batch read starts: notes posted at or after `at`. With `id` (the last note of the
 * previous page) it starts strictly after (`at`, `id`), so notes posted in the same millisecond
 * are neither skipped nor read twice.
 */
export interface NoteCursor {
  at: Date;
  id?: string;
}

/**
 * One row of the team's feed: a person's note, or an Opportunity whose interview is finished (it
 * went to a product owner). `id` is the note's id, or the idea's.
 */
export interface FeedRow {
  kind: 'note' | 'interview';
  id: string;
  /** Null on an old Roadmap idea its own agent wrote (12-28). */
  authorUserId: number | null;
  authorName: string | null;
  body: string;
  input: NoteInput;
  /**
   * When the note was posted (12-28: or first written, on the old Roadmap), or when the
   * interview's Opportunity first went to an owner.
   */
  at: Date;
  /** Notes only: when the agent first read it; it can no longer be withdrawn after. */
  readByAgentAt?: Date | null;
  /** 12-28: the old Roadmap item it was. */
  oldRoadmapCode?: string | null;
}

/** Everyone with something in the feed, for its name filter. */
export interface FeedPerson {
  userId: number;
  name: string | null;
  count: number;
}

/** 12-28: which rows, over the whole feed and not only the page on screen. */
export interface FeedFilter {
  authorUserId?: number;
  /** Words in the note, its author's name or its old Roadmap number, in any case. */
  search?: string;
  /** Only ideas from the old Roadmap. */
  oldRoadmap?: boolean;
}

export interface FeedQuery extends FeedFilter {
  sort?: NoteSort;
  /** Rows to pass over: what the reader has already been shown. Not with `before`. */
  offset?: number;
  /** The last row of the previous page; the next page is strictly older. */
  before?: { at: Date; id: string };
  limit: number;
}

/**
 * Notes are append-only: insert, read, and withdraw (which only stamps `withdrawnAt`). There is no
 * method that changes a note's words, on purpose.
 */
export interface NotesStorePort {
  insert(row: {
    source: NoteSource;
    authorUserId: number | null;
    body: string;
    input: NoteInput;
  }): Promise<NoteRow>;
  note(id: string): Promise<NoteRow | null>;
  /** The author's notes not withdrawn, newest first; never their old Roadmap ideas (12-28). */
  mine(userId: number, limit: number): Promise<NoteRow[]>;
  /** Stamps `readByAgentAt` (first time only) on notes a generator run read. */
  markRead(ids: string[], at: Date): Promise<void>;
  /**
   * Stamps `withdrawnAt` on the author's own note; false when not theirs, already withdrawn, or
   * already read by the agent.
   */
  withdraw(id: string, userId: number, at: Date): Promise<boolean>;
  /**
   * For the batch packer (nothing reads this yet): notes not withdrawn, from `after` on, oldest
   * first by (createdAt, id), at most `limit`.
   */
  batch(after: NoteCursor, limit: number): Promise<NoteRow[]>;
  /** The team's feed, newest first by (at, id). */
  feed(query: FeedQuery): Promise<FeedRow[]>;
  /** 12-28: how many rows match, and how many came from the old Roadmap whatever the filter. */
  feedCounts(
    filter: FeedFilter,
  ): Promise<{ matching: number; oldRoadmap: number }>;
  /** Who is in the feed and how many rows each has, by name. */
  feedPeople(): Promise<FeedPerson[]>;
  /** 12-24: the topics Hub agent runs put these notes in, oldest first. */
  topicsOf(noteIds: string[]): Promise<NoteTopicRow[]>;
  /** 12-24: the Hub agent's drafts that use these notes, with what was decided and built. */
  draftsOf(noteIds: string[]): Promise<NoteDraftRow[]>;
  /** 12-28: the Opportunities a product owner moved these notes to. */
  movesOf(noteIds: string[]): Promise<NoteMoveRow[]>;
  /** 12-25: whether each of these notes is a bug, as asked and answered. */
  bugsOf(noteIds: string[]): Promise<NoteBugRow[]>;
  /** 12-24: Settings › Hub agent as stored, and the product owners. */
  hubSettings(): Promise<{ hubAgent: unknown; ownerIds: number[] }>;
}

/** The old Roadmap's own agent filed a few ideas: they have no author, and say so (12-28). */
const AUTHOR = (row: string) =>
  `CASE WHEN ${row}."authorUserId" IS NULL AND ${row}."oldRoadmapCode" IS NOT NULL
        THEN 'The old Roadmap agent' ELSE u."name" END`;

const SELECT = `
  SELECT n."id", n."source", n."authorUserId", ${AUTHOR('n')} AS "authorName", n."body", n."input",
         n."createdAt", n."withdrawnAt", n."readByAgentAt", n."sourceRef",
         n."writtenAt", n."oldRoadmapCode", n."agentTurn", n."movedAt"
    FROM "product_hub_notes" n
    LEFT JOIN "users" u ON u."id" = n."authorUserId"`;

/**
 * What the team's feed holds: people's notes that aren't withdrawn (never the PM Agent's), ideas
 * from the old Roadmap (12-28), and
 * finished interviews the whole Hub may already open (`canReadIdea`'s states), dated by their first
 * send to a product owner. Times are cut to the millisecond, the most a cursor can carry.
 */
const FEED = `
  WITH "feed" AS (
    SELECT 'note' AS "kind", n."id", n."authorUserId", n."body", n."input",
           coalesce(n."writtenAt", n."createdAt") AS "at", n."readByAgentAt", n."oldRoadmapCode"
      FROM "product_hub_notes" n
     WHERE (n."source" = 'person' OR n."oldRoadmapCode" IS NOT NULL) AND n."withdrawnAt" IS NULL
    UNION ALL
    SELECT 'interview', i."id", i."ownerUserId", i."words", i."source",
           date_trunc('milliseconds', d."at"), NULL::timestamptz, NULL
      FROM (SELECT "ideaId", min("submittedAt") AS "at"
              FROM "product_hub_owner_decisions"
             WHERE "ideaId" IS NOT NULL
             GROUP BY "ideaId") d
      JOIN "product_hub_ideas" i ON i."id" = d."ideaId"
     WHERE i."archivedAt" IS NULL AND i."state" IN ('in_interview', 'opportunity')
  )`;

/** The feed's filter, over $1 author, $2 search and $3 old Roadmap only. */
const FEED_FILTER = `
  ($1::int IS NULL OR f."authorUserId" = $1)
  AND ($2::text IS NULL
       OR strpos(lower(concat_ws(' ', f."body", u."name", f."oldRoadmapCode")), lower($2)) > 0)
  AND (NOT $3::boolean OR f."oldRoadmapCode" IS NOT NULL)`;

const filterParams = (f: FeedFilter) => [
  f.authorUserId ?? null,
  f.search || null,
  f.oldRoadmap ?? false,
];

const FEED_ORDER: Record<NoteSort, string> = {
  newest: 'f."at" DESC, f."id" DESC',
  oldest: 'f."at" ASC, f."id" ASC',
  author: 'lower(u."name") ASC NULLS LAST, f."at" DESC, f."id" DESC',
};

@Injectable()
export class NotesStore implements NotesStorePort {
  constructor(private readonly ds: DataSource) {}

  async insert(row: {
    source: NoteSource;
    authorUserId: number | null;
    body: string;
    input: NoteInput;
  }) {
    const [out] = await this.ds.query(
      `INSERT INTO "product_hub_notes" ("source", "authorUserId", "body", "input")
       VALUES ($1, $2, $3, $4) RETURNING "id"`,
      [row.source, row.authorUserId, row.body, row.input],
    );
    const note = await this.note(String(out.id));
    if (!note) throw new Error('note insert returned no row');
    return note;
  }

  async note(id: string): Promise<NoteRow | null> {
    const rows: NoteRow[] = await this.ds.query(`${SELECT} WHERE n."id" = $1`, [
      id,
    ]);
    return rows[0] ?? null;
  }

  mine(userId: number, limit: number): Promise<NoteRow[]> {
    return this.ds.query(
      `${SELECT} WHERE n."authorUserId" = $1 AND n."withdrawnAt" IS NULL
          AND n."oldRoadmapCode" IS NULL
        ORDER BY n."createdAt" DESC, n."id" DESC LIMIT $2`,
      [userId, limit],
    );
  }

  async markRead(ids: string[], at: Date): Promise<void> {
    if (!ids.length) return;
    await this.ds.query(
      `UPDATE "product_hub_notes" SET "readByAgentAt" = $2
        WHERE "id" = ANY($1::uuid[]) AND "readByAgentAt" IS NULL`,
      [ids, at],
    );
  }

  async withdraw(id: string, userId: number, at: Date): Promise<boolean> {
    const out: unknown = await this.ds.query(
      `UPDATE "product_hub_notes" SET "withdrawnAt" = $3
        WHERE "id" = $1 AND "authorUserId" = $2 AND "withdrawnAt" IS NULL
          AND "readByAgentAt" IS NULL
        RETURNING "id"`,
      [id, userId, at],
    );
    return returnedRows(out).length > 0;
  }

  batch(after: NoteCursor, limit: number): Promise<NoteRow[]> {
    if (after.id) {
      return this.ds.query(
        `${SELECT} WHERE n."withdrawnAt" IS NULL AND n."movedAt" IS NULL
            AND (n."createdAt", n."id") > ($1, $2::uuid)
          ORDER BY n."createdAt" ASC, n."id" ASC LIMIT $3`,
        [after.at, after.id, limit],
      );
    }
    return this.ds.query(
      `${SELECT} WHERE n."withdrawnAt" IS NULL AND n."movedAt" IS NULL AND n."createdAt" >= $1
        ORDER BY n."createdAt" ASC, n."id" ASC LIMIT $2`,
      [after.at, limit],
    );
  }

  feed({
    before,
    sort = 'newest',
    offset = 0,
    limit,
    ...filter
  }: FeedQuery): Promise<FeedRow[]> {
    return this.ds.query(
      `${FEED}
       SELECT f."kind", f."id", f."authorUserId", ${AUTHOR('f')} AS "authorName", f."body", f."input",
              f."at", f."readByAgentAt", f."oldRoadmapCode"
         FROM "feed" f
         LEFT JOIN "users" u ON u."id" = f."authorUserId"
        WHERE ${FEED_FILTER}
          AND ($4::timestamptz IS NULL OR (f."at", f."id") < ($4::timestamptz, $5::uuid))
        ORDER BY ${FEED_ORDER[sort]}
        LIMIT $6 OFFSET $7`,
      [
        ...filterParams(filter),
        before?.at ?? null,
        before?.id ?? null,
        limit,
        offset,
      ],
    );
  }

  async feedCounts(filter: FeedFilter) {
    const [row] = await this.ds.query(
      `${FEED}
       SELECT count(*) FILTER (WHERE ${FEED_FILTER})::int AS "matching",
              count(f."oldRoadmapCode")::int AS "oldRoadmap"
         FROM "feed" f
         LEFT JOIN "users" u ON u."id" = f."authorUserId"`,
      filterParams(filter),
    );
    return {
      matching: Number(row?.matching ?? 0),
      oldRoadmap: Number(row?.oldRoadmap ?? 0),
    };
  }

  feedPeople(): Promise<FeedPerson[]> {
    return this.ds.query(
      `${FEED}
       SELECT f."authorUserId" AS "userId", u."name", count(*)::int AS "count"
         FROM "feed" f
         LEFT JOIN "users" u ON u."id" = f."authorUserId"
        WHERE f."authorUserId" IS NOT NULL
        GROUP BY f."authorUserId", u."name"
        ORDER BY lower(u."name") NULLS LAST, f."authorUserId"`,
    );
  }

  async topicsOf(noteIds: string[]): Promise<NoteTopicRow[]> {
    if (!noteIds.length) return [];
    return this.ds.query(
      `SELECT t."noteId", t."runId", t."themeKey", t."title", t."outcome", t."needNotes",
              t."needSignals", t."createdAt" AS "at", o."others", w."reason"
         FROM "product_hub_note_topics" t
         LEFT JOIN LATERAL (
           SELECT x."value"->>'reason' AS "reason"
             FROM "product_hub_generation_runs" r,
                  jsonb_array_elements(CASE jsonb_typeof(r."report"->'dropped')
                    WHEN 'array' THEN r."report"->'dropped' ELSE '[]'::jsonb END) x
            WHERE r."id" = t."runId" AND x."value"->>'themeKey' = t."themeKey"
            LIMIT 1
         ) w ON true
         CROSS JOIN LATERAL (
           SELECT coalesce(json_agg(json_build_object(
                    'id', n."id", 'authorName', u."name", 'body', n."body",
                    'createdAt', coalesce(n."writtenAt", n."createdAt"))
                    ORDER BY n."createdAt", n."id"), '[]'::json) AS "others"
             FROM "product_hub_note_topics" s
             JOIN "product_hub_notes" n ON n."id" = s."noteId"
             LEFT JOIN "users" u ON u."id" = n."authorUserId"
            WHERE s."runId" = t."runId" AND s."themeKey" = t."themeKey"
              AND s."noteId" <> t."noteId" AND n."source" = 'person' AND n."withdrawnAt" IS NULL
         ) o
        WHERE t."noteId" = ANY($1::uuid[])
        ORDER BY t."createdAt", t."themeKey"`,
      [noteIds],
    );
  }

  async draftsOf(noteIds: string[]): Promise<NoteDraftRow[]> {
    if (!noteIds.length) return [];
    return this.ds.query(
      `SELECT x."noteId", g."id" AS "draftId", g."title", g."state", g."dropReason",
              g."waiting", stop."answer" AS "stopAnswer", si."title" AS "sameAsTitle",
              g."createdAt", g."updatedAt",
              g."withOwnerAt", g."reactedAt", ru."name" AS "reactedByName", g."reactionNote",
              (SELECT count(DISTINCT s."sourceRef")::int FROM "product_hub_draft_signals" s
                WHERE s."draftId" = g."id") AS "sources",
              coalesce(d."decidedAt", g."decidedAt") AS "decidedAt", du."name" AS "decidedByName",
              d."feedback", o."code", lu."name" AS "leaderName", o."stageOverride",
              o."stageOverrideAt", o."releasedAt", o."notPursuingAt", o."archivedAt"
         FROM (SELECT DISTINCT "noteId", "draftId" FROM "product_hub_draft_signals"
                WHERE "noteId" = ANY($1::uuid[])) x
         JOIN "product_hub_generated_drafts" g ON g."id" = x."draftId"
         LEFT JOIN LATERAL (
           SELECT * FROM "product_hub_owner_decisions" od
            WHERE od."generatedDraftId" = g."id" ORDER BY od."round" DESC LIMIT 1
         ) d ON true
         LEFT JOIN "product_hub_opportunities" o
           ON o."id" = coalesce(g."opportunityId", d."opportunityId")
         LEFT JOIN LATERAL (
           SELECT q->'answer' AS "answer" FROM jsonb_array_elements(g."questions") q
            WHERE g."dropReason" LIKE 'stopped:%'
              AND q->>'id' = split_part(g."dropReason", ':', 3) LIMIT 1
         ) stop ON true
         LEFT JOIN "product_hub_opportunities" same
           ON g."dropReason" LIKE 'stopped:same_as:%'
          AND same."code" = split_part(g."dropReason", ':', 4)
         LEFT JOIN "product_hub_ideas" si ON si."id" = same."ideaId"
         LEFT JOIN "users" ru ON ru."id" = g."reactedBy"
         LEFT JOIN "users" du ON du."id" = d."decidedBy"
         LEFT JOIN "users" lu ON lu."id" = o."leaderUserId"
        ORDER BY g."createdAt", g."id"`,
      [noteIds],
    );
  }

  async movesOf(noteIds: string[]): Promise<NoteMoveRow[]> {
    if (!noteIds.length) return [];
    return this.ds.query(
      `SELECT n."id" AS "noteId", n."movedAt" AS "at", bu."name" AS "byName", o."code",
              lu."name" AS "leaderName", o."stageOverride", o."stageOverrideAt", o."releasedAt",
              o."notPursuingAt", o."archivedAt"
         FROM "product_hub_notes" n
         JOIN "product_hub_opportunities" o ON o."id" = n."movedOpportunityId"
         LEFT JOIN "users" bu ON bu."id" = n."movedBy"
         LEFT JOIN "users" lu ON lu."id" = o."leaderUserId"
        WHERE n."id" = ANY($1::uuid[])`,
      [noteIds],
    );
  }

  async bugsOf(noteIds: string[]): Promise<NoteBugRow[]> {
    if (!noteIds.length) return [];
    return this.ds.query(
      `SELECT x."noteId", q."status", q."askedUserId", au."name" AS "askedName", q."answeredAt",
              bu."name" AS "answeredByName", q."reportId", q."reportCode"
         FROM "product_hub_bug_question_notes" x
         JOIN "product_hub_bug_questions" q ON q."id" = x."questionId"
         LEFT JOIN "users" au ON au."id" = q."askedUserId"
         LEFT JOIN "users" bu ON bu."id" = q."answeredBy"
        WHERE x."noteId" = ANY($1::uuid[]) AND q."status" <> 'withdrawn'`,
      [noteIds],
    );
  }

  async hubSettings() {
    const [row] = await this.ds.query(
      `SELECT "hubAgent", "decisionOwnerUserIds", "productOwnerUserId"
         FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const list = ((row?.decisionOwnerUserIds as number[] | null) ?? []).map(
      Number,
    );
    const fallback = row?.productOwnerUserId
      ? [Number(row.productOwnerUserId)]
      : [];
    return {
      hubAgent: (row?.hubAgent as unknown) ?? null,
      ownerIds: list.length ? list : fallback,
    };
  }
}
