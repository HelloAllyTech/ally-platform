import { ModelRouterModule } from './llm/router/model-router.module';
import { BillingModule } from './billing/billing.module';
import { Module, MiddlewareConsumer, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { PartnerSsoModule } from './partner-sso/partner-sso.module';
import { validationSchema } from './config/env.validation';
import authConfig from './config/auth.config';
import { AppConfigModule } from './config/config.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ChatModule } from './chat/chat.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { UserModule } from './user/user.module';
import { QueueModule } from './queue/queue.module';
import { AiModule } from './ai/ai.module';
import { CustomExceptionFilter } from './exception/custom.exception.filter';
import { APP_FILTER } from '@nestjs/core';
import { RedisModule } from './redis/redis.module';
import { AudioIngestModule } from './audio-ingest/audio-ingest.module';
import { BrokerModule } from './message-broker/broker.module';
import { NotificationModule } from './notification/notification.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { AnalyticsAgentModule } from './analytics-agent/analytics-agent.module';
import { PmAgentModule } from './pm-agent/pm-agent.module';
import { StrategyAgentModule } from './strategy-agent/strategy-agent.module';
import { ProductHubModule } from './product-hub/product-hub.module';
import { ProductManualAgentModule } from './product-manual/product-manual-agent.module';
import { ProductManualModule } from './product-manual/product-manual.module';
import { HandbookModule } from './handbook/handbook.module';
import { RoleplayLabModule } from './roleplay-lab/roleplay-lab.module';
import { AllyMcpModule } from './ally-mcp/ally-mcp.module';
import { RoleplayLabReleaseModule } from './roleplay-lab-release/roleplay-lab-release.module';
import { BugHunterApprovalsModule } from './bug-hunter-approvals/bug-hunter-approvals.module';
import { BuilderModule } from './builder/builder.module';
import { ContextLibraryModule } from './context-library/context-library.module';
import { CourseCopilotModule } from './course-copilot/course-copilot.module';
import { CourseLabModule } from './course-lab/course-lab.module';
import { CourseChatModule } from './course-chat/course-chat.module';
import { GuideModule } from './guide/guide.module';
import { DebriefModule } from './debrief/debrief.module';
import { GuideLearningModule } from './guide-learning/guide-learning.module';
import { ExecutionContextMiddleware } from './common/execution/execution-context.middleware';
import { TenantModule } from './tenant/tenant.module';
import { CommonModule } from './common/common.module';
import { SettingsModule } from './settings/settings.module';
import { ReferenceDocumentModule } from './reference-document/reference-document.module';
import { AudioModule } from './audio/audio.module';
import { LiveKitModule } from './livekit/livekit.module';
import { LearnModule } from './learn/learn.module';
import { SessionEventModule } from './session-event/session-event.module';
import { AuthorizationModule } from './authorization/authorization.module';
import { PlaceModule } from './place/place.module';
import { ScenarioPathModule } from './scenario-path/scenario-path.module';
import { LanguageModule } from './language/language.module';
import { ScenarioSessionReviewModule } from './scenario-session-review/scenario-session-review.module';
import { ScribeSessionReviewModule } from './scribe-session-review/scribe-session-review.module';
import { BadgeModule } from './badge/badge.module';
import { CommunityModule } from './community/community.module';
import { EmailLogModule } from './email-log/email-log.module';
import { EngagementReminderModule } from './engagement-reminder/engagement-reminder.module';
import { CourseReminderModule } from './course-reminder/course-reminder.module';
import { LearnerTourModule } from './learner-tour/learner-tour.module';
import { ScenarioCharacterModule } from './scenario-character/scenario-character.module';
import { PromptModule } from './prompt/prompt.module';
import { LlmModule } from './llm/llm.module';
import { ConversationalGuardrailsModule } from './conversational-guardrails/conversational-guardrails.module';
import { CaseModule } from './case/case.module';
import { TrackModule } from './track/track.module';
import { CourseDiscussionModule } from './course-discussion/course-discussion.module';
import { ProgressModule } from './progress/progress.module';
import { CohortModule } from './cohort/cohort.module';
import { ScenarioCoverImageLibraryModule } from './scenario-cover-image-library/scenario-cover-image-library.module';
import { ImageStudioModule } from './image-studio/image-studio.module';
import { ComfortAudioModule } from './comfort-audio/comfort-audio.module';
import { KnowledgeBaseModule } from './knowledge-base/knowledge-base.module';
import { WhatsAppModule } from './whatsapp/whatsapp.module';
import { BotPageModule } from './chatbot/bot-page/bot-page.module';
import { BotDraftModule } from './bot-draft/bot-draft.module';
import { AssistantCopilotModule } from './assistant-copilot/assistant-copilot.module';
import { ScenarioReportModule } from './scenario-report/scenario-report.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { AppVersionModule } from './app-version/app-version.module';
import { VoicePreviewModule } from './voice-preview/voice-preview.module';
import { LlmPreviewModule } from './llm-preview/llm-preview.module';
import { AuditModule } from './audit/audit.module';
import { CustomFieldsModule } from './custom-fields/custom-fields.module';
import { DynamicI18nModule } from './dynamic-i18n/dynamic-i18n.module';
import { TooltipModule } from './tooltip/tooltip.module';
import { DirectoryModule } from './directory/directory.module';
import { RoleplaySessionLogsModule } from './roleplay-session-logs/roleplay-session-logs.module';
import { BlogModule } from './blog/blog.module';
import { LandingPageModule } from './landing-page/landing-page.module';
import { LabModule } from './lab/lab.module';
import { SkillExperimentModule } from './skill-experiment/skill-experiment.module';
import { ProductOpportunitiesModule } from './product-opportunities/product-opportunities.module';
import { ProductRoadmapModule } from './product-roadmap/product-roadmap.module';
import { RoadmapPairsModule } from './product-roadmap/roadmap-pairs.module';
import { ProductPlanningModule } from './product-planning/product-planning.module';
import { LogsModule } from './logs/logs.module';
import { PostHogModule } from './posthog/posthog.module';
import { ChangelogModule } from './changelog/changelog.module';
import { CrmModule } from './crm/crm.module';
import { StaffTodoModule } from './staff-todo/staff-todo.module';
import { ProductUpdatesModule } from './product-updates/product-updates.module';
import { PublicRoadmapModule } from './public-roadmap/public-roadmap.module';
import { UxSignalsModule } from './ux-signals/ux-signals.module';
import { FoundationalSkillsModule } from './foundational-skills/foundational-skills.module';
import { MobileReleasesModule } from './mobile-releases/mobile-releases.module';
import { HelplineModule } from './helpline/helpline.module';
import { DebriefFeedbackModule } from './debrief-feedback/debrief-feedback.module';
// Last, on purpose: it imports BotDraftModule, ChatbotModule and AssistantCopilotModule, whose files
// reach the Learn modules' own import cycle. Loaded first, that cycle resolves in an order that
// leaves one of ScenarioReportModule's imports undefined; loaded after them it is already settled.
import { RecipeModule } from './llm/router/recipe/recipe.module';
// MESH5: a leaf like RecipeModule, loaded after the modules it imports for the same reason.
import { ShelfModule } from './shelf/shelf.module';

@Module({
  imports: [
    // MESH1: the model router's settings, route ticket and call log (global).
    ModelRouterModule,
    ConfigModule.forRoot({
      isGlobal: true,
      load: [authConfig],
      validationSchema,
    }),
    AppConfigModule,
    DatabaseModule,
    PostHogModule,
    AuthModule,
    PartnerSsoModule,
    ChatModule,
    HealthModule,
    EventEmitterModule.forRoot(),
    UserModule,
    QueueModule,
    AiModule,
    RedisModule,
    AudioIngestModule,
    BrokerModule,
    NotificationModule,
    RateLimitModule,
    AnalyticsModule,
    AnalyticsAgentModule,
    PmAgentModule,
    // The Strategy Agent (docs/strategy-agent/spec.md): Roadmap → Strategy, Dark behind its toggle.
    StrategyAgentModule,
    ProductHubModule,
    BugHunterApprovalsModule,
    BuilderModule,
    ContextLibraryModule,
    CourseCopilotModule,
    CourseLabModule,
    CourseChatModule,
    // The Ally guide (plans/ally-guide/plan.md) — off until its kill switch is on.
    GuideModule,
    DebriefModule,
    GuideLearningModule,
    TenantModule,
    CommonModule,
    SettingsModule,
    ReferenceDocumentModule,
    AudioModule,
    LearnModule,
    LiveKitModule,
    SessionEventModule,
    AuthorizationModule,
    PlaceModule,
    ScenarioPathModule,
    CaseModule,
    TrackModule,
    CourseDiscussionModule,
    CohortModule,
    LanguageModule,
    ScenarioSessionReviewModule,
    ScribeSessionReviewModule,
    BadgeModule,
    CommunityModule,
    EngagementReminderModule,
    CourseReminderModule,
    LearnerTourModule,
    ProgressModule,
    ScenarioCharacterModule,
    PromptModule,
    LlmModule,
    ConversationalGuardrailsModule,
    ScenarioCoverImageLibraryModule,
    ImageStudioModule,
    ComfortAudioModule,
    KnowledgeBaseModule,
    WhatsAppModule,
    BotPageModule,
    BotDraftModule,
    AssistantCopilotModule,
    // MESH3: each part's AI and cost, safety models and the dress rehearsal (MESH3-FX A).
    RecipeModule,
    ShelfModule,
    ScenarioReportModule,
    SchedulerModule,
    BillingModule,
    AppVersionModule,
    VoicePreviewModule,
    LlmPreviewModule,
    AuditModule,
    CustomFieldsModule,
    DynamicI18nModule,
    TooltipModule,
    DirectoryModule,
    RoleplaySessionLogsModule,
    BlogModule,
    LandingPageModule,
    LabModule,
    SkillExperimentModule,
    ProductOpportunitiesModule,
    ProductRoadmapModule,
    RoadmapPairsModule,
    ProductManualModule,
    HandbookModule,
    RoleplayLabModule,
    AllyMcpModule,
    RoleplayLabReleaseModule,
    ProductManualAgentModule,
    ProductPlanningModule,
    LogsModule,
    ChangelogModule,
    ProductUpdatesModule,
    CrmModule,
    StaffTodoModule,
    PublicRoadmapModule,
    UxSignalsModule,
    FoundationalSkillsModule,
    MobileReleasesModule,
    EmailLogModule,
    HelplineModule,
    DebriefFeedbackModule,
  ],
  controllers: [],
  providers: [
    {
      provide: APP_FILTER,
      useClass: CustomExceptionFilter,
    },
  ],
})
export class AppModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(ExecutionContextMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
