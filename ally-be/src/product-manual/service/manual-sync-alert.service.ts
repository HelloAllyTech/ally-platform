import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { SlackService } from 'src/notification/service/slack.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  MANUAL_SYNC_ALERT_AFTER_HOURS,
  MANUAL_SYNC_ALERT_REPEAT_HOURS,
  MANUAL_SYNC_ALERT_TASK,
} from '../constants/manual-sync.constants';
import { ManualSettings } from '../entity/manual-settings.entity';
import { ManualBudgetService } from './manual-budget.service';
import {
  ManualSyncQueueService,
  ManualSyncStats,
} from './manual-sync-queue.service';

/** The sentence staff get, or null when nothing is wrong. Counts only: never page text. */
export function alertMessage(
  stats: ManualSyncStats,
  budgetExhausted: boolean,
): string | null {
  const problems: string[] = [];
  const hours = stats.oldestUnprocessedSeconds
    ? stats.oldestUnprocessedSeconds / 3600
    : 0;
  if (hours > MANUAL_SYNC_ALERT_AFTER_HOURS) {
    problems.push(
      `the oldest code change waiting to reach the manual is ${Math.floor(hours)} hours old`,
    );
  }
  if (stats.counts.failed > 0) {
    problems.push(
      `${stats.counts.failed} change(s) failed to sync after retries`,
    );
  }
  if (budgetExhausted && stats.counts.queued > 0) {
    problems.push(
      `the month's manual budget is used up with ${stats.counts.queued} change(s) still waiting`,
    );
  }
  return problems.length
    ? `Product Manual sync is behind: ${problems.join('; ')}. Open admin → Roadmap → Product Manual → settings.`
    : null;
}

/**
 * Hourly: tell staff in Slack when the manual is falling behind the code (a change waiting over 24 hours,
 * failed changes, or the budget gone with work queued). Silent while the sync is off, and no repeat inside
 * 12 hours. The message carries counts, never manual text.
 */
@Injectable()
export class ManualSyncAlertService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    ManualSyncAlertService.name,
  );

  constructor(
    private readonly queue: ManualSyncQueueService,
    private readonly budget: ManualBudgetService,
    private readonly slack: SlackService,
    @InjectRepository(ManualSettings)
    private readonly settings: Repository<ManualSettings>,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('hourly', MANUAL_SYNC_ALERT_TASK, () =>
      this.runSafely(),
    );
  }

  async runSafely(): Promise<void> {
    try {
      await this.check();
    } catch (error) {
      this.logger.error(
        `[PRODUCT_MANUAL_SYNC] alert check failed: ${(error as Error)?.message}`,
      );
    }
  }

  /** Returns the message sent, or null. */
  async check(now: Date = new Date()): Promise<string | null> {
    const row = await this.settings.findOne({ where: { id: 1 } });
    if (!row?.enabled || (row.syncMode ?? 'off') === 'off') return null;
    if (
      row.lastSyncAlertAt &&
      now.getTime() - new Date(row.lastSyncAlertAt).getTime() <
        MANUAL_SYNC_ALERT_REPEAT_HOURS * 3_600_000
    ) {
      return null;
    }
    const [stats, snapshot] = await Promise.all([
      this.queue.stats(),
      this.budget.syncSnapshot(now),
    ]);
    const message = alertMessage(stats, snapshot.exhausted);
    if (!message) return null;
    await this.slack.sendMessage(message);
    await this.settings.update({ id: 1 }, { lastSyncAlertAt: now });
    return message;
  }
}
