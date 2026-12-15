import { RoleplayLabMcpToolsService } from './service/roleplay-lab-mcp-tools.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from 'src/ai/ai.module';
import { Languages } from 'src/language/entity/languages.entity';
import { ScenarioVoices } from 'src/learn/entity/scenario-voices.entity';
import { LiveKitModule } from 'src/livekit/livekit.module';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { User } from 'src/user/entity/user.entity';
import { VoicePreviewModule } from 'src/voice-preview/voice-preview.module';
import { RoleplayLabMcpController } from './controller/roleplay-lab-mcp.controller';
import { RoleplayLabWorkerController } from './controller/roleplay-lab-worker.controller';
import { RoleplayLabController } from './controller/roleplay-lab.controller';
import { RoleplayLabAgentKey } from './entity/roleplay-lab-agent-key.entity';
import { RoleplayLabComment } from './entity/roleplay-lab-comment.entity';
import { RoleplayLabFeedback } from './entity/roleplay-lab-feedback.entity';
import { RoleplayLabRun } from './entity/roleplay-lab-run.entity';
import { RoleplayLabVoiceChange } from './entity/roleplay-lab-voice-change.entity';
import { RoleplayLabVoiceSetting } from './entity/roleplay-lab-voice-setting.entity';
import { RoleplayLabAgentKeyService } from './service/roleplay-lab-agent-key.service';
import { RoleplayLabRunService } from './service/roleplay-lab-run.service';
import { RoleplayLabConversationService } from './service/roleplay-lab-conversation.service';
import { RoleplayLabStatsService } from './service/roleplay-lab-stats.service';
import { RoleplayLabVoiceService } from './service/roleplay-lab-voice.service';
import { RoleplayLabService } from './service/roleplay-lab.service';
import { RoleplayLabWisdomController } from './wisdom/roleplay-lab-wisdom.controller';
import { RoleplayLabWisdomMcp } from './wisdom/roleplay-lab-wisdom-mcp';
import { RoleplayLabBenchmarkBrief } from './entity/roleplay-lab-benchmark-brief.entity';
import { RoleplayLabEvidence } from './entity/roleplay-lab-evidence.entity';
import { RoleplayLabExperiment } from './entity/roleplay-lab-experiment.entity';
import { RoleplayLabFailure } from './entity/roleplay-lab-failure.entity';
import { RoleplayLabJudgeVerdict } from './entity/roleplay-lab-judge-verdict.entity';
import { RoleplayLabLedgerEntry } from './entity/roleplay-lab-ledger-entry.entity';
import { RoleplayLabLineRating } from './entity/roleplay-lab-line-rating.entity';
import { RoleplayLabTurnLabel } from './entity/roleplay-lab-turn-label.entity';
import { RoleplayLabFailureService } from './wisdom/service/roleplay-lab-failure.service';
import { RoleplayLabLedgerService } from './wisdom/service/roleplay-lab-ledger.service';
import { RoleplayLabRatingsService } from './wisdom/service/roleplay-lab-ratings.service';
import { RoleplayLabWisdomImportService } from './wisdom/service/roleplay-lab-wisdom-import.service';

/**
 * The admin Roleplay Lab: play code-authored roleplays, keep each run's log and
 * the staff's feedback and transcript comments, sum each run's signals, and serve them to Claude
 * Code through an MCP; relay each roleplay's portrait, and keep the voice staff chose for it
 * (docs: ally-ai-learn/docs/roleplay-lab.md).
 */
@Module({
  imports: [
    AiModule,
    LiveKitModule,
    VoicePreviewModule,
    TypeOrmModule.forFeature([
      RoleplayLabRun,
      RoleplayLabFeedback,
      RoleplayLabComment,
      RoleplayLabAgentKey,
      // The private wisdom store (ally-ai-learn/docs/roleplay-lab-wisdom.md).
      RoleplayLabLineRating,
      RoleplayLabTurnLabel,
      RoleplayLabLedgerEntry,
      RoleplayLabEvidence,
      RoleplayLabFailure,
      RoleplayLabExperiment,
      RoleplayLabBenchmarkBrief,
      RoleplayLabJudgeVerdict,
      RoleplayLabVoiceSetting,
      RoleplayLabVoiceChange,
      ScenarioVoices,
      Languages,
      User,
      Tenant,
    ]),
  ],
  controllers: [
    RoleplayLabController,
    RoleplayLabWorkerController,
    RoleplayLabMcpController,
    RoleplayLabWisdomController,
  ],
  providers: [
    RoleplayLabMcpToolsService,
    RoleplayLabService,
    RoleplayLabRunService,
    RoleplayLabStatsService,
    RoleplayLabConversationService,
    RoleplayLabAgentKeyService,
    RoleplayLabRatingsService,
    RoleplayLabFailureService,
    RoleplayLabLedgerService,
    RoleplayLabWisdomImportService,
    RoleplayLabWisdomMcp,
    RoleplayLabVoiceService,
  ],
  // RoleplayLabReleaseModule records counselor runs and reads their logs, plays
  // the roleplay in the voice staff chose, and relays its portrait.
  exports: [
    RoleplayLabMcpToolsService,
    RoleplayLabRunService,
    RoleplayLabService,
    RoleplayLabVoiceService,
  ],
})
export class RoleplayLabModule {}
