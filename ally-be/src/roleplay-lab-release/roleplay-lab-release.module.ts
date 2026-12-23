import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AwsModule } from 'src/aws/aws.module';
import { CohortModule } from 'src/cohort/cohort.module';
import { DebriefIntakeModule } from 'src/debrief/debrief-intake.module';
import { ScenarioCohortRestriction } from 'src/cohort/entity/scenario-cohort-restriction.entity';
import { TenantCohort } from 'src/cohort/entity/tenant-cohort.entity';
import { ScenarioSessions } from 'src/learn/entity/scenario-sessions.entity';
import { ScenarioTenants } from 'src/learn/entity/scenario-tenants.entity';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { Competency } from 'src/learn/entity/competency.entity';
import { LearnModule } from 'src/learn/learn.module';
import { LiveKitModule } from 'src/livekit/livekit.module';
import { RoleplayLabRun } from 'src/roleplay-lab/entity/roleplay-lab-run.entity';
import { RoleplayLabModule } from 'src/roleplay-lab/roleplay-lab.module';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { User } from 'src/user/entity/user.entity';
import { LabRoleplayLearnController } from './controller/lab-roleplay-learn.controller';
import { LabRoleplayStudioController } from './controller/lab-roleplay-studio.controller';
import { RoleplayLabReleaseController } from './controller/roleplay-lab-release.controller';
import { RoleplayLabReleaseAudience } from './entity/roleplay-lab-release-audience.entity';
import { RoleplayLabReleaseEvent } from './entity/roleplay-lab-release-event.entity';
import { RoleplayLabRelease } from './entity/roleplay-lab-release.entity';
import { RoleplayLabSignoff } from './entity/roleplay-lab-signoff.entity';
import { RoleplayLabReleaseCoreModule } from './roleplay-lab-release-core.module';
import { RoleplayLabConvertService } from './service/roleplay-lab-convert.service';
import { RoleplayLabCounselorService } from './service/roleplay-lab-counselor.service';
import { RoleplayLabCoverService } from './service/roleplay-lab-cover.service';
import { RoleplayLabReleaseService } from './service/roleplay-lab-release.service';

/**
 * Releasing Roleplay Lab roleplays to organizations and counselors: staff send
 * them to organizations and pick groups (admin console), counselors play them
 * from Learn → Simulations, and each call is scored from its skills report and
 * kept as a Lab run (docs: the private repo's roleplay-lab/docs/roleplay-lab.md → Released to
 * counselors).
 */
@Module({
  imports: [
    RoleplayLabReleaseCoreModule,
    RoleplayLabModule,
    LearnModule,
    LiveKitModule,
    AwsModule,
    CohortModule,
    // The debrief engine's entry point, and nothing else of it (decision 1).
    DebriefIntakeModule,
    TypeOrmModule.forFeature([
      RoleplayLabRelease,
      RoleplayLabReleaseAudience,
      RoleplayLabReleaseEvent,
      RoleplayLabSignoff,
      RoleplayLabRun,
      Scenarios,
      Competency,
      ScenarioTenants,
      ScenarioSessions,
      ScenarioCohortRestriction,
      TenantCohort,
      Tenant,
      User,
    ]),
  ],
  controllers: [
    RoleplayLabReleaseController,
    LabRoleplayLearnController,
    LabRoleplayStudioController,
  ],
  providers: [
    RoleplayLabReleaseService,
    RoleplayLabCounselorService,
    RoleplayLabConvertService,
    RoleplayLabCoverService,
  ],
})
export class RoleplayLabReleaseModule {}
