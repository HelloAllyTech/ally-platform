import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  MANUAL_SYNC_MAX_ATTEMPTS,
  MANUAL_SYNC_STUCK_MINUTES,
} from '../constants/manual-sync.constants';
import {
  ManualSyncEvent,
  ManualSyncReceivedVia,
} from '../entity/manual-sync-event.entity';

export interface ManualSyncStats {
  counts: Record<
    'queued' | 'processing' | 'done' | 'failed' | 'skipped',
    number
  >;
  /** Age in seconds of the oldest event not yet done or skipped, or null. */
  oldestUnprocessedSeconds: number | null;
}

/** Backoff before retry n (n = attempts so far): 2, 4, 8, 16 minutes. */
export function retryDelayMinutes(attempts: number): number {
  return 2 ** Math.max(1, attempts);
}

/** The durable queue of master commits the manual must account for. Holds shas, never text. */
@Injectable()
export class ManualSyncQueueService {
  constructor(
    @InjectRepository(ManualSyncEvent)
    private readonly events: Repository<ManualSyncEvent>,
  ) {}

  /** Idempotent on (repo, sha). Returns whether a new row was created. */
  async enqueue(
    repo: string,
    sha: string,
    via: ManualSyncReceivedVia,
  ): Promise<boolean> {
    const rows: unknown = await this.events.query(
      `INSERT INTO manual_sync_events (repo, sha, received_via)
       VALUES ($1, $2, $3)
       ON CONFLICT (repo, sha) DO NOTHING
       RETURNING id`,
      [repo, sha, via],
    );
    const list = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows;
    return Array.isArray(list) && list.length > 0;
  }

  /** Atomically take the oldest due event (SKIP LOCKED, so replicas never share one). */
  async claimNext(): Promise<ManualSyncEvent | null> {
    const rows: unknown = await this.events.query(
      `UPDATE manual_sync_events
          SET status = 'processing', attempts = attempts + 1, claimed_at = now()
        WHERE id = (
          SELECT id FROM manual_sync_events
           WHERE status = 'queued' AND next_attempt_at <= now()
             AND impact_at IS NOT NULL
           ORDER BY created_at
           LIMIT 1
           FOR UPDATE SKIP LOCKED)
        RETURNING id`,
    );
    // pg returns [rows, affected] for UPDATE ... RETURNING through TypeORM.
    const list = (
      Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows
    ) as Array<{
      id: string;
    }>;
    const id = list?.[0]?.id;
    return id ? this.events.findOne({ where: { id } }) : null;
  }

  async complete(id: string, skipped = false): Promise<void> {
    await this.events.update(id, {
      status: skipped ? 'skipped' : 'done',
      processedAt: new Date(),
      claimedAt: null,
      lastError: null,
    });
  }

  /** Retry with backoff, or mark failed once the attempts are spent. Never drops the event. */
  async fail(id: string, error: string): Promise<'queued' | 'failed'> {
    const event = await this.events.findOne({ where: { id } });
    if (!event) return 'failed';
    const exhausted = event.attempts >= MANUAL_SYNC_MAX_ATTEMPTS;
    await this.events.update(id, {
      status: exhausted ? 'failed' : 'queued',
      lastError: error.slice(0, 2_000),
      claimedAt: null,
      nextAttemptAt: new Date(
        Date.now() + retryDelayMinutes(event.attempts) * 60_000,
      ),
    });
    return exhausted ? 'failed' : 'queued';
  }

  /** Give a claimed event back without counting the try (the budget ran out, not the event's fault). */
  async requeue(id: string): Promise<void> {
    await this.events.query(
      `UPDATE manual_sync_events
          SET status = 'queued', claimed_at = NULL, attempts = GREATEST(attempts - 1, 0)
        WHERE id = $1 AND status = 'processing'`,
      [id],
    );
  }

  /** Put back events whose worker died mid-run. Returns how many. */
  async releaseStuck(): Promise<number> {
    const rows: unknown = await this.events.query(
      `UPDATE manual_sync_events
          SET status = 'queued', claimed_at = NULL
        WHERE status = 'processing'
          AND claimed_at < now() - ($1 || ' minutes')::interval
        RETURNING id`,
      [String(MANUAL_SYNC_STUCK_MINUTES)],
    );
    const list = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows;
    return Array.isArray(list) ? list.length : 0;
  }

  /** An admin puts a failed event back in the queue. */
  async retryFailed(id: string): Promise<boolean> {
    const result = await this.events.update(
      { id, status: 'failed' },
      { status: 'queued', attempts: 0, nextAttemptAt: new Date() },
    );
    return (result.affected ?? 0) > 0;
  }

  async stats(): Promise<ManualSyncStats> {
    const counts = { queued: 0, processing: 0, done: 0, failed: 0, skipped: 0 };
    const grouped: Array<{ status: keyof typeof counts; n: string }> =
      await this.events.query(
        `SELECT status, count(*)::text AS n FROM manual_sync_events GROUP BY status`,
      );
    for (const row of grouped) {
      if (row.status in counts) counts[row.status] = Number(row.n);
    }
    const oldest: Array<{ age: string | null }> = await this.events.query(
      `SELECT extract(epoch FROM (now() - min(created_at)))::text AS age
         FROM manual_sync_events WHERE status NOT IN ('done','skipped')`,
    );
    const age = oldest?.[0]?.age;
    return {
      counts,
      oldestUnprocessedSeconds: age == null ? null : Math.round(Number(age)),
    };
  }
}
