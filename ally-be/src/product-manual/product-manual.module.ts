import { ManualMcpToolsService } from './service/manual-mcp-tools.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { ProductPlanningModule } from 'src/product-planning/product-planning.module';
import { NotificationModule } from 'src/notification/notification.module';
import { ProductOpportunitiesModule } from 'src/product-opportunities/product-opportunities.module';
import { ManualAdminController } from './controller/manual-admin.controller';
import { ManualController } from './controller/manual.controller';
import { ManualConversation } from './entity/manual-conversation.entity';
import { ManualLink } from './entity/manual-link.entity';
import { ManualPage } from './entity/manual-page.entity';
import { ManualProposal } from './entity/manual-proposal.entity';
import { ManualRevision } from './entity/manual-revision.entity';
import { ManualRun } from './entity/manual-run.entity';
import { ManualSettings } from './entity/manual-settings.entity';
import { ManualSyncEvent } from './entity/manual-sync-event.entity';
import { ManualSyncDraft } from './entity/manual-sync-draft.entity';
import { ManualSyncState } from './entity/manual-sync-state.entity';
import { ManualSyncAdminController } from './controller/manual-sync-admin.controller';
import { ManualSyncController } from './controller/manual-sync.controller';
import { ManualSyncAlertService } from './service/manual-sync-alert.service';
import { ManualSyncApplyService } from './service/manual-sync-apply.service';
import { ManualSyncGithubService } from './service/manual-sync-github.service';
import { ManualFreshnessService } from './service/manual-freshness.service';
import { ManualImpactService } from './service/manual-impact.service';
import { ManualSyncQueueService } from './service/manual-sync-queue.service';
import { ManualSyncReconcileService } from './service/manual-sync-reconcile.service';
import { ManualBudgetService } from './service/manual-budget.service';
import { ManualChangesService } from './service/manual-changes.service';
import { ManualGraphService } from './service/manual-graph.service';
import { ManualImportService } from './service/manual-import.service';
import { ManualPageService } from './service/manual-page.service';
import { ManualProposalService } from './service/manual-proposal.service';
import { ManualScrubService } from './service/manual-scrub.service';
import { ManualSearchService } from './service/manual-search.service';
import { ManualSettingsService } from './service/manual-settings.service';
import { ManualStateService } from './service/manual-state.service';

/**
 * Product Manual, core half (docs/product-manual.md): the DB-backed pages, their revisions, links,
 * search, map, change log, settings, budget and proposals, plus the reader and admin controllers, and
 * the coding agents' tools (`ManualMcpToolsService`, served by the one Ally MCP in `src/ally-mcp`).
 * The chat and the weekly agent live in the agent half, which imports this module and uses the
 * exported services (`ManualPageService.write` is the only way a page's text changes).
 *
 * FeatureToggleService (the state's analytics / admin flags) comes from the global AuthorizationModule.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ManualPage,
      ManualRevision,
      ManualLink,
      ManualProposal,
      ManualSettings,
      ManualRun,
      ManualConversation,
      ManualSyncEvent,
      ManualSyncState,
      ManualSyncDraft,
    ]),
    // RoadmapItemReadService, for the chat half.
    ProductOpportunitiesModule,
    // RoadmapRoleService (roleOf).
    ProductPlanningModule,
    // llm_usage, the source of the budget's spend figure (read by raw SQL; the module is here so
    // the chat half can record usage through the same import).
    LlmUsageModule,
    // SlackService, for the "sync is behind" message.
    NotificationModule,
  ],
  controllers: [
    ManualController,
    ManualAdminController,
    ManualSyncController,
    ManualSyncAdminController,
  ],
  providers: [
    ManualMcpToolsService,
    ManualScrubService,
    ManualChangesService,
    ManualPageService,
    ManualSearchService,
    ManualGraphService,
    ManualSettingsService,
    ManualBudgetService,
    ManualProposalService,
    ManualStateService,
    ManualImportService,
    ManualSyncQueueService,
    ManualSyncGithubService,
    ManualSyncReconcileService,
    ManualImpactService,
    ManualFreshnessService,
    ManualSyncApplyService,
    ManualSyncAlertService,
  ],
  exports: [
    ManualMcpToolsService,
    TypeOrmModule,
    ManualPageService,
    ManualSearchService,
    ManualGraphService,
    ManualChangesService,
    ManualScrubService,
    ManualBudgetService,
    ManualSettingsService,
    ManualStateService,
    ManualImportService,
    ManualProposalService,
    ManualSyncQueueService,
    ManualSyncGithubService,
    ManualSyncApplyService,
  ],
})
export class ProductManualModule {}
