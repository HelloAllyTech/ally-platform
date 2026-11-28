import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { PlanNotification } from '../entity/plan-notification.entity';
import { PlanNotificationKind } from '../enum/product-planning.enum';
import { RoadmapInboxService } from './roadmap-inbox.service';

/**
 * Plan notices for plan authors and leads, delivered into the Roadmap's one notice store,
 * `roadmap_notifications` (US-40), which the Roadmap UI, the Needs-you view and the badge read.
 *
 * It used to write `plan_notifications` too ("shown only inside My ideas"). My ideas went with
 * the first flow and nothing has read that table since, so the copy stopped (US-40): the table
 * and `listFor` / `markRead` stay for history only.
 *
 * Never throws to its caller: a notice failing to save must not undo the take on, the filing or
 * the review it reports.
 */
@Injectable()
export class PlanNotificationService {
  constructor(
    /** Legacy `plan_notifications`: read by `listFor` only; no longer written. */
    @InjectRepository(PlanNotification)
    private readonly repository: Repository<PlanNotification>,
    /** The Roadmap's one notice store (plans/roadmap-builder-merge §5.6, US-40). Never throws. */
    @Optional() private readonly inbox?: RoadmapInboxService,
  ) {}

  async notify(
    recipientUserId: number | null | undefined,
    sessionId: string,
    kind: PlanNotificationKind,
    message: string,
    /**
     * `inbox: false` sends nothing, for a notice whose Roadmap counterpart is sent by the action
     * itself (Mark released sends SHIPPED to everyone who follows the idea, so the launched notice
     * would repeat it there).
     */
    opts: { inbox?: boolean } = {},
  ): Promise<void> {
    if (!recipientUserId || opts.inbox === false) return;
    await this.inbox?.fromPlanNotification(
      recipientUserId,
      sessionId,
      kind,
      message,
    );
  }

  listFor(recipientUserId: number, limit = 50): Promise<PlanNotification[]> {
    return this.repository.find({
      where: { recipientUserId },
      order: { createdAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }

  async markRead(recipientUserId: number, id?: string): Promise<void> {
    await this.repository.update(
      id
        ? { id, recipientUserId, readAt: IsNull() }
        : { recipientUserId, readAt: IsNull() },
      { readAt: new Date() },
    );
  }
}
