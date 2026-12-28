import { Module } from '@nestjs/common';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { AppConfigModule } from 'src/config/config.module';
import { GithubModule } from 'src/github/github.module';
import { AgentCodeQuestionController } from './code-questions/agent-code-question.controller';
import { AgentCodeQuestionService } from './code-questions/agent-code-question.service';
import { AgentGatewayController } from './agent-gateway.controller';
import {
  AgentGatewayRegistry,
  AgentGatewayService,
} from './agent-gateway.service';
import { AgentGatewayCallStore } from './agent-gateway-call-store.service';
import { AgentGatewayTokenService } from './agent-gateway-token.service';

/**
 * The shared agent gateway: the route, run tokens and the registry. An agent's module imports
 * this module and registers itself (its tools, run check, fence and call log) at init; see
 * StrategyGatewayToolsService for the first. Nothing here depends on any one agent.
 */
@Module({
  imports: [AppConfigModule, GithubModule, LlmUsageModule],
  controllers: [AgentGatewayController, AgentCodeQuestionController],
  providers: [
    AgentGatewayTokenService,
    AgentGatewayRegistry,
    AgentGatewayService,
    AgentGatewayCallStore,
    AgentCodeQuestionService,
  ],
  exports: [
    AgentGatewayTokenService,
    AgentGatewayCallStore,
    AgentGatewayRegistry,
    AgentCodeQuestionService,
  ],
})
export class AgentGatewayModule {}
