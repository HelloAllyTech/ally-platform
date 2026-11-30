import { displayIdeaCode } from '../util/item-release.util';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PlanSettingsService } from 'src/product-planning/service/plan-settings.service';
import { ideaBuildGateRegistry } from 'src/product-planning/service/idea-build-gate.registry';
import { RoadmapItemReadService } from './roadmap-item-read.service';
import type { ItemDetail } from './roadmap-item.types';

/** Why a person may not start the Builder agent on an idea, or null when they may (US-33). Pure. */
export function startBuildRefusal(
  item: Pick<ItemDetail, 'shownStage' | 'statusParts' | 'can' | 'code'>,
): string | null {
  const stage = item.shownStage;
  if (stage === 'declined' || stage === 'closed') {
    return `${displayIdeaCode(item.code)} is Not pursuing, so nothing is built for it.`;
  }
  if (stage === 'shipped')
    return `${displayIdeaCode(item.code)} is already Released.`;
  if (stage !== 'planning' && stage !== 'building') {
    return `${displayIdeaCode(item.code)} is not Planned yet. Its plan has to be ready before anyone builds it.`;
  }
  // The assigned builder or an Owner, with a builder assigned (setBuildMode is exactly that).
  if (!item.can?.setBuildMode) {
    return 'Only the builder assigned to this idea, or an Owner, starts its build.';
  }
  const parts = item.statusParts;
  const planReady =
    stage === 'building' ||
    (parts.stage === 'planning' &&
      (!!parts.planClosed || parts.step === 'ready'));
  if (!planReady) {
    return `The plan for ${displayIdeaCode(item.code)} is not ready yet. Finish it (Plan is ready) before building.`;
  }
  return null;
}

/**
 * The Roadmap's answer to "may Builder work on this session?" (US-33), registered with
 * Builder through `ideaBuildGateRegistry` so Builder's start, retry and automatic re-dispatches
 * respect the Owner-led lifecycle without importing the roadmap:
 *
 * - Start build on an idea's session (plan session or older linked interview) needs what the
 *   idea page offers: the assigned builder or an Owner, plan ready, idea live. Only while the
 *   Roadmap is on; with it off, Builder's own permission is the gate, as before.
 * - Automatic runs stop for an idea that is declined, closed (not pursuing) or archived.
 */
@Injectable()
export class RoadmapIdeaBuildGateService implements OnModuleInit {
  constructor(
    private readonly dataSource: DataSource,
    private readonly reader: RoadmapItemReadService,
    private readonly settings: PlanSettingsService,
  ) {}

  onModuleInit(): void {
    ideaBuildGateRegistry.register({
      assertCanStartBuild: (sessionId, userId) =>
        this.assertCanStartBuild(sessionId, userId),
      allowsAutomation: (sessionId) => this.allowsAutomation(sessionId),
    });
  }

  async assertCanStartBuild(sessionId: string, userId: number): Promise<void> {
    const idea = await this.ideaFor(sessionId);
    if (!idea) return;
    if (!(await this.settings.getRoadmapV2()).enabled) return;
    const item = await this.reader.detail(userId, idea.code);
    const refusal = startBuildRefusal(item);
    if (!refusal) return;
    throw item.can?.setBuildMode
      ? new ConflictException(refusal)
      : new ForbiddenException(refusal);
  }

  async allowsAutomation(sessionId: string): Promise<boolean> {
    const idea = await this.ideaFor(sessionId);
    if (!idea) return true;
    return idea.live;
  }

  /** The idea pointing at this session, and whether it is still live. Null for none. */
  private async ideaFor(
    sessionId: string,
  ): Promise<{ code: string; live: boolean } | null> {
    const rows: {
      code: string;
      reviewState: string | null;
      stage: string;
      deleted: boolean;
      closed: boolean;
    }[] = await this.dataSource.query(
      `SELECT o.code, o."reviewState", o.stage, (o."deletedAt" IS NOT NULL) AS deleted,
              (jsonb_typeof(s.plan->'closed') = 'object'
                AND COALESCE((s.plan->'closed'->>'pendingConfirmation')::boolean, false) = false
              ) AS closed
         FROM "roadmap_opportunities" o
         LEFT JOIN "builder_sessions" s ON s.id = o."builderSessionId"
        WHERE o."builderSessionId" = $1
        ORDER BY o."createdAt" ASC LIMIT 1`,
      [sessionId],
    );
    const row = rows?.[0];
    if (!row) return null;
    const live =
      !row.deleted &&
      row.reviewState !== 'declined' &&
      row.stage !== 'archived' &&
      row.closed !== true;
    return { code: String(row.code), live };
  }
}
