import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { MANUAL_SYNC_RECONCILE_TASK } from '../constants/manual-sync.constants';
import { ManualSyncState } from '../entity/manual-sync-state.entity';
import { ManualSyncGithubService } from './manual-sync-github.service';
import { ManualSyncQueueService } from './manual-sync-queue.service';

export interface ReconcileResult {
  status: 'baseline' | 'up_to_date' | 'enqueued' | 'skipped';
  enqueued: number;
  truncated?: boolean;
}

/**
 * The guarantee behind "a lost notification delays an update, never loses one": once a day, compare the
 * watermark (`last_sha`) with master's head and queue every commit in between. The watermark moves only
 * after the commits are queued, and only here, so an out-of-order notification can never hide a gap.
 */
@Injectable()
export class ManualSyncReconcileService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    ManualSyncReconcileService.name,
  );

  constructor(
    private readonly github: ManualSyncGithubService,
    private readonly queue: ManualSyncQueueService,
    @InjectRepository(ManualSyncState)
    private readonly state: Repository<ManualSyncState>,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('daily', MANUAL_SYNC_RECONCILE_TASK, () =>
      this.runSafely(),
    );
  }

  /** Scheduler entry: never throws (a failed pass is retried by tomorrow's tick or an admin). */
  async runSafely(): Promise<void> {
    try {
      await this.reconcile();
    } catch (error) {
      this.logger.error(
        `[PRODUCT_MANUAL_SYNC] reconcile failed: ${(error as Error)?.message}`,
      );
    }
  }

  async reconcile(): Promise<ReconcileResult> {
    if (!this.github.configured) {
      return { status: 'skipped', enqueued: 0 };
    }
    const repo = this.github.repoName;
    const head = await this.github.masterHead();
    const current = await this.state.findOne({ where: { repo } });

    let from = current?.lastSha;
    if (!from) {
      // First run. The manual cannot be assumed current as of now: start `backfillDays` back so the
      // catch-up covers what merged since it was last true. 0 days (or no commit that old) starts at head.
      const days = this.github.backfillDays;
      const base =
        days > 0
          ? await this.github.commitAtOrBefore(
              new Date(Date.now() - days * 86_400_000),
            )
          : null;
      if (!base || base === head) {
        await this.state.save({ repo, lastSha: head, checkedAt: new Date() });
        return { status: 'baseline', enqueued: 0 };
      }
      await this.state.save({ repo, lastSha: base, checkedAt: new Date() });
      from = base;
    }
    if (from === head) {
      await this.state.update({ repo }, { checkedAt: new Date() });
      return { status: 'up_to_date', enqueued: 0 };
    }

    const { shas, truncated } = await this.github.compare(from, head);
    let enqueued = 0;
    for (const sha of shas) {
      if (await this.queue.enqueue(repo, sha, 'reconcile')) enqueued += 1;
    }
    const newest = shas.length ? shas[shas.length - 1] : head;
    await this.state.update(
      { repo },
      { lastSha: truncated ? newest : head, checkedAt: new Date() },
    );
    return { status: 'enqueued', enqueued, truncated };
  }
}
