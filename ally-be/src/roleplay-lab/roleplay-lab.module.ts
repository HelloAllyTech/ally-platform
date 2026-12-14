import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from 'src/ai/ai.module';
import { LiveKitModule } from 'src/livekit/livekit.module';
import { User } from 'src/user/entity/user.entity';
import { RoleplayLabMcpController } from './controller/roleplay-lab-mcp.controller';
import { RoleplayLabWorkerController } from './controller/roleplay-lab-worker.controller';
import { RoleplayLabController } from './controller/roleplay-lab.controller';
import { RoleplayLabAgentKey } from './entity/roleplay-lab-agent-key.entity';
import { RoleplayLabComment } from './entity/roleplay-lab-comment.entity';
import { RoleplayLabFeedback } from './entity/roleplay-lab-feedback.entity';
import { RoleplayLabRun } from './entity/roleplay-lab-run.entity';
import { RoleplayLabAgentKeyService } from './service/roleplay-lab-agent-key.service';
import { RoleplayLabRunService } from './service/roleplay-lab-run.service';
import { RoleplayLabConversationService } from './service/roleplay-lab-conversation.service';
import { RoleplayLabStatsService } from './service/roleplay-lab-stats.service';
import { RoleplayLabService } from './service/roleplay-lab.service';
import { RoleplayLabWisdomController } from './wisdom/roleplay-lab-wisdom.controller';
import { RoleplayLabWisdomMcp } from './wisdom/roleplay-lab-wisdom-mcp';
import { RoleplayLabBenchmarkBrief } from './wisdom/entity/roleplay-lab-benchmark-brief.entity';
import { RoleplayLabEvidence } from './wisdom/entity/roleplay-lab-evidence.entity';
import { RoleplayLabExperiment } from './wisdom/entity/roleplay-lab-experiment.entity';
import { RoleplayLabFailure } from './wisdom/entity/roleplay-lab-failure.entity';
import { RoleplayLabJudgeVerdict } from './wisdom/entity/roleplay-lab-judge-verdict.entity';
import { RoleplayLabLedgerEntry } from './wisdom/entity/roleplay-lab-ledger-entry.entity';
import { RoleplayLabLineRating } from './wisdom/entity/roleplay-lab-line-rating.entity';
import { RoleplayLabTurnLabel } from './wisdom/entity/roleplay-lab-turn-label.entity';
import { RoleplayLabFailureService } from './wisdom/service/roleplay-lab-failure.service';
import { RoleplayLabLedgerService } from './wisdom/service/roleplay-lab-ledger.service';
import { RoleplayLabRatingsService } from './wisdom/service/roleplay-lab-ratings.service';
import { RoleplayLabWisdomImportService } from './wisdom/service/roleplay-lab-wisdom-import.service';

/**
 * The admin Roleplay Lab: play code-authored roleplays, keep each run's log and
 * the staff's feedback and transcript comments, sum each run's signals, and serve them to Claude
 * Code through an MCP
 * (docs: ally-ai-learn/docs/roleplay-lab.md).
 */
@Module({
  imports: [
    AiModule,
    LiveKitModule,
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
      User,
    ]),
  ],
  controllers: [
    RoleplayLabController,
    RoleplayLabWorkerController,
    RoleplayLabMcpController,
    RoleplayLabWisdomController,
  ],
  providers: [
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
  ],
})
export class RoleplayLabModule {}
