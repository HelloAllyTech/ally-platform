import { Module } from '@nestjs/common';
import { AppConfigModule } from 'src/config/config.module';
import { CopilotSandboxes } from './gateway/copilot-deps';
import { CopilotRunTokenService } from './gateway/copilot-run-token.service';
import { CopilotRelayService } from './relay/copilot-relay.service';

/**
 * AF1: the pieces of the Copilot's core that both the Copilot and its eval use (the run token,
 * the relay to ally-ai, the open eval sandboxes). The gateway itself is in AssistantCopilotModule,
 * beside the services it calls.
 */
@Module({
  imports: [AppConfigModule],
  providers: [CopilotSandboxes, CopilotRunTokenService, CopilotRelayService],
  exports: [CopilotSandboxes, CopilotRunTokenService, CopilotRelayService],
})
export class CopilotCoreSharedModule {}
