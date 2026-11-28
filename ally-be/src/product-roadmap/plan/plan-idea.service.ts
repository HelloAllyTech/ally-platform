import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BuilderSessionService } from 'src/builder/service/builder-session.service';
import { BuilderMessageRepository } from 'src/builder/repository/builder-message.repository';
import {
  BuilderMessageRole,
  BuilderSessionKind,
  BuilderSessionVisibility,
} from 'src/builder/enum/builder.enum';
import { PlanAccessService } from 'src/product-planning/service/plan-access.service';
import { PlanEventService } from 'src/product-planning/service/plan-event.service';
import { PlanSettingsService } from 'src/product-planning/service/plan-settings.service';
import { PlanNotificationService } from 'src/product-planning/service/plan-notification.service';
import {
  PlanEventKind,
  PlanNotificationKind,
  PlanStage,
} from 'src/product-planning/enum/product-planning.enum';
import { PlanSession, PlanSessionStore } from './plan-session.store';
import {
  ARCHIVE_AFTER_DAYS,
  PlanView,
  PlanViewService,
  PURGE_AFTER_ARCHIVE_DAYS,
  WARN_DAYS_BEFORE,
} from './plan-view.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const IDEA_STAGE = { planStage: 'idea' } as const;

/**
 * The copilot's line once the private draft's interview budget is used up and its closing turn has
 * already graded what there was. It says what is true and what to do next: nothing here tells the
 * author to fill the checks in themselves (that was removed 2026-11-18).
 */
export const IDEA_WRAP_UP_REPLY =
  "I've used this draft's assistant allowance, so I can't ask more questions. " +
  'The checklist shows where it stands. If everything is covered, you can submit it. ' +
  'If not, an Owner can raise the allowance, or you can come back to it later. Nothing is lost.';

/**
 * What is left of the first plan flow's private Idea stage (US-45 clean-up, 2026-11-28): starting
 * a private plan session (discovery) and the daily draft expiry sweep. The draft's interview,
 * submit, archive and restore live in RoadmapDraftService now.
 */
@Injectable()
export class PlanIdeaService {
  constructor(
    private readonly store: PlanSessionStore,
    private readonly view: PlanViewService,
    private readonly builderSessions: BuilderSessionService,
    private readonly messages: BuilderMessageRepository,
    private readonly access: PlanAccessService,
    private readonly settings: PlanSettingsService,
    private readonly events: PlanEventService,
    private readonly notifications: PlanNotificationService,
    private readonly dataSource: DataSource,
  ) {}

  /** Park it (`park: true`, no AI) or work it up: either way a private plan session. */
  async start(
    userId: number,
    input: { text: string; captureMode?: 'typed' | 'voice'; park?: boolean },
  ): Promise<PlanView> {
    await this.settings.assertEnabled();
    await this.access.assertIdeas(userId);
    const text = (input.text ?? '').trim();
    if (!text) throw new BadRequestException('Say what the idea is first.');
    const id = await this.createPrivatePlan(userId, text, {
      parked: !!input.park,
      captureMode: input.captureMode ?? 'typed',
    });
    return this.view.render(await this.store.get(id), userId);
  }

  /**
   * Daily: archive quiet drafts at 30 days, purge archived ones 60 days later
   * (90 in all), warning 7 days before each. Filed plans are never touched.
   */
  async sweepExpiry(
    now = new Date(),
  ): Promise<{ archived: number; purged: number }> {
    const settings = await this.settings.get();
    // Roadmap v2's drafts (P3) are the same private plan sessions and expire
    // the same way (§4.4), so the sweep also runs while roadmap_v2 is on.
    if (!settings.enabled && !(await this.settings.getRoadmapV2()).enabled) {
      return { archived: 0, purged: 0 };
    }
    const drafts = await this.store.repository
      .createQueryBuilder('s')
      .addSelect('s.plan')
      .where('s.kind = :kind', { kind: BuilderSessionKind.PLAN })
      .andWhere('s.visibility = :v', { v: BuilderSessionVisibility.PRIVATE })
      .take(5000)
      .getMany();
    let archived = 0;
    let purged = 0;
    for (const draft of drafts as PlanSession[]) {
      const record = draft.plan ?? {};
      const warned = new Set(record.expiryWarnings ?? []);
      const last = new Date(record.lastActiveAt ?? draft.createdAt).getTime();
      if (!draft.archivedAt) {
        const age = (now.getTime() - last) / DAY_MS;
        if (age >= ARCHIVE_AFTER_DAYS) {
          await this.store.update(draft.id, { archivedAt: now });
          await this.events.record({
            sessionId: draft.id,
            kind: PlanEventKind.ARCHIVED,
            actorUserId: null,
          });
          await this.notifications.notify(
            draft.createdBy,
            draft.id,
            PlanNotificationKind.ARCHIVED,
            `"${draft.title}" was archived after ${ARCHIVE_AFTER_DAYS} quiet days. Restore it from My ideas within ${PURGE_AFTER_ARCHIVE_DAYS} days to keep it.`,
          );
          archived++;
        } else if (
          age >= ARCHIVE_AFTER_DAYS - WARN_DAYS_BEFORE &&
          !warned.has('archive')
        ) {
          await this.notifications.notify(
            draft.createdBy,
            draft.id,
            PlanNotificationKind.ARCHIVE_SOON,
            `"${draft.title}" will be archived in ${WARN_DAYS_BEFORE} days unless you pick it up again.`,
          );
          await this.store.patchPlan(draft.id, {
            expiryWarnings: [...warned, 'archive'],
          });
        }
        continue;
      }
      const sinceArchive =
        (now.getTime() - draft.archivedAt.getTime()) / DAY_MS;
      if (sinceArchive >= PURGE_AFTER_ARCHIVE_DAYS) {
        // Re-checked inside the DELETE: a draft restored a moment ago survives.
        const result = await this.dataSource.query(
          `DELETE FROM "builder_sessions"
            WHERE id = $1 AND kind = 'plan' AND visibility = 'private'
              AND "archivedAt" IS NOT NULL AND "archivedAt" <= $2`,
          [
            draft.id,
            new Date(now.getTime() - PURGE_AFTER_ARCHIVE_DAYS * DAY_MS),
          ],
        );
        if (Array.isArray(result) ? (result[1] ?? 0) > 0 : true) purged++;
      } else if (
        sinceArchive >= PURGE_AFTER_ARCHIVE_DAYS - WARN_DAYS_BEFORE &&
        !warned.has('purge')
      ) {
        await this.notifications.notify(
          draft.createdBy,
          draft.id,
          PlanNotificationKind.PURGE_SOON,
          `Archived idea "${draft.title}" will be deleted in ${WARN_DAYS_BEFORE} days. Restore it from My ideas to keep it.`,
        );
        await this.store.patchPlan(draft.id, {
          expiryWarnings: [...warned, 'purge'],
        });
      }
    }
    return { archived, purged };
  }

  private async createPrivatePlan(
    userId: number,
    text: string,
    record: {
      parked: boolean;
      captureMode: 'typed' | 'voice';
      lastActiveAt?: string;
    },
  ): Promise<string> {
    const session = await this.builderSessions.createSession(userId, {
      title: firstLine(text),
    });
    const now = new Date();
    await this.store.repository.update(
      { id: session.id },
      {
        kind: BuilderSessionKind.PLAN,
        visibility: BuilderSessionVisibility.PRIVATE,
        planStage: PlanStage.IDEA,
        planStageAt: now,
      },
    );
    await this.store.patchPlan(session.id, {
      parked: record.parked,
      captureMode: record.captureMode,
      lastActiveAt: record.lastActiveAt ?? now.toISOString(),
    });
    await this.messages.appendMessage(session.id, {
      role: BuilderMessageRole.USER,
      content: text,
      metadata: IDEA_STAGE,
      createdBy: userId,
    });
    if (record.parked) {
      await this.events.record({
        sessionId: session.id,
        kind: PlanEventKind.PARKED,
        actorUserId: userId,
      });
    }
    return session.id;
  }
}

function firstLine(text: string): string {
  const line = text.trim().split('\n')[0].trim();
  return (line || 'New idea').slice(0, 120);
}
