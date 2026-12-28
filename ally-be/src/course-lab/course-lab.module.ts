import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TrackModule } from 'src/track/track.module';
import { ImageStudioModule } from 'src/image-studio/image-studio.module';
import { ContextLibraryModule } from 'src/context-library/context-library.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { CourseLabBuild } from './entity/course-lab-build.entity';
import { CourseLabBuildController } from './controller/course-lab-build.controller';
import { CourseLabBuildService } from './service/course-lab-build.service';
import { CourseLabBuilderToolsService } from './service/course-lab-builder-tools.service';

/** Course Lab's Build tab: a build agent that writes a course file and loads a draft. */
@Module({
  imports: [
    TypeOrmModule.forFeature([CourseLabBuild]),
    TrackModule,
    ImageStudioModule,
    ContextLibraryModule,
    LlmAgentModule,
    LlmUsageModule,
    PromptModule,
  ],
  controllers: [CourseLabBuildController],
  providers: [CourseLabBuildService, CourseLabBuilderToolsService],
})
export class CourseLabModule {}
