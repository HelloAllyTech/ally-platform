import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from 'src/auth/auth.module';
import { AwsModule } from 'src/aws/aws.module';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { CaseModule } from 'src/case/case.module';
import { ContextLibraryModule } from 'src/context-library/context-library.module';
import { ImageGenerationModule } from 'src/image-generation/image-generation.module';
import { LearnModule } from 'src/learn/learn.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { ScenarioCharacterModule } from 'src/scenario-character/scenario-character.module';
import { TrackModule } from 'src/track/track.module';
import { CourseCopilotController } from './controller/course-copilot.controller';
import { AgentBuilderCharacterController } from './controller/agent-builder-character.controller';
import { AgentBuilderRevisionService } from './service/agent-builder-revision.service';
import { CourseCopilotEvent } from './entity/course-copilot-event.entity';
import { CourseCopilotSource } from './entity/course-copilot-source.entity';
import { CourseCopilotSourcesService } from './service/course-copilot-sources.service';
import { CourseCopilotJob } from './entity/course-copilot-job.entity';
import { CourseCopilotMessage } from './entity/course-copilot-message.entity';
import { CourseCopilotSession } from './entity/course-copilot-session.entity';
import { CourseCopilotGateway } from './gateway/course-copilot.gateway';
import {
  CourseCopilotEventRepository,
  CourseCopilotJobRepository,
  CourseCopilotMessageRepository,
  CourseCopilotSessionRepository,
} from './repository/course-copilot.repository';
import { CourseCopilotAnalyticsService } from './service/course-copilot-analytics.service';
import { CourseCopilotBlueprintService } from './service/course-copilot-blueprint.service';
import { CourseCopilotBriefService } from './service/course-copilot-brief.service';
import { CourseCopilotBuildService } from './service/course-copilot-build.service';
import { CourseCopilotCostService } from './service/course-copilot-cost.service';
import { CourseCopilotEditToolsService } from './service/course-copilot-edit-tools.service';
import { CourseCopilotEventService } from './service/course-copilot-event.service';
import { CourseCopilotJobExecutorService } from './service/course-copilot-job-executor.service';
import { CourseCopilotLandingPageService } from './service/course-copilot-landing-page.service';
import { CourseCopilotAllyNotesService } from './service/course-copilot-ally-notes.service';
import { AllyNotesSpecialist } from './service/specialists/ally-notes.specialist';
import { CourseCopilotLibraryService } from './service/course-copilot-library.service';
import { CourseCopilotLearnerProfileService } from './service/course-copilot-learner-profile.service';
import { CourseCopilotExampleCourseService } from './service/course-copilot-example-course.service';
import { CourseCopilotDesignGuidanceService } from './service/course-copilot-design-guidance.service';
import { CourseCopilotLearnerResultsService } from './service/course-copilot-learner-results.service';
import { CourseCopilotMediaService } from './service/course-copilot-media.service';
import { CourseCopilotOrchestratorService } from './service/course-copilot-orchestrator.service';
import { CourseCopilotSchedulerRegistrationService } from './service/course-copilot-scheduler-registration.service';
import { CourseCopilotSessionService } from './service/course-copilot-session.service';
import { CourseCopilotStructureService } from './service/course-copilot-structure.service';
import { CourseCopilotToolsService } from './service/course-copilot-tools.service';
import { AnnotationSpecialist } from './service/specialists/annotation.specialist';
import { ScenarioQuizSpecialist } from './service/specialists/scenario-quiz.specialist';
import { BucketSortSpecialist } from './service/specialists/bucket-sort.specialist';
import { ArticleSpecialist } from './service/specialists/article.specialist';
import { BlueprintPlannerSpecialist } from './service/specialists/blueprint-planner.specialist';
import { CourseMetaSpecialist } from './service/specialists/course-meta.specialist';
import { CourseReviewSpecialist } from './service/specialists/course-review.specialist';
import { BlueprintCriticSpecialist } from './service/specialists/blueprint-critic.specialist';
import { CourseAnalystSpecialist } from './service/specialists/course-analyst.specialist';
import { CoursePilotAnalystService } from './service/course-pilot-analyst.service';
import { AnswerKeyCheckSpecialist } from './service/specialists/answer-key-check.specialist';
import { ResearcherSpecialist } from './service/specialists/researcher.specialist';
import { ImagePromptSpecialist } from './service/specialists/image-prompt.specialist';
import { JournalSpecialist } from './service/specialists/journal.specialist';
import { LandingPageSpecialist } from './service/specialists/landing-page.specialist';
import { QuizSpecialist } from './service/specialists/quiz.specialist';
import { RoleplayBriefSpecialist } from './service/specialists/roleplay-brief.specialist';
import { RoleplayFitCheckSpecialist } from './service/specialists/roleplay-fit-check.specialist';
import { RoleplayPlanCriticSpecialist } from './service/specialists/roleplay-plan-critic.specialist';
import { SpecialistLlmService } from './service/specialists/specialist-llm.service';
import { RoleplayInterviewSession } from './entity/roleplay-interview-session.entity';
import { RoleplayInterviewMessage } from './entity/roleplay-interview-message.entity';
import { RoleplayInterviewController } from './roleplay-interview/controller/roleplay-interview.controller';
import {
  RoleplayInterviewMessageRepository,
  RoleplayInterviewSessionRepository,
} from './roleplay-interview/repository/roleplay-interview.repository';
import { RoleplayInterviewSessionService } from './roleplay-interview/service/roleplay-interview-session.service';
import { RoleplayStagesReportService } from './roleplay-interview/service/roleplay-stages-report.service';
import { RoleplayInterviewCharacterService } from './roleplay-interview/service/roleplay-interview-character.service';
import { RoleplayInterviewToolsService } from './roleplay-interview/service/roleplay-interview-tools.service';
import { RoleplayInterviewOrchestratorService } from './roleplay-interview/service/roleplay-interview-orchestrator.service';

/**
 * Course Copilot — see docs/course-copilot.md.
 *
 * A leaf module: it reads and writes courses, roleplays and cases through
 * their owners' own services (exported for it), and nothing imports it back,
 * so it adds no edge to the existing module cycles.
 */
import { CoursePilotStagesReportService } from './service/course-pilot-stages-report.service';
import { CourseCopilotMetricsService } from './service/course-copilot-metrics.service';
@Module({
  imports: [
    TypeOrmModule.forFeature([
      CourseCopilotSession,
      CourseCopilotMessage,
      CourseCopilotJob,
      CourseCopilotEvent,
      CourseCopilotSource,
      // Studio's Agent Builder Copilot chat (roleplay-interview/).
      RoleplayInterviewSession,
      RoleplayInterviewMessage,
    ]),
    // WebSocketAuthMiddleware for the /course-copilot gateway.
    AuthModule,
    AwsModule,
    CaseModule,
    // design_guidance_* on Learning Design, search_library on the Content Catalogue, and the
    // citation check on the blueprint.
    ContextLibraryModule,
    ImageGenerationModule,
    LearnModule,
    LlmAgentModule,
    LlmUsageModule,
    PromptModule,
    ScenarioCharacterModule,
    TrackModule,
  ],
  controllers: [
    CourseCopilotController,
    AgentBuilderCharacterController,
    RoleplayInterviewController,
  ],
  providers: [
    CourseCopilotSessionRepository,
    CourseCopilotMessageRepository,
    CourseCopilotJobRepository,
    CourseCopilotEventRepository,
    CourseCopilotEventService,
    CourseCopilotAnalyticsService,
    CourseCopilotGateway,
    CourseCopilotBriefService,
    CourseCopilotLibraryService,
    CourseCopilotLearnerProfileService,
    CourseCopilotExampleCourseService,
    CourseCopilotDesignGuidanceService,
    CourseCopilotLearnerResultsService,
    CourseCopilotCostService,
    CourseCopilotStructureService,
    CourseCopilotSessionService,
    CourseCopilotMediaService,
    CourseCopilotBlueprintService,
    CoursePilotStagesReportService,
    CourseCopilotMetricsService,
    CourseCopilotJobExecutorService,
    CourseCopilotSourcesService,
    CourseCopilotBuildService,
    CourseCopilotEditToolsService,
    CourseCopilotToolsService,
    CourseCopilotOrchestratorService,
    CourseCopilotSchedulerRegistrationService,
    CourseCopilotLandingPageService,
    CourseCopilotAllyNotesService,
    SpecialistLlmService,
    BlueprintPlannerSpecialist,
    BlueprintCriticSpecialist,
    CourseAnalystSpecialist,
    CoursePilotAnalystService,
    AnswerKeyCheckSpecialist,
    ResearcherSpecialist,
    ArticleSpecialist,
    QuizSpecialist,
    JournalSpecialist,
    AnnotationSpecialist,
    ScenarioQuizSpecialist,
    BucketSortSpecialist,
    CourseMetaSpecialist,
    CourseReviewSpecialist,
    ImagePromptSpecialist,
    RoleplayBriefSpecialist,
    RoleplayFitCheckSpecialist,
    RoleplayPlanCriticSpecialist,
    AgentBuilderRevisionService,
    LandingPageSpecialist,
    AllyNotesSpecialist,
    RoleplayInterviewSessionRepository,
    RoleplayInterviewMessageRepository,
    RoleplayInterviewSessionService,
    RoleplayStagesReportService,
    RoleplayInterviewCharacterService,
    RoleplayInterviewToolsService,
    RoleplayInterviewOrchestratorService,
  ],
})
export class CourseCopilotModule {}
