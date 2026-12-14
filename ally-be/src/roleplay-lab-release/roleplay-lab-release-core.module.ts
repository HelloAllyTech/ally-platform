import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from 'src/ai/ai.module';
import { RoleplayLabRelease } from './entity/roleplay-lab-release.entity';
import { RoleplayLabAvailabilityService } from './service/roleplay-lab-availability.service';

/**
 * The part of releasing Lab roleplays that LearnModule needs to list them:
 * whether each can be played now. Kept apart from RoleplayLabReleaseModule,
 * which imports LearnModule.
 */
@Module({
  imports: [
    forwardRef(() => AiModule),
    TypeOrmModule.forFeature([RoleplayLabRelease]),
  ],
  providers: [RoleplayLabAvailabilityService],
  exports: [RoleplayLabAvailabilityService],
})
export class RoleplayLabReleaseCoreModule {}
