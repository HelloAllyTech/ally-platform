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
import { RoleplayLabWorkerController } from './controller/roleplay-lab-worker.controller';
import { RoleplayLabController } from './controller/roleplay-lab.controller';
import { RoleplayLabComment } from './entity/roleplay-lab-comment.entity';
import { RoleplayLabFeedback } from './entity/roleplay-lab-feedback.entity';
import { RoleplayLabRun } from './entity/roleplay-lab-run.entity';
import { RoleplayLabVoiceChange } from './entity/roleplay-lab-voice-change.entity';
import { RoleplayLabVoiceSetting } from './entity/roleplay-lab-voice-setting.entity';
import { RoleplayLabRunService } from './service/roleplay-lab-run.service';
import { RoleplayLabConversationService } from './service/roleplay-lab-conversation.service';
import { RoleplayLabStatsService } from './service/roleplay-lab-stats.service';
import { RoleplayLabVoiceService } from './service/roleplay-lab-voice.service';
import { RoleplayLabBuildService } from './service/roleplay-lab-build.service';
import { RoleplayLabBriefService } from './service/roleplay-lab-brief.service';
import { RoleplayLabSuggestionsService } from './service/roleplay-lab-suggestions.service';
import { PromptModule } from 'src/prompt/prompt.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { RoleplayLabBundleService } from './service/roleplay-lab-bundle.service';
import { RoleplayLabBuild } from './entity/roleplay-lab-build.entity';
import { RoleplayLabBundle } from './entity/roleplay-lab-bundle.entity';
import { RoleplayLabService } from './service/roleplay-lab.service';
import { RoleplayLabWisdomController } from './wisdom/roleplay-lab-wisdom.controller';
import { RoleplayLabWisdomMcp } from './wisdom/roleplay-lab-wisdom-mcp';
import { RoleplayLabBenchmarkBrief } from './entity/roleplay-lab-benchmark-brief.entity';
import { RoleplayLabEvidence } from './entity/roleplay-lab-evidence.entity';
import { RoleplayLabExperiment } from './entity/roleplay-lab-experiment.entity';
import { RoleplayLabReadAudit } from './entity/roleplay-lab-read-audit.entity';
import { RoleplayLabPlayDigestService } from './wisdom/service/roleplay-lab-play-digest.service';
import { RoleplayLabReadAuditService } from './wisdom/service/roleplay-lab-read-audit.service';
import { RoleplayLabBriefing } from './entity/roleplay-lab-briefing.entity';
import { RoleplayLabFailure } from './entity/roleplay-lab-failure.entity';
import { RoleplayLabJudgeVerdict } from './entity/roleplay-lab-judge-verdict.entity';
import { RoleplayLabLedgerEntry } from './entity/roleplay-lab-ledger-entry.entity';
import { RoleplayLabLineRating } from './entity/roleplay-lab-line-rating.entity';
import { RoleplayLabTurnLabel } from './entity/roleplay-lab-turn-label.entity';
import { RoleplayLabReview } from './entity/roleplay-lab-review.entity';
import { RoleplayLabReviewService } from './service/roleplay-lab-review.service';
import { RoleplayLabSignoff } from 'src/roleplay-lab-release/entity/roleplay-lab-signoff.entity';
import { RoleplayLabFailureService } from './wisdom/service/roleplay-lab-failure.service';
import { RoleplayLabCuratorService } from './wisdom/service/roleplay-lab-curator.service';
import { RoleplayLabBriefingService } from './wisdom/service/roleplay-lab-briefing.service';
import { RoleplayLabLedgerService } from './wisdom/service/roleplay-lab-ledger.service';
import { RoleplayLabRatingsService } from './wisdom/service/roleplay-lab-ratings.service';
import { RoleplayLabWisdomImportService } from './wisdom/service/roleplay-lab-wisdom-import.service';

/**
 * The admin Roleplay Lab: play code-authored roleplays, keep each run's log and
 * the staff's feedback and transcript comments, sum each run's signals, and serve them to Claude
 * Code through an MCP; relay each roleplay's portrait, and keep the voice staff chose for it
 * (docs: the private repo's roleplay-lab/docs/roleplay-lab.md).
 */
@Module({
  imports: [
    AiModule,
    LiveKitModule,
    VoicePreviewModule,
    // The Build tab's brief writer: its prompt and the model call.
    PromptModule,
    LlmAgentModule,
    TypeOrmModule.forFeature([
      RoleplayLabRun,
      // The Build tab: builds, and the roleplays published from them.
      RoleplayLabBuild,
      RoleplayLabBundle,
      // The review queue; approving also signs off the story version.
      RoleplayLabReview,
      RoleplayLabSignoff,
      RoleplayLabFeedback,
      RoleplayLabComment,
      // The private wisdom store (the private repo's roleplay-lab/docs/roleplay-lab-wisdom.md).
      RoleplayLabLineRating,
      RoleplayLabTurnLabel,
      RoleplayLabLedgerEntry,
      RoleplayLabEvidence,
      RoleplayLabFailure,
      RoleplayLabBriefing,
      RoleplayLabReadAudit,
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
    RoleplayLabWisdomController,
  ],
  providers: [
    RoleplayLabMcpToolsService,
    RoleplayLabBuildService,
    RoleplayLabBriefService,
    RoleplayLabSuggestionsService,
    RoleplayLabReviewService,
    RoleplayLabBundleService,
    RoleplayLabService,
    RoleplayLabRunService,
    RoleplayLabStatsService,
    RoleplayLabConversationService,
    RoleplayLabRatingsService,
    RoleplayLabFailureService,
    RoleplayLabLedgerService,
    RoleplayLabWisdomImportService,
    RoleplayLabBriefingService,
    RoleplayLabReadAuditService,
    RoleplayLabPlayDigestService,
    RoleplayLabCuratorService,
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
