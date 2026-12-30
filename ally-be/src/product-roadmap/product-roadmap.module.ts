import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { BuilderModule } from 'src/builder/builder.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { RoadmapOpportunity } from 'src/product-opportunities/entity/roadmap-opportunity.entity';
import { ProductOpportunitiesModule } from 'src/product-opportunities/product-opportunities.module';
import { ProductPlanningModule } from 'src/product-planning/product-planning.module';
import { PromptModule } from 'src/prompt/prompt.module';

import { RoadmapCollaborationController } from './controller/roadmap-collaboration.controller';
import { RoadmapOldBoardController } from './controller/roadmap-old-board.controller';
import { RoadmapPlanController } from './controller/roadmap-plan.controller';
import { RoadmapDraftController } from './draft/roadmap-draft.controller';
import { RoadmapDraftService } from './draft/roadmap-draft.service';
import { RoadmapOpportunityOwner } from './entity/roadmap-opportunity-owner.entity';
import { RoadmapSavedView } from './entity/roadmap-saved-view.entity';
import { RoadmapUserTabOrder } from './entity/roadmap-user-tab-order.entity';
import { RoadmapVoteGrant } from './entity/roadmap-vote-grant.entity';
import { RoadmapMetricsController } from './metrics/roadmap-metrics.controller';
import { RoadmapMetricsService } from './metrics/roadmap-metrics.service';
import { PlanDiscoveryService } from './plan/plan-discovery.service';
import { RoadmapSavedViewRepository } from './repository/roadmap-saved-view.repository';
import { RoadmapUserTabOrderRepository } from './repository/roadmap-user-tab-order.repository';
import { RoadmapVoteGrantRepository } from './repository/roadmap-vote-grant.repository';
import { RoadmapSweepController } from './review/roadmap-sweep.controller';
import { RoadmapSweepService } from './review/roadmap-sweep.service';
import { RoadmapAllocationService } from './service/roadmap-allocation.service';
import { RoadmapCopilotService } from './service/roadmap-copilot.service';
import { RoadmapMultiplierService } from './service/roadmap-multiplier.service';
import { RoadmapSavedViewService } from './service/roadmap-saved-view.service';

/**
 * What is left of the old Roadmap: its drafts, votes, saved views, sweep and measures. Closed since
 * 2026-12-30, so no screen reaches these. Everything still in use is in
 * `ProductOpportunitiesModule`; nothing outside this folder may import from here except
 * `app.module.ts` and the database seeds and scripts, so the folder can be deleted in one go. The
 * tables stay.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      RoadmapOpportunity,
      RoadmapOpportunityOwner,
      RoadmapVoteGrant,
      RoadmapSavedView,
      RoadmapUserTabOrder,
    ]),
    ProductOpportunitiesModule,
    ProductPlanningModule,
    BuilderModule,
    PromptModule,
    LlmUsageModule,
    LlmAgentModule,
  ],
  controllers: [
    RoadmapDraftController,
    RoadmapSweepController,
    RoadmapMetricsController,
    RoadmapOldBoardController,
    RoadmapCollaborationController,
    RoadmapPlanController,
  ],
  providers: [
    RoadmapDraftService,
    RoadmapSweepService,
    RoadmapMetricsService,
    PlanDiscoveryService,
    RoadmapVoteGrantRepository,
    RoadmapSavedViewRepository,
    RoadmapUserTabOrderRepository,
    RoadmapAllocationService,
    RoadmapMultiplierService,
    RoadmapSavedViewService,
    RoadmapCopilotService,
  ],
})
export class ProductRoadmapModule {}
