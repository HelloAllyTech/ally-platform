import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { AiService } from 'src/ai/service/ai.service';
import { LoggerService } from 'src/logger/logger.service';
import { REGROUP_ACTIVE_STATES } from '../entity/kb-book-regroup.entity';
import { KbCorpus } from '../enum/knowledge-base.enum';
import { REGROUP_UNDO_DAYS } from './kb-book-regroup.service';

/** Documents per run; the next run takes the rest. */
const BATCH = 200;
/** Off switch for the scheduled run (the staff routes still work). */
export const PURGE_SWITCH = 'KB_BOOK_PURGE';

export interface PurgeCandidate {
  documentId: string;
  corpus: KbCorpus;
  currentVersion: number;
  rows: number;
  indexedRows: number;
}

export interface PurgeOutcome {
  dryRun: boolean;
  retentionDays: number;
  documents: number;
  rows: number;
  /** Retired Weaviate objects: counted from Postgres in a dry run, as deleted in a real one. */
  vectors: number;
  chapters: number;
  /** Documents with retired rows that are still inside an Undo or rollback window. */
  protectedDocuments: number;
  failed: Array<{ documentId: string; error: string }>;
}

/**
 * The purge of retired knowledge (plan P9, X8: "a scheduled job removes the old set" after the
 * 7-day Undo). P7's migration and P9's regroups switch a document to a new chunk version and keep
 * the old one, retired in Weaviate, so a rollback or Undo can bring it back. Nothing removed them.
 *
 * What it deletes, per document: the Weaviate objects in `state = retired` (an equality in ally-ai,
 * so live and staged objects can never match), then the Postgres rows of every version but the
 * current one. Then archived chapters no row points at any more.
 *
 * What it never touches: the current version; archived documents (unarchiving needs their rows);
 * any document of a regroup in flight (its staged version) or of a P7 migration not finished;
 * any document switched, or changed, inside the retention window (the Undo and rollback need
 * them). Idempotent: a second run finds nothing; a run interrupted halfway is finished by the next.
 * A dry run counts the same set and writes nothing.
 */
@Injectable()
export class KbBookPurgeService {
  private readonly logger = LoggerService.getInstance(KbBookPurgeService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly aiService: AiService,
  ) {}

  /** Daily, 03:40 server time. One instance at a time (advisory lock); off with KB_BOOK_PURGE=off. */
  @Cron('0 40 3 * * *')
  async scheduled(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    if ((process.env[PURGE_SWITCH] ?? '').toLowerCase() === 'off') return;
    try {
      const out = await this.run({ dryRun: false });
      if (out.documents || out.chapters) {
        this.logger.info(
          `Book purge: ${out.documents} document(s), ${out.rows} row(s), ${out.vectors} vector(s), ${out.chapters} chapter(s)`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Book purge failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async run(
    options: {
      dryRun?: boolean;
      retentionDays?: number;
      chatbotId?: string;
    } = {},
  ): Promise<PurgeOutcome> {
    const dryRun = options.dryRun !== false;
    const retentionDays = Math.max(
      REGROUP_UNDO_DAYS,
      options.retentionDays ?? REGROUP_UNDO_DAYS,
    );
    if (dryRun) return this.purge(true, retentionDays, options.chatbotId);
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    try {
      const [{ ok }] = (await runner.query(
        `SELECT pg_try_advisory_lock(hashtext('kb-book-purge')) AS ok`,
      )) as Array<{ ok: boolean }>;
      if (!ok) {
        throw new Error('Another purge is running. Try again in a minute.');
      }
      try {
        return await this.purge(false, retentionDays, options.chatbotId);
      } finally {
        await runner.query(
          `SELECT pg_advisory_unlock(hashtext('kb-book-purge'))`,
        );
      }
    } finally {
      await runner.release();
    }
  }

  private async purge(
    dryRun: boolean,
    retentionDays: number,
    chatbotId?: string,
  ): Promise<PurgeOutcome> {
    const { candidates, protectedDocuments } = await this.candidates(
      retentionDays,
      chatbotId,
    );
    const out: PurgeOutcome = {
      dryRun,
      retentionDays,
      documents: 0,
      rows: 0,
      vectors: 0,
      chapters: 0,
      protectedDocuments,
      failed: [],
    };
    for (const c of candidates) {
      if (dryRun) {
        out.documents += 1;
        out.rows += c.rows;
        out.vectors += c.indexedRows;
        continue;
      }
      try {
        // Weaviate first: if it fails the rows stay, and the next run tries again.
        const res = await this.aiService.deleteRetiredKnowledgeChunks(
          c.documentId,
          c.corpus,
        );
        const deleted = (await this.dataSource.query(
          `DELETE FROM kb_document_chunks c
            USING kb_documents d
            WHERE c.document_id = $1 AND d.id = c.document_id
              AND d.chunk_version = $2 AND c.chunk_version <> d.chunk_version
              AND d.archived_at IS NULL`,
          [c.documentId, c.currentVersion],
        )) as unknown;
        out.documents += 1;
        out.rows += affected(deleted);
        out.vectors += Number(res?.deleted ?? 0);
      } catch (error) {
        out.failed.push({
          documentId: c.documentId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    out.chapters = await this.chapters(dryRun, retentionDays, chatbotId);
    return out;
  }

  /**
   * Documents with rows of a version that no longer answers, outside every window. The guards are
   * in SQL so the dry run and the run read the same set.
   */
  async candidates(
    retentionDays: number,
    chatbotId?: string,
  ): Promise<{ candidates: PurgeCandidate[]; protectedDocuments: number }> {
    const rows = (await this.dataSource.query(
      `WITH old AS (
         SELECT c.document_id,
                count(*)::int AS rows,
                count(*) FILTER (WHERE c.upload_status = 'success')::int AS indexed_rows
           FROM kb_document_chunks c
           JOIN kb_documents d ON d.id = c.document_id
          WHERE c.chunk_version <> d.chunk_version
            AND d.archived_at IS NULL
            AND ($3::uuid IS NULL OR d.owner_chatbot_id = $3::uuid)
          GROUP BY c.document_id
       ),
       guarded AS (
         SELECT DISTINCT (e->>'documentId')::uuid AS document_id
           FROM kb_book_regroups r, jsonb_array_elements(r.documents) e
          WHERE r.state = ANY($2::text[])
             OR (r.applied_at IS NOT NULL
                 AND r.applied_at > now() - make_interval(days => $1::int))
             OR (r.undone_at IS NOT NULL
                 AND r.undone_at > now() - make_interval(days => $1::int))
         UNION
         SELECT DISTINCT (e->>'documentId')::uuid
           FROM kb_book_migrations m, jsonb_array_elements(m.documents) e
          WHERE m.state IN ('queued', 'running', 'failed')
             OR COALESCE(m.migrated_at, m.started_at) > now() - make_interval(days => $1::int)
             OR m.rolled_back_at > now() - make_interval(days => $1::int)
       )
       SELECT o.document_id, d.corpus, d.chunk_version, o.rows, o.indexed_rows,
              (g.document_id IS NOT NULL
                OR d."updatedAt" > (now() - make_interval(days => $1::int))::timestamp) AS guarded
         FROM old o
         JOIN kb_documents d ON d.id = o.document_id
         LEFT JOIN guarded g ON g.document_id = o.document_id
        ORDER BY d."updatedAt"`,
      [retentionDays, REGROUP_ACTIVE_STATES, chatbotId ?? null],
    )) as Array<{
      document_id: string;
      corpus: KbCorpus;
      chunk_version: number;
      rows: number;
      indexed_rows: number;
      guarded: boolean;
    }>;
    const free = rows.filter((r) => !r.guarded);
    return {
      candidates: free.slice(0, BATCH).map((r) => ({
        documentId: r.document_id,
        corpus: r.corpus,
        currentVersion: Number(r.chunk_version),
        rows: Number(r.rows),
        indexedRows: Number(r.indexed_rows),
      })),
      protectedDocuments: rows.length - free.length,
    };
  }

  /** Archived chapters nothing points at, archived before the window. */
  private async chapters(
    dryRun: boolean,
    retentionDays: number,
    chatbotId?: string,
  ): Promise<number> {
    const where = `ch.state = 'archived'
        AND ch."updatedAt" < (now() - make_interval(days => $1::int))::timestamp
        AND ($2::uuid IS NULL OR ch.chatbot_id = $2::uuid)
        AND NOT EXISTS (SELECT 1 FROM kb_document_chunks c WHERE c.chapter_id = ch.id)
        AND NOT EXISTS (SELECT 1 FROM kb_book_regroups r
                         WHERE r.state = ANY($3::text[])
                           AND (ch.id = ANY(r.old_chapter_ids) OR ch.id = ANY(r.chapter_ids)))`;
    const params = [retentionDays, chatbotId ?? null, REGROUP_ACTIVE_STATES];
    if (dryRun) {
      const [{ n }] = (await this.dataSource.query(
        `SELECT count(*)::int AS n FROM kb_chapters ch WHERE ${where}`,
        params,
      )) as Array<{ n: number }>;
      return n;
    }
    return affected(
      await this.dataSource.query(
        `DELETE FROM kb_chapters ch WHERE ${where}`,
        params,
      ),
    );
  }
}

/** Rows a DELETE removed (TypeORM gives `[rows, affected]` on Postgres). */
function affected(result: unknown): number {
  if (Array.isArray(result) && typeof result[1] === 'number') return result[1];
  return 0;
}
