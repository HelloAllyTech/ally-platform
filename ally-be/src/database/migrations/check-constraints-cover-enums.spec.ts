import { readdirSync, readFileSync } from 'fs';
import {
  ItemLinkSource,
  ItemLinkState,
  ItemReleaseState,
} from '../../product-opportunities/enum/item-release.enum';
import {
  ReleasePolicyBreakerEvent,
  ReleasePolicyComparison,
  ReleasePolicyDecision,
  ReleasePolicyLogKind,
  ReleasePolicyMode,
  ReleasePolicyOrigin,
  ReleasePolicyOutcome,
} from '../../product-opportunities/enum/release-policy.enum';
import { RELEASE_POLICY_SERVICES } from '../../product-opportunities/constants/release-policy.constants';
import {
  NO_RELEASE_SERVICE,
  RELEASE_SERVICE_KEYS,
} from '../../release/constants/release-services.constants';
import {
  DebriefFeedbackKind,
  DebriefFeedbackStatus,
  DebriefFlagReason,
  DebriefRunArm,
  DebriefRunLogKind,
  DebriefRunMode,
  DebriefRunStatus,
} from '../../debrief/enum/debrief-run.enum';
import {
  DebriefCommentAnchor,
  DebriefCommentStatus,
  DebriefCommentTag,
  DebriefReviewVerdict,
  DebriefAgreementMeasure,
} from '../../debrief/enum/debrief-review.enum';
import { join } from 'path';
import {
  BillingModelType,
  BillingStatus,
  CostAlertKind,
  CounterSubject,
  PriceUnit,
  SeatCycle,
  SeatKind,
  SeatStatus,
  SubscriptionStatus,
  UsageChannel,
  UsageKind,
  WhatsAppRateCategory,
} from '../../billing/enum/billing.enum';
import { TokenGrantStatus } from '../../billing/entity/token-grant.entity';
import { STAFF_TODO_STATUSES } from '../../staff-todo/entity/staff-todo.entity';
import {
  ConversationChannel,
  ConversationMessageRole,
  ConversationStatus,
} from '../../chatbot/enum/conversation.enum';
import { ToolRunStatus } from '../../chatbot/entity/tool-run.entity';
import {
  ListConstraintKind,
  ListFieldType,
  RecordEventOp,
  RecordLinkTargetKind,
} from '../../chatbot/enum/list.enum';
import { NEEDS_PERSON_REASONS } from '../../chatbot/handover/handover';
import {
  BotPageAccess,
  BotPageAccessKind,
  BotPageStatus,
} from '../../chatbot/enum/bot-page.enum';
import {
  BotDraftStatus,
  BotDraftStep,
  PurposeId,
  SafetyPackId,
} from '../../bot-draft/enum/bot-draft.enum';
import { OUTBOUND_PURPOSES } from '../../whatsapp/outbound/outbound.types';
import { SESSION_RESULT_METRICS } from '../../chatbot/sessions/session-results.service';
import {
  ClBulkUploadStatus,
  ClChunkConfidence,
  ClChunkOrigin,
  ClChunkStatus,
  ClEmbeddingStatus,
  ClRelationOrigin,
  ClRelationType,
  ClSegmentRunStatus,
  ClSegmentStatus,
  ClSourceKind,
  ClSourceStatus,
  ClUsageType,
  ClJudgmentSplit,
  ClLoop,
  ClLoopActionType,
  ClGapKind,
  ClRolloutCorpus,
  ClRolloutStatus,
  ClRolloutStepKind,
} from '../../context-library/enum/context-library.enum';
import {
  BuilderEventType,
  BuilderExemplarOutcome,
  BuilderMessageRole,
  BuilderMilestoneStatus,
  BuilderNotificationKind,
  BuilderPrdVersionAuthor,
  BuilderPrFeedbackKind,
  BuilderPrFeedbackStatus,
  BuilderRunMode,
  BuilderRunStatus,
  BuilderSessionKind,
  BuilderSessionStatus,
  BuilderSessionVisibility,
  BuilderStage,
} from '../../builder/enum/builder.enum';
import {
  PlanEventKind,
  PlanNotificationKind,
  PlanStage,
  RoadmapNotificationKind,
  RoadmapWatchLevel,
} from '../../product-planning/enum/product-planning.enum';
import {
  CourseCopilotEventType,
  CourseCopilotJobKind,
  CourseCopilotJobStatus,
  CourseCopilotMessageRole,
  CourseCopilotMode,
  CourseCopilotSessionStatus,
} from '../../course-copilot/enum/course-copilot.enum';
import {
  BugHuntLookupKind,
  BugHuntPhase,
} from '../../bug-hunter/enum/bug-hunt-telemetry.enum';
import { BugHunterEvalPromptKind } from '../../bug-hunter/enum/bug-hunter-eval.enum';
import { BugHuntTrigger } from '../../bug-hunter/enum/bug-hunt-run.enum';
import {
  UPDATE_AUDIENCES,
  UPDATE_KINDS,
} from '../../product-updates/constants/product-update.constants';
import { ProductUpdateSourceStatus } from '../../product-updates/entity/product-update-source.entity';
import {
  ROADMAP_CATEGORIES,
  ROADMAP_STAGES,
} from '../../public-roadmap/constants/public-roadmap.constants';
import {
  RoadmapOpportunitySource,
  RoadmapReviewState,
} from '../../product-opportunities/enum/roadmap-opportunity.enum';
import {
  FhsAssessmentStatus,
  FhsBenchmarkStatus,
} from '../../foundational-skills/enum/foundational-skills.enum';
import { FeedbackSkillLinkStatus } from '../../foundational-skills/enum/feedback-skill-link.enum';
import { SelfAssessmentTrigger } from '../../foundational-skills/enum/self-assessment.enum';
import {
  JudgeAttemptFamily,
  JudgeAttemptOutcome,
} from '../../analytics/constants/judge-scheduling.constants';
import {
  HelplineChannel,
  HelplineChatEventType,
  HelplineChatStatus,
  HelplineEndedReason,
  HelplineKeywordMatchType,
  HelplineMessageType,
  HelplineQaStatus,
  HelplineRiskFlagLevel,
  HelplineRiskLevel,
  HelplineRiskOutcome,
  HelplineRiskSource,
  HelplineRiskSubject,
  HelplineSenderRole,
  HelplineSummaryKind,
} from '../../helpline/constants/helpline.constants';
import {
  AgentLessonAuditAction,
  AgentLessonScope,
  AgentLessonStatus,
  AgentShadowStatus,
  AgentSyntheticRunStatus,
  AGENT_LESSON_KINDS,
} from '../../llm-agent/harness/enum/learning.enum';
import {
  AgentChannel,
  AgentConfigLayer,
  AgentReleaseAuditAction,
  AgentReleaseAuthorKind,
  AgentReleaseStatus,
  AgentTurnStatus,
  AgentTurnTrigger,
} from '../../llm-agent/harness/enum/harness.enum';
import {
  GuideAppointmentPurpose,
  GuideAppointmentStatus,
  GuideCardKind,
  GuideCardPresentation,
  GuideCardState,
  GuideCrisisScope,
  GuideMemoryKind,
  GuideMemoryStatus,
  GuideMessageKind,
  GuideMessageRole,
  GuideMode,
  GuideNotebookKind,
  GuideThreadStatus,
  GuideTone,
  GuideTriggerStatus,
  TrackEntrySource,
} from '../../guide/enum/guide.enum';
import {
  SkillExperimentEventType,
  SkillExperimentPauseReason,
  SkillExperimentStatus,
  SkillObservationStatus,
  SkillVariantStatus,
} from '../../skill-experiment/enum/skill-experiment.enum';
import {
  AgentEvalCaseSource,
  AgentEvalCaseStatus,
  AgentEvalRunKind,
  AgentEvalRunStatus,
  AgentEvalSuiteKind,
  AgentEvaluationSample,
  AgentEvaluationStatus,
  AgentReviewReason,
  AgentReviewStatus,
} from '../../llm-agent/harness/enum/eval.enum';

/**
 * Every value a TypeScript enum can produce must be a value its column's CHECK
 * constraint accepts.
 *
 * This gap bit the same feature twice in two days. `BuilderStage.REVIEWING` was
 * added and `CHK_builder_sessions_stage` was extended — that one was caught
 * before shipping. `BuilderRunMode.REVIEW` was added and
 * `CHK_builder_build_runs_mode` was not, so every review run failed at the
 * INSERT in production with "violates check constraint", and because the
 * dispatch stamps its bookkeeping first, two pull requests were marked reviewed
 * for reviews that never ran.
 *
 * Nothing else could catch it. The enum compiles, the entity compiles, the
 * service unit tests mock the repository, and the module-compile guard resolves
 * the DI graph without touching a database. The constraint only speaks when a
 * real row reaches real Postgres.
 *
 * So this reads the migrations as text and compares the last definition of each
 * constraint against the enum it guards. Text rather than a live database
 * because it has to run in the same suite as everything else, with no
 * container — and the failure mode it prevents is a value missing from a
 * literal list, which is exactly what text can see.
 */
describe('CHECK constraints cover their enums', () => {
  const dir = __dirname;
  /**
   * Only the `up()` half of each migration. A `down()` deliberately restores
   * the NARROWER list it is reverting to, and those definitions sit later in
   * the file — so scanning whole files finds a rollback's constraint and
   * reports every newer enum value as missing. That is what this test did on
   * its first run, and it is a fair warning about reading migrations as text.
   */
  const sql = readdirSync(dir)
    .filter((file) => /^\d+-.*\.ts$/.test(file))
    .sort()
    .map(
      (file) =>
        readFileSync(join(dir, file), 'utf8').split(/public async down/)[0],
    )
    .join('\n');

  /**
   * The last `CONSTRAINT <name> CHECK (... IN ('a','b'))` in migration order —
   * later migrations redefine a constraint, and only the final one is what
   * production actually holds.
   *
   * Both spellings, because half of these constraints have only ever been
   * written one way: `builder_sessions.status`, `builder_messages.role` and
   * `builder_build_runs.status` are declared inline inside their CREATE TABLE
   * and never re-added. Matching `ADD CONSTRAINT` alone found nothing for
   * them, which is why the list above could not have been completed without
   * this — and a constraint this test cannot find throws rather than passing
   * quietly.
   *
   * `(?<!DROP )` keeps a `DROP CONSTRAINT IF EXISTS` line from being read as a
   * definition and lazily borrowing the value list of whatever follows it.
   */
  const allowedValues = (constraint: string): string[] => {
    const pattern = new RegExp(
      `(?<!DROP )CONSTRAINT "${constraint}"[\\s\\S]{0,600}?IN \\(([^)]*)\\)`,
      'g',
    );
    const matches = [...sql.matchAll(pattern)];
    if (!matches.length) {
      throw new Error(
        `No migration defines ${constraint}. If the constraint was renamed, ` +
          `update this test — it is the only thing checking the enum against it.`,
      );
    }
    return [...matches[matches.length - 1][1].matchAll(/'([^']+)'/g)].map(
      (m) => m[1],
    );
  };

  /**
   * Every enum-backed column in this module, not just the ones that had already
   * bitten. The first version of this test listed two, and the third failure of
   * the week — `builder_pr_feedback.kind` — was in the pair it did not list. A
   * guard that covers the bugs you have already had is not a guard.
   *
   * It said that and then listed four of the eighteen, which let the same class
   * through three more times: `budget_hold` and `model_escalated` were never
   * added to the events' type CHECK, and `REVIEWING` never reached the events'
   * stage CHECK although the sessions' one was extended in the same migration.
   * The raise-budget dialog 500'd on every submission for as long as the first
   * of those was missing. So the list is now EVERY `CHK_builder_*` constraint
   * that guards an enum — if a new one is added, add it here in the same
   * commit; there is no other check.
   */
  it.each([
    // Context Library (docs/context-library/PLAN.md).
    ['CHK_cl_sources_kind', Object.values(ClSourceKind)],
    ['CHK_cl_sources_status', Object.values(ClSourceStatus)],
    ['CHK_cl_ingest_segments_status', Object.values(ClSegmentStatus)],
    ['CHK_cl_segment_runs_status', Object.values(ClSegmentRunStatus)],
    ['CHK_cl_chunks_origin', Object.values(ClChunkOrigin)],
    ['CHK_cl_chunks_status', Object.values(ClChunkStatus)],
    ['CHK_cl_chunks_confidence', Object.values(ClChunkConfidence)],
    ['CHK_cl_chunks_embedding_status', Object.values(ClEmbeddingStatus)],
    ['CHK_cl_chunk_relations_type', Object.values(ClRelationType)],
    ['CHK_cl_chunk_relations_origin', Object.values(ClRelationOrigin)],
    ['CHK_cl_bulk_uploads_status', Object.values(ClBulkUploadStatus)],
    ['CHK_cl_usage_events_type', Object.values(ClUsageType)],
    ['CHK_cl_judgments_split', Object.values(ClJudgmentSplit)],
    ['CHK_cl_loop_actions_loop', Object.values(ClLoop)],
    ['CHK_cl_loop_actions_action', Object.values(ClLoopActionType)],
    ['CHK_cl_gap_topics_kind', Object.values(ClGapKind)],
    ['CHK_cl_rollout_steps_corpus', Object.values(ClRolloutCorpus)],
    ['CHK_cl_rollout_steps_step', Object.values(ClRolloutStepKind)],
    ['CHK_cl_rollout_steps_status', Object.values(ClRolloutStatus)],
    ['CHK_builder_sessions_status', Object.values(BuilderSessionStatus)],
    ['CHK_builder_sessions_stage', Object.values(BuilderStage)],
    ['CHK_builder_sessions_kind', Object.values(BuilderSessionKind)],
    [
      'CHK_builder_sessions_visibility',
      Object.values(BuilderSessionVisibility),
    ],
    ['CHK_plan_events_kind', Object.values(PlanEventKind)],
    ['CHK_plan_spend_entries_stage', Object.values(PlanStage)],
    ['CHK_builder_sessions_plan_stage', Object.values(PlanStage)],
    ['CHK_roadmap_opportunities_plan_stage', Object.values(PlanStage)],
    [
      'CHK_roadmap_opportunities_review_state',
      Object.values(RoadmapReviewState),
    ],
    ['CHK_plan_notifications_kind', Object.values(PlanNotificationKind)],
    ['CHK_roadmap_notifications_kind', Object.values(RoadmapNotificationKind)],
    ['CHK_roadmap_watches_level', Object.values(RoadmapWatchLevel)],
    ['CHK_builder_messages_role', Object.values(BuilderMessageRole)],
    ['CHK_builder_build_runs_status', Object.values(BuilderRunStatus)],
    ['CHK_builder_build_runs_mode', Object.values(BuilderRunMode)],
    ['CHK_builder_build_events_type', Object.values(BuilderEventType)],
    ['CHK_builder_build_events_stage', Object.values(BuilderStage)],
    ['CHK_builder_notifications_kind', Object.values(BuilderNotificationKind)],
    ['CHK_builder_milestones_status', Object.values(BuilderMilestoneStatus)],
    ['CHK_builder_prd_versions_author', Object.values(BuilderPrdVersionAuthor)],
    ['CHK_builder_exemplars_outcome', Object.values(BuilderExemplarOutcome)],
    ['CHK_builder_pr_feedback_kind', Object.values(BuilderPrFeedbackKind)],
    ['CHK_builder_pr_feedback_status', Object.values(BuilderPrFeedbackStatus)],
    // Bug Hunter's telemetry tables joined the same guard when they were
    // introduced — new enum-backed columns are listed from day one rather
    // than after the first production INSERT that fails.
    ['CHK_bug_hunt_phases_phase', Object.values(BugHuntPhase)],
    ['CHK_bug_hunt_context_lookups_kind', Object.values(BugHuntLookupKind)],
    // Every run trigger, including the feature-map run (2026-10-13).
    ['CHK_bug_hunt_runs_trigger', Object.values(BugHuntTrigger)],
    [
      'CHK_bug_hunter_eval_runs_prompt_kind',
      Object.values(BugHunterEvalPromptKind),
    ],
    ['CHK_product_updates_kind', [...UPDATE_KINDS]],
    ['CHK_product_updates_audience', [...UPDATE_AUDIENCES]],
    ['CHK_public_roadmap_items_category', [...ROADMAP_CATEGORIES]],
    ['CHK_public_roadmap_items_stage', [...ROADMAP_STAGES]],
    [
      'CHK_product_update_sources_status',
      Object.values(ProductUpdateSourceStatus),
    ],
    [
      'CHK_product_update_sources_journal_label',
      ['public', 'internal', 'needs_release_note'],
    ],
    [
      'CHK_foundational_skill_assessments_status',
      Object.values(FhsAssessmentStatus),
    ],
    [
      'CHK_foundational_skill_benchmark_assessments_status',
      Object.values(FhsBenchmarkStatus),
    ],
    [
      'CHK_session_feedback_skill_links_status',
      Object.values(FeedbackSkillLinkStatus),
    ],
    ['CHK_judge_attempts_family', Object.values(JudgeAttemptFamily)],
    [
      'CHK_learner_self_assessments_trigger',
      Object.values(SelfAssessmentTrigger),
    ],
    ['CHK_judge_attempts_last_outcome', Object.values(JudgeAttemptOutcome)],
    // Text helpline — every enum-backed column, from day one.
    ['CHK_helpline_talkers_channel', Object.values(HelplineChannel)],
    ['CHK_helpline_chats_channel', Object.values(HelplineChannel)],
    ['CHK_helpline_chats_status', Object.values(HelplineChatStatus)],
    ['CHK_helpline_chats_ended_reason', Object.values(HelplineEndedReason)],
    ['CHK_helpline_chats_risk_level', Object.values(HelplineRiskLevel)],
    ['CHK_helpline_chats_qa_status', Object.values(HelplineQaStatus)],
    ['CHK_helpline_messages_sender_role', Object.values(HelplineSenderRole)],
    ['CHK_helpline_messages_type', Object.values(HelplineMessageType)],
    ['CHK_helpline_risk_flags_level', Object.values(HelplineRiskFlagLevel)],
    ['CHK_helpline_risk_flags_source', Object.values(HelplineRiskSource)],
    ['CHK_helpline_risk_flags_subject', Object.values(HelplineRiskSubject)],
    ['CHK_helpline_risk_flags_outcome', Object.values(HelplineRiskOutcome)],
    [
      'CHK_helpline_risk_keyword_rules_match_type',
      Object.values(HelplineKeywordMatchType),
    ],
    [
      'CHK_helpline_risk_keyword_rules_level',
      Object.values(HelplineRiskFlagLevel),
    ],
    ['CHK_helpline_chat_events_type', Object.values(HelplineChatEventType)],
    ['CHK_helpline_chat_summaries_kind', Object.values(HelplineSummaryKind)],
    ['CHK_skill_experiments_status', Object.values(SkillExperimentStatus)],
    [
      'CHK_skill_experiments_paused_reason',
      Object.values(SkillExperimentPauseReason),
    ],
    ['CHK_skill_experiment_variants_status', Object.values(SkillVariantStatus)],
    [
      'CHK_skill_experiment_observations_status',
      Object.values(SkillObservationStatus),
    ],
    [
      'CHK_skill_experiment_events_type',
      Object.values(SkillExperimentEventType),
    ],
    ['CHK_course_copilot_sessions_mode', Object.values(CourseCopilotMode)],
    [
      'CHK_course_copilot_sessions_status',
      Object.values(CourseCopilotSessionStatus),
    ],
    [
      'CHK_course_copilot_messages_role',
      Object.values(CourseCopilotMessageRole),
    ],
    ['CHK_course_copilot_jobs_kind', Object.values(CourseCopilotJobKind)],
    ['CHK_course_copilot_jobs_status', Object.values(CourseCopilotJobStatus)],
    ['CHK_course_copilot_events_type', Object.values(CourseCopilotEventType)],
    // Agent harness + Ally guide (plans/ally-guide/plan.md §8).
    ['CHK_agent_releases_status', Object.values(AgentReleaseStatus)],
    ['CHK_agent_releases_author_kind', Object.values(AgentReleaseAuthorKind)],
    ['CHK_debrief_runs_mode', Object.values(DebriefRunMode)],
    ['CHK_debrief_runs_status', Object.values(DebriefRunStatus)],
    ['CHK_debrief_runs_arm', Object.values(DebriefRunArm)],
    ['CHK_debrief_run_feedback_kind', Object.values(DebriefFeedbackKind)],
    ['CHK_debrief_run_logs_kind', Object.values(DebriefRunLogKind)],
    ['CHK_debrief_run_feedback_reason', Object.values(DebriefFlagReason)],
    ['CHK_debrief_run_feedback_status', Object.values(DebriefFeedbackStatus)],
    ['CHK_debrief_reviews_verdict', Object.values(DebriefReviewVerdict)],
    [
      'CHK_debrief_review_comments_anchor_kind',
      Object.values(DebriefCommentAnchor),
    ],
    ['CHK_debrief_review_comments_tag', Object.values(DebriefCommentTag)],
    ['CHK_debrief_review_comments_status', Object.values(DebriefCommentStatus)],
    [
      'CHK_debrief_review_answers_measure',
      Object.values(DebriefAgreementMeasure),
    ],
    ['CHK_agent_release_audit_action', Object.values(AgentReleaseAuditAction)],
    [
      'CHK_agent_release_audit_actor_kind',
      Object.values(AgentReleaseAuthorKind),
    ],
    ['CHK_agent_config_overrides_layer', Object.values(AgentConfigLayer)],
    ['CHK_agent_config_override_audit_layer', Object.values(AgentConfigLayer)],
    ['CHK_agent_turns_status', Object.values(AgentTurnStatus)],
    ['CHK_agent_turns_trigger', Object.values(AgentTurnTrigger)],
    ['CHK_agent_turns_channel', Object.values(AgentChannel)],
    // The harness's learning loop (plan §7.13).
    ['CHK_agent_eval_suites_kind', Object.values(AgentEvalSuiteKind)],
    ['CHK_agent_eval_cases_source', Object.values(AgentEvalCaseSource)],
    ['CHK_agent_eval_cases_status', Object.values(AgentEvalCaseStatus)],
    ['CHK_agent_eval_runs_kind', Object.values(AgentEvalRunKind)],
    ['CHK_agent_eval_runs_status', Object.values(AgentEvalRunStatus)],
    ['CHK_agent_evaluations_sample', Object.values(AgentEvaluationSample)],
    ['CHK_agent_evaluations_status', Object.values(AgentEvaluationStatus)],
    ['CHK_agent_reviews_reason', Object.values(AgentReviewReason)],
    ['CHK_agent_reviews_status', Object.values(AgentReviewStatus)],
    ['CHK_agent_lessons_scope', Object.values(AgentLessonScope)],
    ['CHK_agent_lessons_status', Object.values(AgentLessonStatus)],
    ['CHK_agent_lessons_kind', [...AGENT_LESSON_KINDS]],
    ['CHK_agent_lessons_author_kind', Object.values(AgentReleaseAuthorKind)],
    ['CHK_agent_lesson_audit_action', Object.values(AgentLessonAuditAction)],
    [
      'CHK_agent_lesson_audit_actor_kind',
      Object.values(AgentReleaseAuthorKind),
    ],
    ['CHK_agent_shadow_reports_status', Object.values(AgentShadowStatus)],
    ['CHK_agent_synthetic_runs_status', Object.values(AgentSyntheticRunStatus)],
    ['CHK_guide_threads_status', Object.values(GuideThreadStatus)],
    ['CHK_guide_threads_mode', Object.values(GuideMode)],
    ['CHK_guide_messages_role', Object.values(GuideMessageRole)],
    ['CHK_guide_messages_channel', Object.values(AgentChannel)],
    ['CHK_guide_messages_kind', Object.values(GuideMessageKind)],
    ['CHK_guide_cards_kind', Object.values(GuideCardKind)],
    ['CHK_guide_cards_presentation', Object.values(GuideCardPresentation)],
    ['CHK_guide_cards_state', Object.values(GuideCardState)],
    ['CHK_guide_cards_tone', Object.values(GuideTone)],
    ['CHK_guide_triggers_status', Object.values(GuideTriggerStatus)],
    ['CHK_guide_learner_memories_kind', Object.values(GuideMemoryKind)],
    ['CHK_guide_learner_memories_status', Object.values(GuideMemoryStatus)],
    ['CHK_guide_notebook_entries_kind', Object.values(GuideNotebookKind)],
    ['CHK_guide_appointments_status', Object.values(GuideAppointmentStatus)],
    ['CHK_guide_appointments_purpose', Object.values(GuideAppointmentPurpose)],
    ['CHK_guide_crisis_responses_scope', Object.values(GuideCrisisScope)],
    ['CHK_track_enrollments_entry_source', Object.values(TrackEntrySource)],
    // The shared conversation store (Agents v2, chunk 12).
    [
      'CHK_chatbot_contact_identities_channel',
      Object.values(ConversationChannel),
    ],
    ['CHK_chatbot_conversations_channel', Object.values(ConversationChannel)],
    ['CHK_chatbot_conversations_status', Object.values(ConversationStatus)],
    ['CHK_chatbot_messages_channel', Object.values(ConversationChannel)],
    ['CHK_chatbot_messages_role', Object.values(ConversationMessageRole)],
    // The inbox (chunk 11a) and the tool gateway (chunk 3b).
    [
      'CHK_chatbot_conversations_needs_person_reason',
      [...NEEDS_PERSON_REASONS],
    ],
    ['CHK_tool_runs_status', Object.values(ToolRunStatus)],
    // Lists (chunk 5a).
    ['CHK_collection_fields_type', Object.values(ListFieldType)],
    ['CHK_collection_constraints_kind', Object.values(ListConstraintKind)],
    ['CHK_record_links_target_kind', Object.values(RecordLinkTargetKind)],
    ['CHK_record_events_op', Object.values(RecordEventOp)],
    // The bot page (Agents v2, chunk 12b).
    ['CHK_chatbot_pages_status', Object.values(BotPageStatus)],
    ['CHK_chatbot_pages_access', Object.values(BotPageAccess)],
    ['CHK_chatbot_page_access_kind', Object.values(BotPageAccessKind)],
    // Costs and models (Agents v2, CR1 Part A).
    ['CHK_billing_models_type', Object.values(BillingModelType)],
    ['CHK_billing_models_status', Object.values(BillingStatus)],
    ['CHK_billing_model_prices_unit', Object.values(PriceUnit)],
    ['CHK_whatsapp_rates_category', Object.values(WhatsAppRateCategory)],
    ['CHK_whatsapp_rates_status', Object.values(BillingStatus)],
    ['CHK_usage_events_channel', Object.values(UsageChannel)],
    ['CHK_usage_events_kind', Object.values(UsageKind)],
    ['CHK_cost_alerts_kind', Object.values(CostAlertKind)],
    ['CHK_token_grants_status', Object.values(TokenGrantStatus)],
    // Plans and seats (CR1 Part C).
    ['CHK_subscriptions_status', Object.values(SubscriptionStatus)],
    ['CHK_seats_kind', Object.values(SeatKind)],
    ['CHK_seats_cycle', Object.values(SeatCycle)],
    ['CHK_seats_status', Object.values(SeatStatus)],
    ['CHK_usage_counters_subject', Object.values(CounterSubject)],
    // Agent-first onboarding (Agents v2, chunk 20a).
    ['CHK_bot_drafts_status', Object.values(BotDraftStatus)],
    ['CHK_bot_drafts_step', Object.values(BotDraftStep)],
    ['CHK_bot_drafts_safety_pack', Object.values(SafetyPackId)],
    ['CHK_chatbots_safety_pack', Object.values(SafetyPackId)],
    // Guided single sessions (SS1): the fifth purpose, the check-in send and the results.
    ['CHK_chatbots_purpose', Object.values(PurposeId)],
    // Good Bots phase 5: the Follow-ups lever's check-ins.
    [
      'chk_wa_outbound_sends_purpose',
      [...OUTBOUND_PURPOSES, 'check_in', 'bot_check_in'],
    ],
    ['CHK_chatbot_session_results_metric', [...SESSION_RESULT_METRICS]],
    // Roadmap release tracking (Roadmap v2, P1).
    ['CHK_item_linked_prs_source', Object.values(ItemLinkSource)],
    ['CHK_item_linked_prs_state', Object.values(ItemLinkState)],
    ['CHK_item_releases_state', Object.values(ItemReleaseState)],
    [
      'CHK_item_releases_service',
      [...RELEASE_SERVICE_KEYS, NO_RELEASE_SERVICE],
    ],
    // Who filed an opportunity, including the cutover's migrated sessions (Roadmap v2, P6).
    ['CHK_roadmap_opps_source', Object.values(RoadmapOpportunitySource)],
    // The auto-release policy's shadow log (Roadmap v2, P5).
    ['CHK_release_policy_log_kind', Object.values(ReleasePolicyLogKind)],
    ['CHK_release_policy_log_mode', Object.values(ReleasePolicyMode)],
    ['CHK_release_policy_log_service', [...RELEASE_POLICY_SERVICES]],
    ['CHK_release_policy_log_decision', Object.values(ReleasePolicyDecision)],
    [
      'CHK_release_policy_log_breaker_event',
      Object.values(ReleasePolicyBreakerEvent),
    ],
    ['CHK_release_policy_log_outcome', Object.values(ReleasePolicyOutcome)],
    ['CHK_release_policy_log_origin', Object.values(ReleasePolicyOrigin)],
    [
      'CHK_release_policy_log_comparison',
      Object.values(ReleasePolicyComparison),
    ],
    // The team's internal to-do list (admin /todo).
    ['CHK_staff_todos_status', [...STAFF_TODO_STATUSES]],
  ])('%s accepts every enum value', (constraint, values) => {
    const allowed = allowedValues(constraint as string);
    const missing = (values as string[]).filter((v) => !allowed.includes(v));

    expect({ constraint, missing }).toEqual({ constraint, missing: [] });
  });
});
