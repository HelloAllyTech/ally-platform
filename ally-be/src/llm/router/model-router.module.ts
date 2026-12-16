import { Global, Module } from '@nestjs/common';
import { GlobalSettingsRepository } from 'src/settings/repository/global-settings.repository';
import { ModelCallProcessor } from '../processor/model-call.processor';
import { ModelCallJudgeService } from '../service/model-call-judge.service';
import { ModelCallLinkerService } from '../service/model-call-linker.service';
import { ModelCallService } from '../service/model-call.service';
import { ModelBenchController } from './bench/model-bench.controller';
import { ModelBenchService } from './bench/model-bench.service';
import { ModelRouterAdminController } from './model-router-admin.controller';
import { ModelRouterCheckService } from './model-router-check.service';
import { ModelRouterConfigService } from './model-router-config.service';
import { ModelRouterInternalController } from './model-router-internal.controller';
import { ModelRouterKeyService } from './model-router-key.service';
import { ModelRouterSettingsService } from './model-router-settings.service';
import { RouteTicketService } from './route-ticket.service';
import { OwnKeyService } from './own-key.service';
import { BotAiSettingsService } from './bot-ai-settings.service';
import { OwnKeyController } from './own-key.controller';
import { KnowledgeRereadService } from './recipe/knowledge-reread.service';
import { RecipeAdminController } from './recipe/recipe-admin.controller';
import { RecipeBuilderController } from './recipe/recipe-builder.controller';
import { RecipeRehearsalService } from './recipe/recipe-rehearsal.service';
import { RecipeViewService } from './recipe/recipe-view.service';
import { SafetyModelService } from './recipe/safety-model.service';

/**
 * MESH1: the model router's switches and bot settings, Assistants admin's Models &
 * routing (job map, model list, OpenRouter key), the route ticket sent to ally-ai,
 * and the call log. Global because every path that reaches a model
 * reads them: the one-shot completion service, the copilot's tool loop, and
 * `AiService` for the calls ally-ai makes.
 */
@Global()
@Module({
  // Assistants admin → Models & routing, and the key ally-ai fetches (service key).
  // The test bench: Models & routing → Test bench.
  controllers: [
    ModelRouterAdminController,
    ModelRouterInternalController,
    ModelBenchController,
    // MESH2: the builder's own key, on their Credits page.
    OwnKeyController,
    // MESH3: each part's AI and cost (the builder), and Ally staff's safety models and rehearsal.
    RecipeBuilderController,
    RecipeAdminController,
  ],
  providers: [
    GlobalSettingsRepository,
    ModelRouterConfigService,
    ModelRouterKeyService,
    ModelRouterSettingsService,
    ModelCallService,
    RouteTicketService,
    ModelCallProcessor,
    ModelCallLinkerService,
    // The nightly model check (daily).
    ModelCallJudgeService,
    ModelRouterCheckService,
    ModelBenchService,
    OwnKeyService,
    BotAiSettingsService,
    RecipeViewService,
    SafetyModelService,
    RecipeRehearsalService,
    KnowledgeRereadService,
  ],
  exports: [
    ModelRouterConfigService,
    ModelRouterKeyService,
    ModelRouterSettingsService,
    ModelCallService,
    RouteTicketService,
    ModelCallProcessor,
    OwnKeyService,
    BotAiSettingsService,
    RecipeViewService,
    KnowledgeRereadService,
  ],
})
export class ModelRouterModule {}
