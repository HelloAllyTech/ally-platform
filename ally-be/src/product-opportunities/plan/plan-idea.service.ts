import { BadRequestException, Injectable } from '@nestjs/common';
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
import {
  PlanEventKind,
  PlanStage,
} from 'src/product-planning/enum/product-planning.enum';
import { PlanSessionStore } from './plan-session.store';
import { PlanView, PlanViewService } from './plan-view.service';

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
 * a private plan session (discovery). The draft's interview, submit, archive and restore live in
 * RoadmapDraftService now, and nothing archives or deletes a draft on a clock: the daily expiry
 * sweep was retired on 2026-12-03.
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
