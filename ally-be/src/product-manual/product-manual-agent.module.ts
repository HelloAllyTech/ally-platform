import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalyticsAgentModule } from 'src/analytics-agent/analytics-agent.module';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { BuilderModule } from 'src/builder/builder.module';
import { LlmModule } from 'src/llm/llm.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { NotesService } from 'src/product-hub/notes/notes.service';
import { NOTES_STORE, NotesStore } from 'src/product-hub/notes/notes.store';
import { ProductPlanningModule } from 'src/product-planning/product-planning.module';
import { ProductOpportunitiesModule } from 'src/product-opportunities/product-opportunities.module';
import { ManualAgentAdminController } from './controller/manual-agent-admin.controller';
import { ManualChatController } from './controller/manual-chat.controller';
import { ManualConversation } from './entity/manual-conversation.entity';
import { ManualRun } from './entity/manual-run.entity';
import { ProductManualModule } from './product-manual.module';
import { ManualAgentCore } from './service/manual-agent-core';
import { ManualAnalyticsPort } from './service/manual-analytics.port';
import { ManualChatToolsService } from './service/manual-chat-tools.service';
import { ManualChatService } from './service/manual-chat.service';
import { ManualCodeFreshnessService } from './service/manual-code-freshness.service';
import { ManualConversationService } from './service/manual-conversation.service';
import { ManualSyncEditorService } from './service/manual-sync-editor.service';
import { ManualRunService } from './service/manual-run.service';
import { ManualSchedulerRegistrationService } from './service/manual-scheduler-registration.service';
import { ManualWeeklyAgentService } from './service/manual-weekly-agent.service';

/**
 * Product Manual, agent half (docs/product-manual.md → Chat, Agents): the chat and its drafts tray,
 * the weekly agent and its schedule, and Run now. Both agents run one shared loop (`ManualAgentCore`)
 * and write pages only through the core module's `ManualPageService.write`. Coding agents file
 * proposals through the one Ally MCP (`src/ally-mcp`), which calls the core module's tools.
 *
 * Model calls go through LlmAgentModule's provider factory with the model resolved by LlmModule's
 * resolver (registry rows `product-manual-chat` / `product-manual-agent`, tier REASONING). Redis,
 * config and FeatureToggleService come from global modules.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([ManualConversation, ManualRun]),
    ProductManualModule,
    // RoadmapItemReadService (search_roadmap).
    ProductOpportunitiesModule,
    // RoadmapRoleService (roleOf).
    ProductPlanningModule,
    LlmModule,
    LlmAgentModule,
    LlmUsageModule,
    // BuilderGithubReadService: the github_* read tools, monorepo allow-list.
    BuilderModule,
    // AnalyticsAgentService, behind ManualAnalyticsPort (analytics_agent holders only).
    AnalyticsAgentModule,
  ],
  controllers: [ManualChatController, ManualAgentAdminController],
  providers: [
    ManualAgentCore,
    ManualAnalyticsPort,
    ManualChatToolsService,
    ManualConversationService,
    ManualChatService,
    // Saves a tray card as a Hub note. Provided here, not imported: ProductHubModule reaches the
    // Manual through the Strategy Agent, so importing it would be a cycle.
    { provide: NOTES_STORE, useClass: NotesStore },
    NotesService,
    ManualRunService,
    ManualCodeFreshnessService,
    ManualWeeklyAgentService,
    ManualSchedulerRegistrationService,
    ManualSyncEditorService,
  ],
  exports: [ManualWeeklyAgentService],
})
export class ProductManualAgentModule {}
