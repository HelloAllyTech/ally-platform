import { Global, Module } from '@nestjs/common';
import { GlobalSettingsRepository } from 'src/settings/repository/global-settings.repository';
import { ModelCallProcessor } from '../processor/model-call.processor';
import { ModelCallLinkerService } from '../service/model-call-linker.service';
import { ModelCallService } from '../service/model-call.service';
import { ModelRouterAdminController } from './model-router-admin.controller';
import { ModelRouterCheckService } from './model-router-check.service';
import { ModelRouterConfigService } from './model-router-config.service';
import { ModelRouterInternalController } from './model-router-internal.controller';
import { ModelRouterKeyService } from './model-router-key.service';
import { ModelRouterSettingsService } from './model-router-settings.service';
import { RouteTicketService } from './route-ticket.service';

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
  controllers: [ModelRouterAdminController, ModelRouterInternalController],
  providers: [
    GlobalSettingsRepository,
    ModelRouterConfigService,
    ModelRouterKeyService,
    ModelRouterSettingsService,
    ModelCallService,
    RouteTicketService,
    ModelCallProcessor,
    ModelCallLinkerService,
    ModelRouterCheckService,
  ],
  exports: [
    ModelRouterConfigService,
    ModelRouterKeyService,
    ModelRouterSettingsService,
    ModelCallService,
    RouteTicketService,
    ModelCallProcessor,
  ],
})
export class ModelRouterModule {}
