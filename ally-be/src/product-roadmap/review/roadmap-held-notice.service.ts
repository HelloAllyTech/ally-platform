import { Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { RoadmapNotificationKind } from 'src/product-planning/enum/product-planning.enum';
import { RoadmapInboxService } from 'src/product-planning/service/roadmap-inbox.service';
import { scheduledTaskRegistry } from '../../scheduler/registry/scheduled-task.registry';
import { REVIEW_NOTICE_DELAY_MS } from './roadmap-review.util';

/** One review decision's notice, as held: what to tell, and what must still be true. */
export interface HeldDecisionNotice {
  itemId: string;
  code: string;
  sessionId: string | null;
  kind: RoadmapNotificationKind;
  actorUserId: number;
  /** The review state the decision set; the notice goes only if the idea is still in it. */
  expectState: string | null;
  /** A decline's reason (author-only, shared with watchers on the DECLINED notice). */
  reason?: string | null;
  /** A decline stopped someone's work: the builder, and whether a run was stopped. */
  stopped?: { builder: number | null; run: boolean } | null;
  /** A reopen (S2-13): the idea went back to the review state it was declined from. */
  reopened?: boolean;
}

/** How many held notices one sweep sends at most. */
const SWEEP_BATCH = 100;

/**
 * Review notices held until the undo window has passed (S2-13, the seam for US-42). Each held
 * notice is a row in `roadmap_held_notices`; a one-minute sweep sends those that are due, and
 * only if the decision still stands, so a restart or deploy inside the window loses nothing and
 * an undone decision never tells anyone. An undo, or a newer decision on the same idea, cancels
 * the row. The wait is at least the server's undo window (REVIEW_NOTICE_DELAY_MS).
 *
 * Every method is best effort and never throws: a notice must never fail the decision it reports.
 */
@Injectable()
export class RoadmapHeldNoticeService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    RoadmapHeldNoticeService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly inbox: RoadmapInboxService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('1min', 'roadmap-held-notices', async () => {
      await this.sweep();
    });
  }

  /** Hold a notice until the undo window has passed. A newer one for the same idea replaces it. */
  async hold(
    notice: HeldDecisionNotice,
    delayMs = REVIEW_NOTICE_DELAY_MS,
  ): Promise<boolean> {
    try {
      await this.cancel([notice.itemId]);
      await this.dataSource.query(
        `INSERT INTO "roadmap_held_notices" ("itemId", "notice", "dueAt")
         VALUES ($1, $2::jsonb, now() + ($3::int * interval '1 millisecond'))`,
        [notice.itemId, JSON.stringify(notice), Math.max(0, delayMs)],
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `Could not hold the ${notice.kind} notice for ${notice.code}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }

  /** Drop the held notices for these ideas: an undo, or a decision that replaces them. */
  async cancel(itemIds: string[]): Promise<void> {
    if (!itemIds.length) return;
    try {
      await this.dataSource.query(
        `UPDATE "roadmap_held_notices" SET "cancelledAt" = now()
          WHERE "itemId" = ANY($1::uuid[]) AND "sentAt" IS NULL AND "cancelledAt" IS NULL`,
        [itemIds],
      );
    } catch (error) {
      this.logger.warn(
        `Could not cancel held notices: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Send what is due. Each row is claimed (stamped sent) before it is delivered, under
   * SKIP LOCKED, so two instances never send the same notice. Returns how many were claimed.
   */
  async sweep(): Promise<number> {
    let rows: { id: string; notice: unknown }[] = [];
    try {
      const result: unknown = await this.dataSource.query(
        `UPDATE "roadmap_held_notices" SET "sentAt" = now()
          WHERE id IN (
            SELECT id FROM "roadmap_held_notices"
             WHERE "sentAt" IS NULL AND "cancelledAt" IS NULL AND "dueAt" <= now()
             ORDER BY "dueAt" ASC
             LIMIT ${SWEEP_BATCH}
             FOR UPDATE SKIP LOCKED)
          RETURNING id, notice`,
      );
      rows = (
        Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result
      ) as { id: string; notice: unknown }[];
    } catch (error) {
      this.logger.warn(
        `Held notice sweep failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return 0;
    }
    for (const row of rows ?? []) {
      const notice = (
        typeof row.notice === 'string' ? JSON.parse(row.notice) : row.notice
      ) as HeldDecisionNotice;
      await this.deliver(notice);
    }
    return rows?.length ?? 0;
  }

  /**
   * Tell people, if the decision still stands: the author, voters and watchers (the kind's
   * audience); for a decline that stopped work, the builder gets their own notice with the
   * reason. A reopen goes to the same people as the decline it undoes.
   */
  async deliver(notice: HeldDecisionNotice): Promise<void> {
    try {
      const [row] = await this.dataSource.query(
        `SELECT "reviewState" FROM "roadmap_opportunities"
          WHERE id = $1 AND "deletedAt" IS NULL`,
        [notice.itemId],
      );
      // Undone (here or on another instance) or changed since: say nothing.
      if (!row || (row.reviewState ?? null) !== notice.expectState) return;
      const builder = notice.stopped?.builder ?? null;
      const workStopped =
        !!notice.stopped && (builder !== null || notice.stopped.run);
      const declined = notice.kind === RoadmapNotificationKind.DECLINED;
      await this.inbox.deliver({
        kind: notice.kind,
        itemId: notice.itemId,
        sessionId: notice.sessionId,
        actorUserId: notice.actorUserId,
        // `reason` is an author-only key, which the inbox strips for everyone else, except on a
        // decline: its watchers receive the reason too (owner decision 2026-11-28).
        payload: {
          code: notice.code,
          ...(notice.reason ? { reason: notice.reason } : {}),
          ...(workStopped ? { workStopped: true } : {}),
          ...(notice.reopened
            ? { reopened: true, to: notice.expectState }
            : {}),
        },
        ...(declined ? { sharedKeys: ['reason'] } : {}),
        // The builder gets their own notice, below.
        ...(builder !== null ? { excludeRecipientIds: [builder] } : {}),
      });
      if (builder !== null) {
        // US-18: the builder whose work stopped hears it, with the Owner's reason.
        await this.inbox.deliver({
          kind: notice.kind,
          itemId: notice.itemId,
          sessionId: notice.sessionId,
          actorUserId: notice.actorUserId,
          payload: {
            code: notice.code,
            workStopped: true,
            // Marks the builder's own copy, which waits in their Needs you (US-40).
            toBuilder: true,
            ...(notice.stopped?.run ? { runStopped: true } : {}),
            ...(notice.reason ? { stopReason: notice.reason } : {}),
          },
          directRecipientIds: [builder],
          onlyDirect: true,
        });
      }
    } catch (error) {
      this.logger.error(
        `Could not send the ${notice.kind} notice for ${notice.code}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
