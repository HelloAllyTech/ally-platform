import { Global, Module } from '@nestjs/common';
import { GlobalSettingsRepository } from 'src/settings/repository/global-settings.repository';
import { ModelCallService } from '../service/model-call.service';
import { ModelRouterSettingsService } from './model-router-settings.service';
import { RouteTicketService } from './route-ticket.service';

/**
 * MESH1: the model router's switches and bot settings, the route ticket sent to
 * ally-ai, and the call log. Global because every path that reaches a model
 * reads them: the one-shot completion service, the copilot's tool loop, and
 * `AiService` for the calls ally-ai makes.
 */
@Global()
@Module({
  providers: [
    GlobalSettingsRepository,
    ModelRouterSettingsService,
    ModelCallService,
    RouteTicketService,
  ],
  exports: [ModelRouterSettingsService, ModelCallService, RouteTicketService],
})
export class ModelRouterModule {}
