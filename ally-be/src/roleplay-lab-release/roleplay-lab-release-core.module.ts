import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from 'src/ai/ai.module';
import { RoleplayLabRun } from 'src/roleplay-lab/entity/roleplay-lab-run.entity';
import { User } from 'src/user/entity/user.entity';
import { RoleplayLabRelease } from './entity/roleplay-lab-release.entity';
import { RoleplayLabSignoff } from './entity/roleplay-lab-signoff.entity';
import { RoleplayLabAvailabilityService } from './service/roleplay-lab-availability.service';

/**
 * The part of releasing Lab roleplays that LearnModule needs to list them:
 * whether each can be played now (its gate: test cases, standard checks, the
 * skill gap, budgets and staff sign-off). Kept apart from RoleplayLabReleaseModule,
 * which imports LearnModule.
 */
@Module({
  imports: [
    forwardRef(() => AiModule),
    TypeOrmModule.forFeature([
      RoleplayLabRelease,
      RoleplayLabSignoff,
      RoleplayLabRun,
      User,
    ]),
  ],
  providers: [RoleplayLabAvailabilityService],
  exports: [RoleplayLabAvailabilityService],
})
export class RoleplayLabReleaseCoreModule {}
