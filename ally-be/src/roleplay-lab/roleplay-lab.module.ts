import { Module } from '@nestjs/common';
import { AiModule } from 'src/ai/ai.module';
import { LiveKitModule } from 'src/livekit/livekit.module';
import { RoleplayLabController } from './controller/roleplay-lab.controller';
import { RoleplayLabService } from './service/roleplay-lab.service';

/** The admin Roleplay Lab (docs: ally-ai-learn/docs/roleplay-lab.md). */
@Module({
  imports: [AiModule, LiveKitModule],
  controllers: [RoleplayLabController],
  providers: [RoleplayLabService],
})
export class RoleplayLabModule {}
