import { Injectable } from '@nestjs/common';
import { recordHubEvent, returnedRows } from '../front-door/hub-events';
import { DataSource, EntityManager } from 'typeorm';
import type { IdeaState } from '../capture/capture.constants';
import { IDEA_LOCK_NAMESPACE } from '../pieces/pieces.constants';
import { PieceTx, SqlPieceTx } from '../pieces/pieces.store';
import {
  IMPORT_LIMITS,
  ImportCount,
  ImportStatus,
  ImportTrigger,
} from './old-roadmap-import.constants';
import type { OldRoadmapLanding } from './old-roadmap.constants';
import type { ReadQuery } from './old-roadmap.reader';
import {
  OLD_PRD_LABEL,
  oldPrdBody,
  type OldPrdSections,
  sameOldPrd,
} from './old-roadmap-prd.rules';
import type { StoredVerdict } from './old-roadmap.rules';

/** One old item the copy brought over, with what the Hub has done to its idea since. */
export interface ImportRow {
  id: string;
  oldItemId: string;
  code: string;
  ideaId: string;
  landing: OldRoadmapLanding;
  landedState: IdeaState;
  factsHash: string;
  lastTouchedAt: Date;
  textHash: string;
  gradedHash: string | null;
  verdicts: StoredVerdict[];
  goneAt: Date | null;
  /** The idea now. */
  state: IdeaState;
  title: string;
  words: string;
  hasPersonEvidence: boolean;
  hasInterview: boolean;
  /** Its idea has a PRD document, whoever wrote it. */
  hasPrdDocument: boolean;
}

export type NewImport = Omit<
  ImportRow,
  | 'id'
  | 'state'
  | 'title'
  | 'words'
  | 'hasPersonEvidence'
  | 'hasInterview'
  | 'hasPrdDocument'
  | 'goneAt'
> & { costUsd: number; refreshId: string };

export interface ReviewItem {
  oldItemId: string;
  landing: string;
  landingReason: string;
  overrideLanding: string | null;
  leftOut: boolean;
  graded: boolean;
  typeKey: string;
  verdicts: StoredVerdict[];
}

/** The dry run whose review (lands as, leave out) the copy honours, and whose grades it may reuse. */
export interface ReviewRun {
  id: string;
  createdAt: Date;
  criteriaVersions: Record<string, { criteriaSetId: string; version: number }>;
  matrixVersion: number | null;
  items: Map<string, ReviewItem>;
}

export interface RefreshRow {
  id: string;
  trigger: ImportTrigger;
  status: ImportStatus;
  startedBy: number | null;
  reviewRunId: string | null;
  model: string | null;
  capUsd: number;
  itemCount: number;
  costUsd: number;
  counts: Record<ImportCount, number>;
  createdAt: Date;
  updatedAt: Date;
  finishedAt: Date | null;
}

export interface NewIdea {
  title: string;
  words: string;
  state: IdeaState;
  typeId: string | null;
  ownerUserId: number;
  oldRoadmapCode: string;
}

/** One item's writes, in one transaction under the idea's lock (HP4: one writer per idea). */
export interface ImportTx {
  insertIdea(row: NewIdea): Promise<string>;
  /** Changes the idea's text and/or state. Only ever called on an idea the copy still owns. */
  updateIdea(
    ideaId: string,
    patch: Partial<Pick<NewIdea, 'title' | 'words' | 'state'>>,
  ): Promise<void>;
  /** Chunk 05's piece transaction for this idea (pins, evidence, lock events, chunk 08's insert). */
  /** 12-28: a product owner moved it by hand, so its number is the Hub's already. */
  codeTaken(code: string): Promise<boolean>;
  pieces(ideaId: string): PieceTx;
  upsertImport(row: NewImport): Promise<void>;
  /**
   * The old item's PRD as the idea's PRD document: its first version, or a next one while the
   * latest is still the copy's own. A document the Hub or a person wrote is never touched.
   * Returns whether it wrote one.
   */
  savePrd(ideaId: string, sections: OldPrdSections, at: Date): Promise<boolean>;
  /** Records that a refresh looked at an item and kept it (hashes and last-seen refresh only). */
  touchImport(
    oldItemId: string,
    patch: {
      factsHash: string;
      lastTouchedAt: Date;
      refreshId: string;
      goneAt?: Date | null;
    },
  ): Promise<void>;
}

export interface ImportStorePort {
  /**
   * Runs the old Roadmap reads in `fn` inside one `READ ONLY` transaction, so even a bug cannot
   * write to the old Roadmap: Postgres refuses any INSERT, UPDATE, DELETE or DDL there.
   */
  readOnly<T>(fn: (query: ReadQuery) => Promise<T>): Promise<T>;
  imports(): Promise<ImportRow[]>;
  reviewRun(): Promise<ReviewRun | null>;
  typeIds(): Promise<Map<string, string>>;
  /** The product owner from Settings, and which of `userIds` are real users. */
  owners(
    userIds: number[],
  ): Promise<{ productOwnerUserId: number | null; users: Set<number> }>;
  write<T>(ideaId: string | null, fn: (tx: ImportTx) => Promise<T>): Promise<T>;
  // Refreshes
  closeStale(active: Set<string>): Promise<void>;
  running(): Promise<RefreshRow | null>;
  insertRefresh(row: {
    trigger: ImportTrigger;
    startedBy: number | null;
    reviewRunId: string | null;
    model: string;
    capUsd: number;
    itemCount: number;
  }): Promise<string>;
  addCounts(
    id: string,
    counts: Partial<Record<ImportCount, number>>,
    costUsd: number,
  ): Promise<void>;
  finish(id: string, status: ImportStatus): Promise<void>;
  stop(id: string): Promise<boolean>;
  status(id: string): Promise<ImportStatus | null>;
  history(limit: number): Promise<RefreshRow[]>;
  importedCount(): Promise<number>;
}

export const IMPORT_STORE = Symbol('IMPORT_STORE');

const num = (v: unknown) => Number(v ?? 0);

class SqlImportTx implements ImportTx {
  constructor(private readonly m: EntityManager) {}

  async insertIdea(row: NewIdea): Promise<string> {
    // `kind`/`status` are the pre-HP10 columns, still NOT NULL: an idea that's `new`, as capture
    // writes them (chunk 04); reads use `state`.
    const [created] = await this.m.query(
      `INSERT INTO "product_hub_ideas"
         ("kind", "status", "state", "words", "source", "title", "typeId", "ownerUserId",
          "oldRoadmapCode")
       VALUES ('idea', 'new', $1, $2, 'typed', $3, $4, $5, $6) RETURNING "id"`,
      [
        row.state,
        row.words,
        row.title,
        row.typeId,
        row.ownerUserId,
        row.oldRoadmapCode,
      ],
    );
    await this.lock(created.id);
    // Chunk 10c: the inbox row, in the item's transaction.
    await recordHubEvent(this.m, {
      kind: 'idea_created',
      ideaId: created.id,
      actorKind: 'code',
      payload: {
        source: 'old_roadmap',
        code: row.oldRoadmapCode,
        state: row.state,
      },
    });
    return created.id as string;
  }

  async updateIdea(
    ideaId: string,
    patch: Partial<Pick<NewIdea, 'title' | 'words' | 'state'>>,
  ): Promise<void> {
    const sets: string[] = [];
    const args: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) continue;
      args.push(v);
      sets.push(`"${k}" = $${args.length}`);
    }
    if (!sets.length) return;
    args.push(ideaId);
    const [before] = patch.state
      ? await this.m.query(
          `SELECT "state" FROM "product_hub_ideas" WHERE "id" = $1`,
          [ideaId],
        )
      : [null];
    await this.m.query(
      `UPDATE "product_hub_ideas" SET ${sets.join(', ')}, "updatedAt" = now()
        WHERE "id" = $${args.length}`,
      args,
    );
    if (before && patch.state && before.state !== patch.state) {
      await recordHubEvent(this.m, {
        kind: 'idea_state_changed',
        ideaId,
        actorKind: 'code',
        payload: { from: before.state, to: patch.state, source: 'old_roadmap' },
      });
    }
  }

  async codeTaken(code: string): Promise<boolean> {
    const [row] = await this.m.query(
      `SELECT 1 FROM "product_hub_opportunities" WHERE upper("code") = upper($1)`,
      [code],
    );
    return !!row;
  }

  pieces(ideaId: string): PieceTx {
    return new SqlPieceTx(this.m, ideaId);
  }

  async upsertImport(row: NewImport): Promise<void> {
    await this.m.query(
      `INSERT INTO "product_hub_old_roadmap_imports"
         ("oldItemId", "code", "ideaId", "landing", "landedState", "factsHash", "lastTouchedAt",
          "textHash", "gradedHash", "verdicts", "costUsd", "lastRefreshId")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT ("oldItemId") DO UPDATE SET
         "code" = EXCLUDED."code", "landing" = EXCLUDED."landing",
         "landedState" = EXCLUDED."landedState", "factsHash" = EXCLUDED."factsHash",
         "lastTouchedAt" = EXCLUDED."lastTouchedAt", "textHash" = EXCLUDED."textHash",
         "gradedHash" = EXCLUDED."gradedHash", "verdicts" = EXCLUDED."verdicts",
         "costUsd" = "product_hub_old_roadmap_imports"."costUsd" + EXCLUDED."costUsd",
         "lastRefreshId" = EXCLUDED."lastRefreshId", "goneAt" = NULL, "updatedAt" = now()`,
      [
        row.oldItemId,
        row.code,
        row.ideaId,
        row.landing,
        row.landedState,
        row.factsHash,
        row.lastTouchedAt,
        row.textHash,
        row.gradedHash,
        JSON.stringify(row.verdicts ?? []),
        row.costUsd,
        row.refreshId,
      ],
    );
  }

  async savePrd(
    ideaId: string,
    sections: OldPrdSections,
    at: Date,
  ): Promise<boolean> {
    const keys = Object.keys(sections);
    if (!keys.length) return false;
    const rows: {
      version: number | null;
      status: string;
      label: string;
      body: any;
    }[] = await this.m.query(
      `SELECT "version", "status", "label", "body" FROM "product_hub_prd_versions"
        WHERE "ideaId" = $1 AND "status" IN ('writing', 'written')
        ORDER BY "version" DESC NULLS FIRST LIMIT 1`,
      [ideaId],
    );
    const latest = rows[0];
    if (
      latest &&
      (latest.status === 'writing' ||
        latest.label !== OLD_PRD_LABEL ||
        sameOldPrd(latest.body, sections))
    )
      return false;
    // `edited`, as an accepted draft's first version is: the sections are kept text.
    const out: { id: string }[] = await this.m.query(
      `INSERT INTO "product_hub_prd_versions"
         ("ideaId", "version", "status", "trigger", "label", "body", "sectionsWritten", "author",
          "writtenAt", "changeSummary")
       VALUES ($1, $2, 'written', 'edited', $3::varchar, $4::jsonb, $5::text[], 'hub', now(),
               $3::varchar)
       ON CONFLICT DO NOTHING RETURNING "id"`,
      [
        ideaId,
        Number(latest?.version ?? 0) + 1,
        OLD_PRD_LABEL,
        JSON.stringify(oldPrdBody(sections, at)),
        keys,
      ],
    );
    return out.length > 0;
  }

  async touchImport(
    oldItemId: string,
    patch: {
      factsHash: string;
      lastTouchedAt: Date;
      refreshId: string;
      goneAt?: Date | null;
    },
  ): Promise<void> {
    await this.m.query(
      `UPDATE "product_hub_old_roadmap_imports"
          SET "factsHash" = $2, "lastTouchedAt" = $3, "lastRefreshId" = $4,
              "goneAt" = CASE WHEN $5::boolean THEN $6::timestamptz ELSE "goneAt" END,
              "updatedAt" = now()
        WHERE "oldItemId" = $1`,
      [
        oldItemId,
        patch.factsHash,
        patch.lastTouchedAt,
        patch.refreshId,
        patch.goneAt !== undefined,
        patch.goneAt ?? null,
      ],
    );
  }

  async lock(ideaId: string) {
    await this.m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
      IDEA_LOCK_NAMESPACE,
      ideaId,
    ]);
  }
}

/**
 * Every read and write the copy makes. Reads Hub tables only (the old Roadmap is read by
 * OldRoadmapReader, SELECTs only); writes only `product_hub_ideas`, chunk 05's piece tables,
 * `product_hub_prd_versions`, `product_hub_opportunities` and the two `product_hub_old_roadmap_*` tables. Never a
 * notification, a question, a move or an email.
 */
@Injectable()
export class OldRoadmapImportStore implements ImportStorePort {
  constructor(private readonly dataSource: DataSource) {}

  readOnly<T>(fn: (query: ReadQuery) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      return fn((sql, params) => m.query(sql, params));
    });
  }

  private q(sql: string, params?: unknown[]) {
    return this.dataSource.query(sql, params);
  }

  async imports(): Promise<ImportRow[]> {
    const rows = await this.q(
      `SELECT m."id", m."oldItemId", m."code", m."ideaId", m."landing", m."landedState",
              m."factsHash", m."lastTouchedAt", m."textHash", m."gradedHash", m."verdicts",
              m."goneAt", i."state", i."title", i."words",
              EXISTS (SELECT 1 FROM "product_hub_criterion_evidence" e
                       WHERE e."ideaId" = m."ideaId" AND e."recordedBy" = 'person') AS "hasPersonEvidence",
              (EXISTS (SELECT 1 FROM "product_hub_interview_runs" r WHERE r."ideaId" = m."ideaId")
               OR EXISTS (SELECT 1 FROM "product_hub_interview_questions" q
                           WHERE q."ideaId" = m."ideaId")) AS "hasInterview",
              EXISTS (SELECT 1 FROM "product_hub_prd_versions" v
                       WHERE v."ideaId" = m."ideaId" AND v."status" = 'written') AS "hasPrdDocument"
         FROM "product_hub_old_roadmap_imports" m
         JOIN "product_hub_ideas" i ON i."id" = m."ideaId"`,
    );
    return rows.map((r: any) => ({
      ...r,
      lastTouchedAt: new Date(r.lastTouchedAt),
      verdicts: r.verdicts ?? [],
      hasPersonEvidence: !!r.hasPersonEvidence,
      hasInterview: !!r.hasInterview,
      hasPrdDocument: !!r.hasPrdDocument,
    }));
  }

  async reviewRun(): Promise<ReviewRun | null> {
    const [run] = await this.q(
      `SELECT "id", "createdAt", "criteriaVersions", "matrixVersion"
         FROM "product_hub_assessment_runs" ORDER BY "createdAt" DESC LIMIT 1`,
    );
    if (!run) return null;
    const items = await this.q(
      `SELECT "opportunityId" AS "oldItemId", "landing", "landingReason", "overrideLanding",
              "leftOut", "graded", "typeKey", "verdicts"
         FROM "product_hub_assessment_items" WHERE "runId" = $1`,
      [run.id],
    );
    return {
      id: run.id,
      createdAt: new Date(run.createdAt),
      criteriaVersions: run.criteriaVersions ?? {},
      matrixVersion: run.matrixVersion ?? null,
      items: new Map(
        items.map((i: any) => [
          i.oldItemId,
          { ...i, verdicts: i.verdicts ?? [] } as ReviewItem,
        ]),
      ),
    };
  }

  async typeIds(): Promise<Map<string, string>> {
    const rows = await this.q(
      `SELECT "id", "key" FROM "product_hub_types" WHERE "archivedAt" IS NULL`,
    );
    return new Map(rows.map((r: any) => [r.key, r.id]));
  }

  async owners(
    userIds: number[],
  ): Promise<{ productOwnerUserId: number | null; users: Set<number> }> {
    const [settings] = await this.q(
      `SELECT "productOwnerUserId" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const ids = [...new Set(userIds.filter((id) => id > 0))];
    const rows = ids.length
      ? await this.q(`SELECT "id" FROM "users" WHERE "id" = ANY($1::int[])`, [
          ids,
        ])
      : [];
    return {
      productOwnerUserId: settings?.productOwnerUserId ?? null,
      users: new Set(rows.map((r: any) => Number(r.id))),
    };
  }

  write<T>(
    ideaId: string | null,
    fn: (tx: ImportTx) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(async (m) => {
      const tx = new SqlImportTx(m);
      if (ideaId) await tx.lock(ideaId);
      return fn(tx);
    });
  }

  async closeStale(active: Set<string>): Promise<void> {
    const stale = await this.q(
      `SELECT "id" FROM "product_hub_old_roadmap_refreshes"
        WHERE "status" = 'running' AND "updatedAt" < now() - ($1 || ' minutes')::interval`,
      [String(IMPORT_LIMITS.STALE_RUN_MINUTES)],
    );
    for (const r of stale) {
      if (active.has(r.id)) continue;
      await this.q(
        `UPDATE "product_hub_old_roadmap_refreshes"
            SET "status" = 'interrupted', "finishedAt" = now(), "updatedAt" = now()
          WHERE "id" = $1 AND "status" = 'running'`,
        [r.id],
      );
    }
  }

  async running(): Promise<RefreshRow | null> {
    const [row] = await this.q(
      `SELECT * FROM "product_hub_old_roadmap_refreshes" WHERE "status" = 'running'
        ORDER BY "createdAt" DESC LIMIT 1`,
    );
    return row ? view(row) : null;
  }

  async insertRefresh(row: {
    trigger: ImportTrigger;
    startedBy: number | null;
    reviewRunId: string | null;
    model: string;
    capUsd: number;
    itemCount: number;
  }): Promise<string> {
    const [created] = await this.q(
      `INSERT INTO "product_hub_old_roadmap_refreshes"
         ("trigger", "startedBy", "reviewRunId", "model", "capUsd", "itemCount")
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING "id"`,
      [
        row.trigger,
        row.startedBy,
        row.reviewRunId,
        row.model,
        row.capUsd,
        row.itemCount,
      ],
    );
    return created.id as string;
  }

  async addCounts(
    id: string,
    counts: Partial<Record<ImportCount, number>>,
    costUsd: number,
  ): Promise<void> {
    const sets = Object.entries(counts)
      .filter(([, n]) => n)
      .map(([k, n]) => `"${k}" = "${k}" + ${Math.floor(Number(n))}`);
    await this.q(
      `UPDATE "product_hub_old_roadmap_refreshes"
          SET ${[...sets, `"costUsd" = "costUsd" + $2`].join(', ')}, "updatedAt" = now()
        WHERE "id" = $1`,
      [id, Math.round(costUsd * 10_000) / 10_000],
    );
  }

  async finish(id: string, status: ImportStatus): Promise<void> {
    // Chunk 10c: the refresh's inbox row, in the same transaction as its finish.
    await this.dataSource.transaction(async (m) => {
      const rows = returnedRows<{ trigger: string; startedBy: number | null }>(
        await m.query(
          `UPDATE "product_hub_old_roadmap_refreshes"
              SET "status" = $2, "finishedAt" = now(), "updatedAt" = now()
            WHERE "id" = $1 AND "status" IN ('running', 'stopped')
            RETURNING "trigger", "startedBy"`,
          [id, status],
        ),
      );
      if (!rows.length) return;
      await recordHubEvent(m, {
        kind: 'old_roadmap_refresh',
        actorKind: rows[0].startedBy ? 'person' : 'code',
        actorUserId: rows[0].startedBy,
        payload: { refreshId: id, status, trigger: rows[0].trigger },
      });
    });
  }

  async stop(id: string): Promise<boolean> {
    const rows = await this.q(
      `UPDATE "product_hub_old_roadmap_refreshes" SET "status" = 'stopped', "updatedAt" = now()
        WHERE "id" = $1 AND "status" = 'running' RETURNING "id"`,
      [id],
    );
    return rows.length > 0;
  }

  async status(id: string): Promise<ImportStatus | null> {
    const [row] = await this.q(
      `SELECT "status" FROM "product_hub_old_roadmap_refreshes" WHERE "id" = $1`,
      [id],
    );
    return row?.status ?? null;
  }

  async history(limit: number): Promise<RefreshRow[]> {
    const rows = await this.q(
      `SELECT * FROM "product_hub_old_roadmap_refreshes" ORDER BY "createdAt" DESC LIMIT $1`,
      [limit],
    );
    return rows.map(view);
  }

  async importedCount(): Promise<number> {
    const [row] = await this.q(
      `SELECT count(*)::int AS "n" FROM "product_hub_old_roadmap_imports"`,
    );
    return num(row?.n);
  }
}

function view(r: any): RefreshRow {
  return {
    id: r.id,
    trigger: r.trigger,
    status: r.status,
    startedBy: r.startedBy ?? null,
    reviewRunId: r.reviewRunId ?? null,
    model: r.model ?? null,
    capUsd: num(r.capUsd),
    itemCount: num(r.itemCount),
    costUsd: num(r.costUsd),
    counts: {
      added: num(r.added),
      updated: num(r.updated),
      closed: num(r.closed),
      regraded: num(r.regraded),
      reused: num(r.reused),
      unchanged: num(r.unchanged),
      kept: num(r.kept),
      leftOut: num(r.leftOut),
      notReached: num(r.notReached),
      failed: num(r.failed),
    },
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    finishedAt: r.finishedAt ?? null,
  };
}
