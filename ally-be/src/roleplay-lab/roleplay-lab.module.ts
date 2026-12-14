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
  ],
  providers: [
    RoleplayLabService,
    RoleplayLabRunService,
    RoleplayLabStatsService,
    RoleplayLabConversationService,
    RoleplayLabAgentKeyService,
    RoleplayLabVoiceService,
  ],
  // RoleplayLabReleaseModule records counselor runs and reads their logs, plays
  // the roleplay in the voice staff chose, and relays its portrait.
  exports: [RoleplayLabRunService, RoleplayLabService, RoleplayLabVoiceService],
})
export class RoleplayLabModule {}
