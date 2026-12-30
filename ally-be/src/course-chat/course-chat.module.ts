import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { GlobalSettingsRepository } from 'src/settings/repository/global-settings.repository';
import { Track } from 'src/track/entity/track.entity';
import { TrackModule } from 'src/track/track.module';
import { CourseChatAdminController } from './controller/course-chat-admin.controller';
import { CourseChatLearnerController } from './controller/course-chat-learner.controller';
import { CourseChatMessage } from './entity/course-chat-message.entity';
import { CourseChatThread } from './entity/course-chat-thread.entity';
import { CourseChatService } from './service/course-chat.service';
import { CourseChatSettingsService } from './settings/course-chat-settings.service';

/**
 * Chat courses: a course taken as a conversation instead of step by step.
 * Reads courses and progress through TrackModule's exported services and adds
 * no second copy of either. Separate from the Ally guide (`src/guide`), which
 * it shares no code with.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([CourseChatThread, CourseChatMessage, Track]),
    TrackModule,
    PromptModule,
    LlmAgentModule,
  ],
  controllers: [CourseChatLearnerController, CourseChatAdminController],
  providers: [
    CourseChatService,
    CourseChatSettingsService,
    GlobalSettingsRepository,
  ],
})
export class CourseChatModule {}
