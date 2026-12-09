import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CAPTURE_LIMITS } from './capture.constants';
import type { CaptureSource, IdeaState } from './capture.constants';
import type { TypeOption } from './capture.rules';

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
  Pick<IdeaRow, 'state' | 'title' | 'typeId' | 'area' | 'readyForInterviewAt'>
>;

/** Every read and write capture makes. Writes go only to `product_hub_ideas` and `_idea_links`. */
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
  update(
    id: string,
    patch: IdeaPatch & { understanding?: unknown },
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
}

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
    const [created] = await this.dataSource.query(
      // `kind` and `status` are pre-HP10 columns, still NOT NULL-checked: filled, never read.
      `INSERT INTO "product_hub_ideas"
         ("kind", "status", "state", "words", "source", "title", "ownerUserId")
       VALUES ('idea', 'new', 'not_started', $1, $2, $3, $4) RETURNING ${IDEA_COLUMNS}`,
      [row.words, row.source, row.title, row.ownerUserId],
    );
    return created as IdeaRow;
  }

  async update(
    id: string,
    patch: IdeaPatch & { understanding?: unknown },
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
    await this.dataSource.query(
      `UPDATE "product_hub_ideas" SET ${sets.join(', ')}, "updatedAt" = now()
        WHERE "id" = $${values.length}`,
      values,
    );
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
      `SELECT ${IDEA_COLUMNS} FROM "product_hub_ideas"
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
}
