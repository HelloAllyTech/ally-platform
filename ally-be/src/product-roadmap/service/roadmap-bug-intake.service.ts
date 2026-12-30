import { Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BugHunterBoardService } from 'src/bug-hunter-approvals/service/bug-hunter-board.service';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  BugReportStatus,
  bugReportStatus,
} from '../util/bug-report-status.util';
import { repoForSurface } from 'src/bug-hunter/util/bug-report-brief.util';

/** A report younger than this is left to its own request: the sweep never races the first try. */
const RETRY_AFTER_MINUTES = 5;
/** Give up (loudly) on a report that still cannot be queued after this long. */
const RETRY_FOR_DAYS = 14;
const RETRY_BATCH = 50;

export interface MyBugReport {
  id: string;
  /** The first line of what the reporter wrote. */
  title: string;
  reportedAt: string;
  status: BugReportStatus;
}

/**
 * The bug report's way into Bug Hunter, made safe (roadmap flow fixes, US-12).
 *
 * A bug is filed as an idea row first (so it is never lost with the queue down) and then queued in
 * Bug Hunter. The queue insert used to be best-effort and silent: if it failed, the report sat on
 * the roadmap row and nothing ever tried again. Now `bugHunterQueuedAt` records that the queue has
 * it, and an hourly sweep re-queues anything still missing. The insert is idempotent on its signal
 * key, so a retry can never queue a report twice. Every failure is logged at error level, with the
 * count, so a stuck queue is seen rather than discovered.
 *
 * Also what a reporter may read about their own reports: `myReports`.
 */
@Injectable()
export class RoadmapBugIntakeService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    RoadmapBugIntakeService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly bugHunter?: BugHunterBoardService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('hourly', 'roadmap-bug-intake-retry', () =>
      this.retryUnqueued().then(() => undefined),
    );
  }

  /** Record that Bug Hunter's queue has this report. Never throws: the sweep covers a miss. */
  async markQueued(opportunityId: string): Promise<void> {
    try {
      await this.dataSource.query(
        `UPDATE "roadmap_opportunities" SET "bugHunterQueuedAt" = now() WHERE id = $1`,
        [opportunityId],
      );
    } catch (error) {
      this.logger.warn(
        `[ROADMAP] Bug ${opportunityId} is in Bug Hunter's queue but could not be marked: ${
          (error as Error)?.message
        }`,
      );
    }
  }

  /**
   * Re-queue every recent bug report Bug Hunter does not have yet. Returns the counts. Needs Bug
   * Hunter v2 to be wired; without it there is nothing to retry into.
   */
  async retryUnqueued(): Promise<{ retried: number; stillFailing: number }> {
    if (!this.bugHunter) return { retried: 0, stillFailing: 0 };
    const rows: {
      id: string;
      description: string;
      createdBy: number | null;
      reporterContext: { surface?: unknown } | null;
    }[] = await this.dataSource.query(
      `SELECT id, description, "createdBy", "reporterContext"
         FROM "roadmap_opportunities"
        WHERE type = 'bug' AND "bugHunterQueuedAt" IS NULL AND "deletedAt" IS NULL
          AND "createdAt" < now() - make_interval(mins => $1)
          AND "createdAt" > now() - make_interval(days => $2)
        ORDER BY "createdAt"
        LIMIT $3`,
      [RETRY_AFTER_MINUTES, RETRY_FOR_DAYS, RETRY_BATCH],
    );
    let retried = 0;
    let stillFailing = 0;
    for (const row of rows) {
      const queued = await this.bugHunter.enqueueReported({
        opportunityId: row.id,
        description: row.description,
        repo: repoForSurface(row.reporterContext?.surface),
        reporterUserId: row.createdBy,
      });
      if (queued) {
        await this.markQueued(row.id);
        retried += 1;
      } else {
        stillFailing += 1;
      }
    }
    if (stillFailing > 0) {
      this.logger.error(
        `[ROADMAP] ${stillFailing} bug report(s) are still not in Bug Hunter's queue after a retry (${retried} recovered)`,
      );
    } else if (retried > 0) {
      this.logger.info(
        `[ROADMAP] Re-queued ${retried} bug report(s) into Bug Hunter`,
      );
    }
    return { retried, stillFailing };
  }

  /** A reporter's own reports, newest first, each with one plain status. Own reports only. */
  async myReports(userId: number): Promise<MyBugReport[]> {
    const bugs = await this.dataSource.query(
      `SELECT o.id, o.description, o."createdAt", o."bugHunterQueuedAt"
         FROM "roadmap_opportunities" o
        WHERE o.type = 'bug' AND o."createdBy" = $1 AND o."deletedAt" IS NULL
        ORDER BY o."createdAt" DESC
        LIMIT 50`,
      [userId],
    );
    if (!bugs.length) return [];
    const queue = await this.queueStatuses(
      bugs.map((b: { id: string }) => b.id),
    );
    return bugs.map(
      (b: {
        id: string;
        description: string;
        createdAt: Date;
        bugHunterQueuedAt: Date | null;
      }) => {
        const bug = queue.get(b.id);
        return {
          id: b.id,
          title: (b.description ?? '').trim().split('\n')[0].slice(0, 200),
          reportedAt: new Date(b.createdAt).toISOString(),
          status: bugReportStatus({
            queued: !!b.bugHunterQueuedAt,
            status: bug?.status ?? null,
            dismissedReason: bug?.dismissedReason ?? null,
          }),
        };
      },
    );
  }

  /** Bug Hunter's status for each report, keyed by the idea row's id; empty before v2 exists. */
  private async queueStatuses(
    ids: string[],
  ): Promise<Map<string, { status: string; dismissedReason: string | null }>> {
    try {
      const [schema] = await this.dataSource.query(
        `SELECT to_regclass('bughunter.bugs') IS NOT NULL AS present`,
      );
      if (!schema?.present) return new Map();
      const rows: {
        signal_key: string;
        status: string;
        dismissed_reason: string | null;
      }[] = await this.dataSource.query(
        `SELECT signal_key, status, dismissed_reason FROM bughunter.bugs
          WHERE signal_key = ANY($1)`,
        [ids.map((id) => `reported:${id}`)],
      );
      return new Map(
        rows.map((r) => [
          r.signal_key.replace(/^reported:/, ''),
          { status: r.status, dismissedReason: r.dismissed_reason },
        ]),
      );
    } catch (error) {
      this.logger.warn(
        `[ROADMAP] Could not read Bug Hunter's status for bug reports: ${
          (error as Error)?.message
        }`,
      );
      return new Map();
    }
  }
}
