import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentGatewayModule } from 'src/agent-gateway/agent-gateway.module';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { BillingModule } from 'src/billing/billing.module';
import { BuilderModule } from 'src/builder/builder.module';
import { AppConfigModule } from 'src/config/config.module';
import { ContextLibraryModule } from 'src/context-library/context-library.module';
import { LlmModule } from 'src/llm/llm.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { NotificationModule } from 'src/notification/notification.module';
import { ProductManualModule } from 'src/product-manual/product-manual.module';
import { ProductPlanningModule } from 'src/product-planning/product-planning.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { StrategyAgentController } from './controller/strategy-agent.controller';
import { StrategyTargetsController } from './controller/strategy-targets.controller';
import { STRATEGY_AGENT_ENTITIES } from './entity';
import { StrategyAgentGateway } from './gateway/strategy-agent.gateway';
import { StrategyAiEngineService } from './service/strategy-ai-engine.service';
import { StrategyAccessService } from './service/strategy-access.service';
import { StrategyAgentBudgetService } from './service/strategy-agent-budget.service';
import { StrategyAgentSettingsService } from './service/strategy-agent-settings.service';
import { StrategyBackgroundService } from './service/strategy-background.service';
import { StrategyDocumentService } from './service/strategy-document.service';
import { StrategyEditService } from './service/strategy-edit.service';
import { StrategyEventsService } from './service/strategy-events.service';
import { StrategyEvidenceService } from './service/strategy-evidence.service';
import { StrategyFeedService } from './service/strategy-feed.service';
import { StrategyIssueService } from './service/strategy-issue.service';
import { StrategyLlmService } from './service/strategy-llm.service';
import { StrategyModelService } from './service/strategy-model.service';
import { StrategyPassesService } from './service/strategy-passes.service';
import { StrategyResearchService } from './service/strategy-research.service';
import { StrategyRunService } from './service/strategy-run.service';
import { StrategySchedulerService } from './service/strategy-scheduler.service';
import { StrategyTargetsService } from './service/strategy-targets.service';
import { StrategyViewService } from './service/strategy-view.service';
import { StrategyGatewayToolsService } from './tools/strategy-gateway-tools.service';
import { StrategyToolsService } from './tools/strategy-tools.service';

/**
 * The Strategy Agent (docs/strategy-agent/spec.md): a question feed that builds and keeps one
 * product strategy for Ally, shown in Roadmap → Strategy. Owner routes need the platform-only
 * `strategy_agent` toggle; reading the document needs a Roadmap role. FeatureToggleService and
 * WebSocketAuthMiddleware come from the global authorization and auth modules.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature(STRATEGY_AGENT_ENTITIES),
    // RoadmapRoleService: readers are Roadmap members.
    ProductPlanningModule,
    // Sources (each read through the data fence in StrategyToolsService).
    ProductManualModule,
    BuilderModule,
    BillingModule,
    ContextLibraryModule,
    // Models, prompts and metering.
    AppConfigModule,
    PromptModule,
    LlmModule,
    LlmAgentModule,
    LlmUsageModule,
    // The weekly digest email.
    NotificationModule,
    // The shared agent gateway: the engine in ally-ai reads and writes through it (chunk 14).
    AgentGatewayModule,
  ],
  controllers: [StrategyAgentController, StrategyTargetsController],
  providers: [
    StrategyAccessService,
    StrategyAgentSettingsService,
    StrategyAgentBudgetService,
    StrategyEventsService,
    StrategyAgentGateway,
    StrategyModelService,
    StrategyDocumentService,
    StrategyEvidenceService,
    StrategyIssueService,
    StrategyFeedService,
    StrategyEditService,
    StrategyLlmService,
    StrategyToolsService,
    StrategyGatewayToolsService,
    StrategyResearchService,
    StrategyRunService,
    StrategyPassesService,
    StrategyBackgroundService,
    StrategySchedulerService,
    StrategyViewService,
    StrategyTargetsService,
    StrategyAiEngineService,
  ],
  // StrategyFeedService: the Product Hub files a Strategy fit conflict card through its bench
  // (Hub chunk 09, toggle-gated on the Hub side).
  exports: [
    StrategyDocumentService,
    StrategyModelService,
    StrategyFeedService,
    // Product Hub chunk 10o: the Hub's interview researcher reuses the research tools and the
    // web researcher's model pick. Exported only; nothing here changes.
    StrategyToolsService,
    StrategyLlmService,
    // Product Hub decision cards: Strategy's questions are answered in Decisions (the bridge reads the
    // owner and requests the runs an answer triggers, as the old endpoint did).
    StrategyAgentSettingsService,
    StrategyRunService,
  ],
})
export class StrategyAgentModule {}
