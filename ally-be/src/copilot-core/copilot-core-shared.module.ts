import { Module } from '@nestjs/common';
import { AppConfigModule } from 'src/config/config.module';
import { CopilotSandboxes } from './gateway/copilot-deps';
import { CopilotRunTokenService } from './gateway/copilot-run-token.service';
import { CopilotRelayService } from './relay/copilot-relay.service';
import { AnalysisChartStore } from './analyze/analysis-charts';

/**
 * AF1: the pieces of the Copilot's core that both the Copilot and its eval use (the run token,
 * the relay to ally-ai, the open eval sandboxes). The gateway itself is in AssistantCopilotModule,
 * beside the services it calls.
 */
@Module({
  imports: [AppConfigModule],
  providers: [
    CopilotSandboxes,
    CopilotRunTokenService,
    CopilotRelayService,
    // AF3-X: charts wait here for their answer (never through the model's path).
    AnalysisChartStore,
  ],
  exports: [
    CopilotSandboxes,
    CopilotRunTokenService,
    CopilotRelayService,
    AnalysisChartStore,
  ],
})
export class CopilotCoreSharedModule {}
