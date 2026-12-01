import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  HANDBOOK_JOB_CONCURRENCY,
  HANDBOOK_JOB_LEASE_MS,
  HANDBOOK_JOB_MAX_ATTEMPTS,
  HANDBOOK_JOB_RETRY_DELAY_MS,
  HANDBOOK_QUEUE_POLL_MS,
  HANDBOOK_UPLOAD_STALE_MS,
} from '../constants/handbook.constants';
import { HandbookErrorCode, HandbookJobType } from '../enum/handbook.enum';
import { isTerminal, toErrorCode } from '../util/handbook-error.util';
import {
  HANDBOOK_FAILED_FILE_KEEP_MS,
  HandbookIngestService,
} from './handbook-ingest.service';
import { HandbookRunService } from './handbook-run.service';

interface ClaimedJob {
  id: string;
  type: string;
  sourceId: string | null;
  runId: string | null;
  attempts: number;
}

/**
 * The durable worker. Jobs live in `handbook_jobs` and are claimed with a lease
 * (`FOR UPDATE SKIP LOCKED`), so a deploy mid-run, a crash, or a second instance never strands
 * work: an expired lease is simply claimed again. (The assistant-book migration used an in-process
 * drain and a deploy left the rest `queued` forever; this is the fix for that class of bug.)
 *
 * Off in tests, and switchable per process with HANDBOOK_WORKER_ENABLED=false.
 */
@Injectable()
export class HandbookQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HandbookQueueService.name);
  private timer?: NodeJS.Timeout;
  private running = 0;
  private ticking = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly ingest: HandbookIngestService,
    private readonly runs: HandbookRunService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    if (process.env.HANDBOOK_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(() => void this.tick(), HANDBOOK_QUEUE_POLL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async enqueueDistil(handbookId: string, sourceId: string): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO "handbook_jobs" ("handbook_id", "type", "source_id") VALUES ($1, 'distil', $2)`,
      [handbookId, sourceId],
    );
  }

  /** One pass: housekeeping, then claim and start as many jobs as there is room for. */
  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.housekeeping();
      const room = HANDBOOK_JOB_CONCURRENCY - this.running;
      if (room <= 0) return;
      for (const job of await this.claim(room)) {
        this.running += 1;
        void this.runJob(job).finally(() => {
          this.running -= 1;
        });
      }
    } catch (error) {
      this.logger.warn(`handbook queue tick failed (${toErrorCode(error)})`);
    } finally {
      this.ticking = false;
    }
  }

  private async claim(limit: number): Promise<ClaimedJob[]> {
    const rows: ClaimedJob[] = await this.dataSource.query(
      `UPDATE "handbook_jobs" j
            SET "status" = 'running',
                "attempts" = j."attempts" + 1,
                "lease_until" = now() + make_interval(secs => $1::double precision),
                "updated_at" = now()
          WHERE j."id" IN (
            SELECT "id" FROM "handbook_jobs"
             WHERE ("status" = 'queued' AND "run_after" <= now())
                OR ("status" = 'running' AND "lease_until" < now()
                    AND "attempts" < $3)
             ORDER BY "created_at"
             FOR UPDATE SKIP LOCKED
             LIMIT $2)
        RETURNING j."id", j."type", j."source_id" AS "sourceId", j."run_id" AS "runId", j."attempts"`,
      [HANDBOOK_JOB_LEASE_MS / 1000, limit, HANDBOOK_JOB_MAX_ATTEMPTS],
    );
    // pg returns [rows, count] for UPDATE ... RETURNING through TypeORM in some versions.
    const list = Array.isArray(rows[0])
      ? (rows[0] as unknown as ClaimedJob[])
      : rows;
    return list;
  }

  private async runJob(job: ClaimedJob): Promise<void> {
    const lease = setInterval(
      () =>
        void this.dataSource
          .query(
            `UPDATE "handbook_jobs"
                SET "lease_until" = now() + make_interval(secs => $2::double precision)
              WHERE "id" = $1 AND "status" = 'running'`,
            [job.id, HANDBOOK_JOB_LEASE_MS / 1000],
          )
          .catch(() => undefined),
      Math.floor(HANDBOOK_JOB_LEASE_MS / 3),
    );
    lease.unref();
    try {
      if (job.type === HandbookJobType.GENERATE && job.runId) {
        // Runs to its next resting state; every finished step is already stored, so a crash or a
        // deploy just means the next claim of this job picks up where it stopped.
        await this.runs.execute(job.runId);
      } else if (job.sourceId) {
        await this.ingest.process(job.sourceId);
      }
      await this.finish(job.id, 'done', null);
    } catch (error) {
      const code = toErrorCode(error);
      const final =
        isTerminal(code) || job.attempts >= HANDBOOK_JOB_MAX_ATTEMPTS;
      // Ids and a fixed code only: the error's own message could echo document text.
      this.logger.warn(
        `handbook job ${job.id} failed: ${code} (attempt ${job.attempts}, final=${final})`,
      );
      if (job.sourceId) {
        await this.ingest
          .recordFailure(job.sourceId, code, final)
          .catch(() => undefined);
      }
      if (final && job.runId) {
        await this.runs.failFromQueue(job.runId, code).catch(() => undefined);
      }
      if (final) {
        await this.finish(job.id, 'failed', code);
      } else {
        await this.dataSource.query(
          `UPDATE "handbook_jobs"
              SET "status" = 'queued', "lease_until" = NULL, "last_error_code" = $2,
                  "run_after" = now() + make_interval(secs => $3::double precision),
                  "updated_at" = now()
            WHERE "id" = $1`,
          [job.id, code, HANDBOOK_JOB_RETRY_DELAY_MS / 1000],
        );
      }
    } finally {
      clearInterval(lease);
    }
  }

  private async finish(
    id: string,
    status: 'done' | 'failed',
    code: HandbookErrorCode | null,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE "handbook_jobs"
          SET "status" = $2, "lease_until" = NULL, "last_error_code" = $3, "updated_at" = now()
        WHERE "id" = $1`,
      [id, status, code],
    );
  }

  /** Cheap, idempotent clean-up that backs the "files are deleted" promise. */
  async housekeeping(): Promise<void> {
    // 1. Jobs that died with their lease expired on the last allowed attempt.
    const dead: { sourceId: string | null; runId: string | null }[] =
      await this.dataSource.query(
        `UPDATE "handbook_jobs"
          SET "status" = 'failed', "last_error_code" = 'processing_failed', "updated_at" = now()
        WHERE "status" = 'running' AND "lease_until" < now() AND "attempts" >= $1
      RETURNING "source_id" AS "sourceId", "run_id" AS "runId"`,
        [HANDBOOK_JOB_MAX_ATTEMPTS],
      );
    const deadRows = (Array.isArray(dead[0]) ? dead[0] : dead) as {
      sourceId: string | null;
      runId: string | null;
    }[];
    for (const d of deadRows) {
      if (d.runId) {
        await this.runs
          .failFromQueue(d.runId, HandbookErrorCode.PROCESSING_FAILED)
          .catch(() => undefined);
      }
      if (d.sourceId) {
        await this.ingest
          .recordFailure(d.sourceId, HandbookErrorCode.PROCESSING_FAILED, true)
          .catch(() => undefined);
      }
    }

    // 2. Uploads the browser never confirmed.
    await this.dataSource.query(
      `UPDATE "handbook_sources"
          SET "status" = 'failed', "error_code" = 'upload_incomplete', "updated_at" = now()
        WHERE "status" = 'uploading'
          AND "created_at" < now() - make_interval(secs => $1::double precision)`,
      [HANDBOOK_UPLOAD_STALE_MS / 1000],
    );

    // 3. Any file still on disk that nothing needs any more.
    const leftovers: { id: string; tempKey: string }[] =
      await this.dataSource.query(
        `SELECT "id", "temp_key" AS "tempKey" FROM "handbook_sources"
        WHERE "temp_key" IS NOT NULL
          AND (
            "status" IN ('ready', 'duplicate', 'removed', 'failed')
              AND ("status" <> 'failed'
                   OR "error_code" = 'upload_incomplete'
                   OR "updated_at" < now() - make_interval(secs => $1::double precision))
          )
        LIMIT 50`,
        [HANDBOOK_FAILED_FILE_KEEP_MS / 1000],
      );
    for (const row of leftovers) {
      await this.ingest.deleteTempFile({ id: row.id, tempKey: row.tempKey });
    }
  }
}
