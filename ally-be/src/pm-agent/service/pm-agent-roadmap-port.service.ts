import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { DataSource, In } from 'typeorm';
import { RoadmapOpportunityRepository } from 'src/product-opportunities/repository/roadmap-opportunity.repository';
import { RoadmapProductGoalRepository } from 'src/product-opportunities/repository/roadmap-taxonomy.repository';
import {
  RoadmapOpportunityEffort,
  RoadmapOpportunitySource,
  RoadmapOpportunityStage,
  RoadmapOpportunityType,
} from 'src/product-opportunities/enum/roadmap-opportunity.enum';
import { RoadmapNotificationKind } from 'src/product-planning/enum/product-planning.enum';
import { landAgentIdeaInReview } from 'src/pm-agent/util/agent-idea-review.util';
import { pmIdeaStageOf, pmRoadmapStageOf } from '../util/pm-roadmap-stage.util';
import type { IdeaStage } from 'src/product-planning/util/plan-stage.util';

export interface PmRoadmapOpportunityView {
  id: string;
  code: string;
  stage: RoadmapOpportunityStage;
  /**
   * The stage the Roadmap shows for it (submitted | accepted | planning | building | shipped |
   * declined | closed): what the card's Tracking stepper reads, instead of the retired
   * opportunity stages (US-20).
   */
  shownStage: string;
  /** The one stage word the Roadmap shows (US-01): what the Tracking stepper and label read. */
  ideaStage: IdeaStage;
  releasedAt: Date | null;
  /**
   * When the change went live (the latest item release's deploy time), or null when no release
   * has deployed. Impact checks anchor here, not on the Released click (US-53).
   */
  liveAt: Date | null;
  /** Soft-deleted on the roadmap. */
  deleted: boolean;
  /** The Owner's review: pending | accepted | declined, or null (read as accepted). */
  reviewState: string | null;
  /** Who reviewed it and when, once an Owner has. */
  reviewedBy: number | null;
  reviewedAt: Date | null;
}

export interface PmRoadmapDuplicate {
  id: string;
  code: string | null;
  reason: string;
}

/**
 * Everything the PM Agent asks of the roadmap, in one place, and the only way it writes there.
 *
 * Filing goes through the roadmap's OWN create path — RoadmapOpportunityService.create with
 * `enforceReadiness: true` and a readiness token from RoadmapReadinessTokenService — so a card
 * meets exactly the bar a person filing through the copilot meets. The token is minted here for
 * the verdict the critic reached when the card was persisted (see PmAgentFilingService), which
 * is the token service's own model: sign the first reading, never re-grade on write.
 *
 * Services are resolved lazily through ModuleRef (strict: false), as the Builder port did:
 * the readiness-token and AI services are not exported by ProductOpportunitiesModule, and resolving
 * on use keeps the PM Agent off the roadmap module's import graph beyond its repositories.
 *
 * A seam for tests, too: PmAgentFilingService is specified against this class.
 */
@Injectable()
export class PmAgentRoadmapPort {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly opportunities: RoadmapOpportunityRepository,
    private readonly goals: RoadmapProductGoalRepository,
    private readonly dataSource: DataSource,
  ) {}

  async productGoalExists(name: string): Promise<boolean> {
    return (await this.goals.findAllOrdered()).some(
      (goal) => goal.name === name,
    );
  }

  /** An idea's uuid from its uuid or code (IDEA-0012, OPP-0012, 12), or null. */
  async findOpportunityId(idOrCode: string): Promise<string | null> {
    const key = (idOrCode ?? '').trim();
    if (!key || key.length > 64) return null;
    const digits = /^(?:idea-?|opp-?)?0*(\d{1,9})$/i.exec(key)?.[1];
    const rows: { id: string }[] = await this.dataSource.query(
      `SELECT id FROM "roadmap_opportunities"
        WHERE "deletedAt" IS NULL
          AND (id::text = $1 OR ($2::text IS NOT NULL AND code ~ ('^[A-Za-z]+-0*' || $2 || '$')))
        LIMIT 1`,
      [key, digits ?? null],
    );
    return rows[0]?.id ?? null;
  }

  /**
   * The opportunity already filed for this card, if any (a crash between filing and recording
   * it). Matched on the source tag and the card id in `reporterContext`, deleted rows included,
   * so a retry never files the same card twice.
   */
  async findFiledForCard(cardId: string): Promise<string | null> {
    const row = await this.opportunities
      .createQueryBuilder('o')
      .withDeleted()
      .select(['o.id'])
      .where('o.source = :source', {
        source: RoadmapOpportunitySource.PM_AGENT,
      })
      .andWhere(`o."reporterContext"->>'pmAgentCardId' = :cardId`, { cardId })
      .orderBy('o.createdAt', 'ASC')
      .getOne();
    return row?.id ?? null;
  }

  /**
   * The roadmap's own duplicate detection (vector search + same-goal candidates + an LLM
   * confirmation pass), the check the filing drawer runs for a person. It degrades to no
   * matches on any failure, so a dead ally-ai never blocks filing.
   */
  async findDuplicates(
    description: string,
    productGoal: string,
  ): Promise<PmRoadmapDuplicate[]> {
    const { RoadmapAiService } =
      await import('../../product-opportunities/service/roadmap-ai.service');
    const ai = this.moduleRef.get(RoadmapAiService, { strict: false });
    const { matches } = await ai.findDuplicates(description, productGoal);
    if (!matches.length) return [];
    const codes = new Map(
      (
        await this.opportunities.find({
          where: { id: In(matches.map((match) => match.id)) },
          select: { id: true, code: true },
        })
      ).map((row) => [row.id, row.code]),
    );
    return matches.map((match) => ({
      id: match.id,
      code: codes.get(match.id) ?? null,
      reason: String(match.reason ?? '').slice(0, 300),
    }));
  }

  /**
   * File one opportunity as the Product Manager Agent. `userId` is the admin who accepted the
   * card, or PM_PLATFORM_USER_ID (0) for a card filed automatically on creation, which the
   * Roadmap reads as "no accepter". It stays the row's `createdBy` for audit and is also stored
   * as `acceptedBy`; the Roadmap shows the agent as author (`source = pm_agent`) and gives the
   * accepter no author powers (US-51). The idea lands in review (`reviewState = 'pending'`, shown
   * Drafted / Awaiting review) and the Owners are told, like a person's submit (US-11). The
   * card's own title is the idea's title, so no title is generated. Throws the roadmap's own
   * BadRequestException when the readiness gate refuses.
   */
  async file(input: {
    userId: number;
    cardId: string;
    title?: string | null;
    description: string;
    productGoal: string;
    effort: RoadmapOpportunityEffort;
  }): Promise<{ id: string; code: string }> {
    const [{ RoadmapOpportunityService }, { RoadmapReadinessTokenService }] =
      await Promise.all([
        import('../../product-opportunities/service/roadmap-opportunity.service'),
        import('../../product-opportunities/service/roadmap-readiness-token.service'),
      ]);
    const opportunities = this.moduleRef.get(RoadmapOpportunityService, {
      strict: false,
    });
    const tokens = this.moduleRef.get(RoadmapReadinessTokenService, {
      strict: false,
    });
    const description = input.description.trim();
    const readinessToken = tokens.issue({
      description,
      productGoal: input.productGoal,
      failedCriteria: [],
      proposedEffort: input.effort,
    });
    const created = await opportunities.create(
      input.userId,
      {
        description,
        // Blank falls back to the roadmap's own title call (storedText).
        ...(input.title?.trim() ? { title: input.title.trim() } : {}),
        type: RoadmapOpportunityType.IDEA,
        productGoal: input.productGoal,
        effort: input.effort,
        readinessToken,
      } as never,
      {
        source: RoadmapOpportunitySource.PM_AGENT,
        reporterContext: { pmAgentCardId: input.cardId },
        enforceReadiness: true,
      },
    );
    await landAgentIdeaInReview(
      { moduleRef: this.moduleRef, dataSource: this.dataSource },
      {
        itemId: created.id,
        code: created.code,
        description,
        source: RoadmapOpportunitySource.PM_AGENT,
        acceptedBy: input.userId,
      },
    );
    return { id: created.id, code: created.code };
  }

  /**
   * A PM Agent event that needs a person's decision (new cards, a stuck card, a proposed
   * lesson), told to the Roadmap Owners' notices (US-54). The Slack toggle this replaced was
   * never read by anything. Best effort, never throws.
   */
  async notifyOwnersOfAgentEvent(
    sourceKind: 'cards_waiting' | 'card_stuck' | 'lesson_proposed',
    message: string,
  ): Promise<void> {
    try {
      const [{ RoadmapInboxService }, { RoadmapRoleService }] =
        await Promise.all([
          import('../../product-planning/service/roadmap-inbox.service'),
          import('../../product-planning/service/roadmap-role.service'),
        ]);
      const owners = await this.moduleRef
        .get(RoadmapRoleService, { strict: false })
        .owners();
      if (!owners.length) return;
      await this.moduleRef.get(RoadmapInboxService, { strict: false }).deliver({
        kind: RoadmapNotificationKind.ACTIVITY,
        directRecipientIds: owners,
        onlyDirect: true,
        payload: { source: 'pm_agent', sourceKind, message },
      });
    } catch {
      // Best effort.
    }
  }

  /** Stage, release time and deletion of filed opportunities, deleted rows included. */
  async getOpportunities(
    ids: string[],
  ): Promise<Map<string, PmRoadmapOpportunityView>> {
    if (!ids.length) return new Map();
    const rows: {
      id: string;
      code: string;
      stage: RoadmapOpportunityStage;
      releasedAt: Date | null;
      deletedAt: Date | null;
      reviewState: string | null;
      reviewedBy: number | null;
      reviewedAt: Date | null;
      sessionPlanStage: string | null;
      planningStarted: boolean | null;
      planClosed: boolean | null;
      outsideWork: boolean | null;
      liveAt: Date | null;
    }[] = await this.dataSource.query(
      `SELECT o.id, o.code, o.stage, o."releasedAt", o."deletedAt", o."reviewState",
              o."reviewedBy", o."reviewedAt",
              s."planStage" AS "sessionPlanStage",
              (s.plan->>'planningStarted' = 'true') AS "planningStarted",
              (jsonb_typeof(s.plan->'planClosed') = 'object') AS "planClosed",
              (s.plan->'buildMode'->>'mode' = 'outside'
                OR (jsonb_typeof(s.plan->'externalBuild') = 'object'
                    AND COALESCE(s.plan->'buildMode'->>'mode', '') <> 'builder_agent')
              ) AS "outsideWork",
              (SELECT max(r."releasedAt") FROM "item_releases" r
                WHERE r."opportunityId" = o.id AND r.state = 'live') AS "liveAt"
         FROM "roadmap_opportunities" o
         LEFT JOIN "builder_sessions" s
                ON s.id = o."builderSessionId" AND s."deletedAt" IS NULL
        WHERE o.id = ANY($1::uuid[])`,
      [ids],
    );
    return new Map(
      rows.map((row) => [
        row.id,
        {
          id: row.id,
          code: row.code,
          stage: row.stage,
          shownStage: pmRoadmapStageOf({
            reviewState: row.reviewState,
            opportunityStage: row.stage,
            sessionPlanStage: row.sessionPlanStage,
            planningStarted: row.planningStarted === true,
          }),
          ideaStage: pmIdeaStageOf({
            reviewState: row.reviewState,
            opportunityStage: row.stage,
            sessionPlanStage: row.sessionPlanStage,
            planningStarted: row.planningStarted === true,
            planClosed: row.planClosed === true,
            outsideWork: row.outsideWork === true,
          }),
          releasedAt: row.releasedAt ?? null,
          liveAt: row.liveAt ?? null,
          deleted: Boolean(row.deletedAt),
          reviewState: row.reviewState ?? null,
          reviewedBy: row.reviewedBy ?? null,
          reviewedAt: row.reviewedAt ?? null,
        },
      ]),
    );
  }
}
