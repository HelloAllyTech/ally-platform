import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TrackModule } from 'src/track/track.module';
import { ImageStudioModule } from 'src/image-studio/image-studio.module';
import { ContextLibraryModule } from 'src/context-library/context-library.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { RoleplayLabReleaseCoreModule } from 'src/roleplay-lab-release/roleplay-lab-release-core.module';
import { SpecialistLlmService } from 'src/course-copilot/service/specialists/specialist-llm.service';
import { AnswerKeyCheckSpecialist } from 'src/course-copilot/service/specialists/answer-key-check.specialist';
import { CourseReviewSpecialist } from 'src/course-copilot/service/specialists/course-review.specialist';
import { CourseLabBuild } from './entity/course-lab-build.entity';
import { CourseLabBuildController } from './controller/course-lab-build.controller';
import { CourseLabBuildService } from './service/course-lab-build.service';
import { CourseLabBuilderToolsService } from './service/course-lab-builder-tools.service';

/** Course Lab's Build tab: a build agent that writes a course file, checks it and loads a draft. */
@Module({
  imports: [
    TypeOrmModule.forFeature([CourseLabBuild]),
    TrackModule,
    ImageStudioModule,
    ContextLibraryModule,
    LlmAgentModule,
    LlmUsageModule,
    PromptModule,
    RoleplayLabReleaseCoreModule,
  ],
  controllers: [CourseLabBuildController],
  providers: [
    CourseLabBuildService,
    CourseLabBuilderToolsService,
    // Course Pilot's answer-key checker and reviewer, as the builder's tools
    // (plan: "Course Pilot as tools"). Plain classes over the shared prompt
    // and completion services, so the Course Pilot module is not pulled in.
    SpecialistLlmService,
    AnswerKeyCheckSpecialist,
    CourseReviewSpecialist,
  ],
})
export class CourseLabModule {}
