import { DebriefIntakeModule } from './debrief-intake.module';
import { LlmModule } from '../llm/llm.module';
import { Module } from '@nestjs/common';
import { AiChatModule } from '../ai-chat/ai-chat.module';
import { AuditModule } from '../audit/audit.module';
import { LlmUsageModule } from '../analytics/llm-usage.module';
import { AwsModule } from '../aws/aws.module';
import { ContextLibraryModule } from '../context-library/context-library.module';
import { ClChunk } from '../context-library/entity/cl-chunk.entity';
import { DebriefFrameworkService } from './service/debrief-framework.service';
import { DebriefGuidanceIndexService } from './service/debrief-guidance-index.service';
import { DebriefRoleplayOptionsController } from './controller/debrief-roleplay-options.controller';
import { NotificationModule } from '../notification/notification.module';
import { GuideCrisisResponse } from '../guide/entity/guide-crisis-response.entity';
import { GuideSignal } from '../guide/entity/guide-signal.entity';
import { GuideCrisisService } from '../guide/safety/guide-crisis.service';
import { ScenarioSessionChat } from '../learn/entity/scenario-session-chat.entity';
import { ScenarioSessionChatMessage } from '../learn/entity/scenario-session-chat-message.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentHarnessModule } from '../llm-agent/harness/agent-harness.module';
import { LearnModule } from '../learn/learn.module';
import { PromptModule } from '../prompt/prompt.module';
import { DebriefConsoleReleasesController } from './controller/debrief-console-releases.controller';
import { DebriefConsolePmAgentController } from './controller/debrief-console-pm-agent.controller';
import { DebriefConsoleReviewController } from './controller/debrief-console-review.controller';
import { DebriefConsoleSettingsController } from './controller/debrief-console-settings.controller';
import { DebriefConsoleTenantsController } from './controller/debrief-console-tenants.controller';
import { DebriefConsoleViewController } from './controller/debrief-console-view.controller';
import { DebriefChangesController } from './controller/debrief-changes.controller';
import { DebriefChangesService } from './service/debrief-changes.service';
import { DebriefScoreService } from './service/debrief-score.service';
import { DebriefSlackService } from './service/debrief-slack.service';
import { DebriefLearnerController } from './controller/debrief-learner.controller';
import { DebriefGatewayController } from './controller/debrief-gateway.controller';
import { DebriefReviewController } from './controller/debrief-review.controller';
import { DebriefSchedulesController } from './controller/debrief-schedules.controller';
import { DebriefScheduleService } from './service/debrief-schedule.service';
import { DebriefReview } from './entity/debrief-review.entity';
import { DebriefLanguageJudgment } from './entity/debrief-language-judgment.entity';
import { DebriefLanguageJudgeService } from './service/debrief-language-judge.service';
import { JudgeAttemptRepository } from '../analytics/repository/judge-attempt.repository';
import { DebriefReviewComment } from './entity/debrief-review-comment.entity';
import { DebriefLearnerFeatureAccess } from './entity/debrief-learner-feature-access.entity';
import { DebriefLearnerFeaturesService } from './service/debrief-learner-features.service';
import { DebriefLearnerCommentsService } from './service/debrief-learner-comments.service';
import { DebriefReviewService } from './service/debrief-review.service';
import { DebriefFeedback } from './entity/debrief-feedback.entity';
import { DebriefRun } from './entity/debrief-run.entity';
import { DebriefRunLog } from './entity/debrief-run-log.entity';
import { DebriefProgressResult } from './entity/debrief-progress-result.entity';
import { DebriefAgentService } from './service/debrief-agent.service';
import { AskAllyClient } from './service/ask-ally.client';
import { DebriefConsoleService } from './service/debrief-console.service';
import { DebriefContextRepository } from './service/debrief-context.repository';
import { DebriefFeedbackService } from './service/debrief-feedback.service';
import { DebriefAggregatesService } from './service/debrief-aggregates.service';
import { DebriefGatewayService } from './service/debrief-gateway.service';
import { DebriefGraphClient } from './service/debrief-graph.client';
import { DebriefRunTokenService } from './service/debrief-run-token.service';
import { DebriefPmAgentService } from './service/debrief-pm-agent.service';
import { DebriefPmAgentRunService } from './service/debrief-pm-agent-run.service';
import { DebriefBuilderRequesterService } from './service/debrief-builder-requester.service';
import { DebriefPmAgentToolsService } from './service/debrief-pm-agent-tools.service';
import { DebriefNotifier } from './service/debrief-notifier.service';
import { DebriefNightlyService } from './service/debrief-nightly.service';
import { DebriefRunLogRetentionService } from './service/debrief-run-log-retention.service';
import { DebriefRoleplayDriftService } from './service/debrief-roleplay-drift.service';
import { DebriefPracticeService } from './service/debrief-practice.service';
import { DebriefAudioService } from './service/debrief-audio.service';
import { DebriefReplyService } from './service/debrief-reply.service';
import { DebriefPublishService } from './service/debrief-publish.service';
import { DebriefSettingsService } from './service/debrief-settings.service';
import { DebriefClinicalListsService } from './service/debrief-clinical-lists.service';
import { DebriefBaselineService } from './service/debrief-baseline.service';
import { DebriefReportingService } from './service/debrief-reporting.service';
import { DebriefTrialsService } from './service/debrief-trials.service';
import { DebriefAgreementService } from './service/debrief-agreement.service';
import { DebriefReviewAnswer } from './entity/debrief-review-answer.entity';
import { DebriefAgreementSample } from './entity/debrief-agreement-sample.entity';
import { DebriefAutonomyService } from './service/debrief-autonomy.service';
import { DebriefReleasesService } from './service/debrief-releases.service';
import { DebriefPmReportsService } from './service/debrief-pm-reports.service';
import { DebriefConsoleViewService } from './service/debrief-console-view.service';
import { DebriefOwnerSettings } from './entity/debrief-owner-settings.entity';
import { DebriefProbeResult } from './entity/debrief-probe-result.entity';
import { DebriefLearnerEvent } from './entity/debrief-learner-event.entity';
import { DebriefLearnerEventsService } from './service/debrief-learner-events.service';
import { DebriefGuidanceMetricsService } from './service/debrief-guidance-metrics.service';
import { DebriefMetricsService } from './service/debrief-metrics.service';
import { DebriefConsoleAuditInterceptor } from './interceptor/debrief-console-audit.interceptor';
import { DebriefRunJudgeService } from './service/debrief-run-judge.service';
import { DebriefRunLogsService } from './service/debrief-run-logs.service';
import { DebriefRunnerService } from './service/debrief-runner.service';
import { DebriefTestSetsService } from './service/debrief-test-sets.service';

import { DebriefAgentsConfigController } from './controller/debrief-agents-config.controller';
import { DebriefAgentsConfigService } from './service/debrief-agents-config.service';
import { DebriefAdvisorsController } from './controller/debrief-advisors.controller';
import { DebriefAdvisorsService } from './service/debrief-advisors.service';

import { DebriefPmMessage } from './entity/debrief-pm-message.entity';
import { DebriefChangeHold } from './entity/debrief-change-hold.entity';
import { DebriefPmConversationService } from './service/debrief-pm-conversation.service';
import { DebriefChangeHoldsService } from './service/debrief-change-holds.service';
import { DebriefFlagAnswerService } from './service/debrief-flag-answer.service';

/**
 * The Debrief agent and its PM agent (plan: ally-debriefs-plan.md). Runs on
 * the agent harness's releases and learning tables. A debrief run is a graph
 * in ally-ai (docs/debrief-harness/CONTRACT.md): `DebriefRunnerService`
 * prepares and applies, and the graph calls back the gateway tools at
 * `POST /api/v1/internal/debrief/tools/:name` (`DebriefGatewayController`),
 * authenticated by a per-run token, never a user's JWT.
 */
@Module({
  imports: [
    // The entry point outside sources send a session's input through (a Roleplay Lab call).
    DebriefIntakeModule,
    TypeOrmModule.forFeature([
      DebriefRun,
      // The Agent logs: every agent's exact input and full reply, per run.
      DebriefRunLog,
      // Learner progress: each run's progress reading after the vetoes.
      DebriefProgressResult,
      DebriefFeedback,
      // V2_AUTONOMY: the one PM agent conversation, and per-language pins and pauses.
      DebriefPmMessage,
      DebriefChangeHold,
      DebriefOwnerSettings,
      DebriefProbeResult,
      DebriefLearnerEvent,
      // Expert review (spec Part B): verdicts and comments.
      DebriefReview,
      // The language check on each debrief's own text (findings only).
      DebriefLanguageJudgment,
      DebriefReviewComment,
      DebriefLearnerFeatureAccess,
      DebriefReviewAnswer,
      DebriefAgreementSample,
      // Ask Ally writes to the same thread today's debrief chat uses.
      ScenarioSessionChat,
      ScenarioSessionChatMessage,
      // The Guide's approved crisis copy, for a learner in crisis in Ask Ally.
      GuideCrisisResponse,
      GuideSignal,
      // The Context Library entries that hold skill frameworks.
      ClChunk,
    ]),
    AiChatModule,
    // v9 FR-38: every Debrief Console view writes an audit event.
    AuditModule,
    AwsModule,
    // The LLM catalog: a release's models must be active there.
    LlmModule,
    LlmUsageModule,
    // Debrief Guidance: the guidance lookup's collection, its audience rules and its log.
    ContextLibraryModule,
    // The bell and phone pushes: "your debrief is ready", "Ally updated it".
    NotificationModule,
    AgentHarnessModule,
    PromptModule,
    // "Practise this next" reads the learner's roleplays as their list does.
    LearnModule,
  ],
  controllers: [
    // The Console API (v1/debriefs/console), split by area; one route table (debrief-console-routes.spec.ts).
    DebriefConsoleViewController,
    DebriefConsoleReviewController,
    DebriefConsoleSettingsController,
    DebriefConsoleTenantsController,
    DebriefConsolePmAgentController,
    DebriefConsoleReleasesController,
    // Simulation Studio: whether the new Debrief is on for a roleplay (its risk-cue question shows only then).
    DebriefRoleplayOptionsController,
    // Debrief v2: Home, Changes (Undo now, Stop now) and the cumulative score.
    DebriefChangesController,
    DebriefLearnerController,
    // The gateway tools ally-ai's debrief graph and Ask Ally call back (run token only).
    DebriefGatewayController,
    // Expert review: the queue, the review screen, comments and verdicts.
    DebriefReviewController,
    // Settings › Schedules: engineering only (the debrief_schedules toggle).
    DebriefSchedulesController,
    // User Management › Clinical advisors (gated like Ally admins).
    DebriefAdvisorsController,
    DebriefAgentsConfigController,
  ],
  providers: [
    DebriefAdvisorsService,
    DebriefAgentsConfigService,
    // Spec DEBRIEF_ACROSS_ROLEPLAYS: the skill framework a learner's organisation can read.
    DebriefFrameworkService,
    DebriefGuidanceIndexService,
    // Debrief v2: the cumulative score, Changes and the watch, Slack posts.
    DebriefScoreService,
    DebriefChangesService,
    DebriefSlackService,
    // Ask Ally's agent in ally-ai (CONTRACT.md §5).
    AskAllyClient,
    DebriefContextRepository,
    DebriefGraphClient,
    DebriefRunTokenService,
    DebriefGatewayService,
    DebriefAggregatesService,
    DebriefRunnerService,
    DebriefRunJudgeService,
    DebriefLanguageJudgeService,
    JudgeAttemptRepository,
    DebriefRunLogsService,
    DebriefAgentService,
    DebriefTestSetsService,
    DebriefPmAgentService,
    // The PM agent Deep Agent's runs (ally-ai) and its gateway tools.
    DebriefPmAgentRunService,
    DebriefPmAgentToolsService,
    // V2_AUTONOMY C1–C3: the PM agent conversation and its gateway tools.
    DebriefPmConversationService,
    // V2_AUTONOMY A9 and C2: language pins the runner honours, paused kinds of change.
    DebriefChangeHoldsService,
    // V2_AUTONOMY F1: the Debrief agent answers every learner flag.
    DebriefFlagAnswerService,
    // "Hand to Builder": the PM agent answers Builder's interview (R2-20).
    DebriefBuilderRequesterService,
    DebriefConsoleService,
    DebriefFeedbackService,
    DebriefLearnerFeaturesService,
    DebriefLearnerCommentsService,
    DebriefPracticeService,
    DebriefReplyService,
    DebriefPublishService,
    DebriefSettingsService,
    // Settings › Clinical lists: the words behind three checks.
    DebriefClinicalListsService,
    DebriefBaselineService,
    DebriefReportingService,
    DebriefTrialsService,
    // What the PM agent may do alone, per kind and step (PRD §12).
    DebriefAutonomyService,
    // Judge agreement from the advisor's yes/no answers: the canary's κ gate, the weekly sample.
    DebriefAgreementService,
    // Releases that have been live, release notes, proposed changes' drafts.
    DebriefReleasesService,
    // PM agent › Reports: weekly reports, monthly reviews and what changed (R2-25).
    DebriefPmReportsService,
    // The redesigned console's read models: sessions, session view, attention.
    DebriefConsoleViewService,
    DebriefLearnerEventsService,
    DebriefMetricsService,
    DebriefGuidanceMetricsService,
    DebriefConsoleAuditInterceptor,
    DebriefAudioService,
    DebriefNotifier,
    DebriefNightlyService,
    DebriefRunLogRetentionService,
    DebriefRoleplayDriftService,
    DebriefReviewService,
    GuideCrisisService,
    // Runs the debrief / PM agent jobs when their stored schedule says.
    DebriefScheduleService,
  ],
  // DebriefReviewService: `linkIdea` for the PM agent's idea.propose.
  exports: [DebriefAgentService, DebriefReviewService, DebriefIntakeModule],
})
export class DebriefModule {}
