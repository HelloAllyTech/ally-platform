import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentGatewayModule } from 'src/agent-gateway/agent-gateway.module';
import { AwsModule } from 'src/aws/aws.module';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { BuilderModule } from 'src/builder/builder.module';
import { LlmModule } from 'src/llm/llm.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { PmAgentModule } from 'src/pm-agent/pm-agent.module';
import { StrategyAgentModule } from 'src/strategy-agent/strategy-agent.module';
import { SpeechToTextService } from 'src/speech-to-text/speech-to-text.service';
import { CaptureDictationService } from './capture/capture-dictation.service';
import { CaptureService } from './capture/capture.service';
import { CAPTURE_STORE, CaptureStore } from './capture/capture.store';
import {
  CAPTURE_UNDERSTANDER,
  CaptureUnderstander,
} from './capture/capture.understander';
import { ProductHubInterviewController } from './controller/product-hub-interview.controller';
import { ProductHubDraftNotesController } from './controller/product-hub-draft-notes.controller';
import { ProductHubNotesController } from './controller/product-hub-notes.controller';
import { HubBetResultsService } from './outcomes/bet-result.service';
import { BET_RESULT_STORE, BetResultStore } from './outcomes/bet-result.store';
import { HubOutcomesService } from './outcomes/outcomes.service';
import { HubPrdQuestionsService } from './prd-questions/prd-questions.service';
import {
  PRD_QUESTION_STORE,
  PrdQuestionStore,
} from './prd-questions/prd-questions.store';
import {
  LlmPrdQuestionWriter,
  PRD_QUESTION_WRITER,
} from './prd-questions/prd-question-writer';
import { HubReleaseAskService } from './outcomes/release-ask.service';
import {
  RELEASE_ASK_STORE,
  ReleaseAskStore,
} from './outcomes/release-ask.store';
import { OUTCOME_STORE, OutcomeStore } from './outcomes/outcomes.store';
import { NoteMoveService } from './notes/note-move.service';
import { NOTE_MOVE_STORE, NoteMoveStore } from './notes/note-move.store';
import { NotesService } from './notes/notes.service';
import { NOTES_STORE, NotesStore } from './notes/notes.store';
import { PlanImportService } from './plans/plan-import.service';
import { PLAN_IMPORT_STORE, PlanImportStore } from './plans/plan-import.store';
import { GithubPlanSource, PLAN_SOURCE_PORT } from './plans/plan-source';
import { ProductHubOpportunityChatController } from './controller/product-hub-opportunity-chat.controller';
import { OpportunityChatService } from './opportunity-chat/opportunity-chat.service';
import {
  OPPORTUNITY_CHAT_STORE,
  OpportunityChatStore,
} from './opportunity-chat/opportunity-chat.store';
import {
  CHAT_SUGGESTER,
  GeminiChatSuggester,
} from './opportunity-chat/opportunity-chat.writer';
import { DraftNotesService } from './draft-notes/draft-notes.service';
import { ReviewWork } from './needs-you/review-work';
import {
  DRAFT_NOTES_STORE,
  DraftNotesStore,
} from './draft-notes/draft-notes.store';
import { ProductHubNeedsYouController } from './controller/product-hub-needs-you.controller';
import { ProductHubIdeasController } from './controller/product-hub-ideas.controller';
import { ProductHubAgentDecisionCardsController } from './controller/product-hub-agent-decision-cards.controller';
import { ProductHubDecisionCardsController } from './controller/product-hub-decision-cards.controller';
import { DecisionCardsService } from './decision-cards/decision-cards.service';
import { PmDecisionBridge } from './decision-cards/pm-decision-bridge';
import { StrategyDecisionBridge } from './decision-cards/strategy-decision-bridge';
import {
  DECISION_CARD_STORE,
  DecisionCardStore,
} from './decision-cards/decision-cards.store';
import { ProductHubOwnerDecisionsController } from './controller/product-hub-owner-decisions.controller';
import { OwnerDecisionsService } from './owner-decisions/owner-decisions.service';
import {
  OWNER_DECISION_STORE,
  OwnerDecisionStore,
} from './owner-decisions/owner-decisions.store';
import { OWNER_DECISION_HOOK } from './owner-decisions/owner-decisions.hook';
import { ProductHubPiecesController } from './controller/product-hub-pieces.controller';
import { ProductHubRoadmapController } from './controller/product-hub-roadmap.controller';
import { ProductHubOldRoadmapController } from './controller/product-hub-old-roadmap.controller';
import { ProductHubSettingsController } from './controller/product-hub-settings.controller';
import { PRODUCT_HUB_ENTITIES } from './entity';
import { OldRoadmapRunService } from './old-roadmap/old-roadmap-run.service';
import { OldRoadmapGrader } from './old-roadmap/old-roadmap.grader';
import { OldRoadmapReader } from './old-roadmap/old-roadmap.reader';
import {
  PIECE_GRADING_JUDGE,
  UnavailableGradingJudge,
} from './pieces/piece-grading.judge';
import { PieceStateService } from './pieces/piece-state.service';
import {
  INTERVIEW_AI,
  InterviewAiClient,
} from './interview/interview-ai.client';
import { InterviewGatewayTools } from './interview/interview-gateway-tools.service';
import { HubAnswerFirstReads } from './interview/answer-first-reads.service';
import { InterviewService } from './interview/interview.service';
import {
  HUB_BUG_REPORT_COUNTS,
  HUB_CONTEXT_LIBRARY,
  HUB_WEB_RESEARCH,
  HubResearchSources,
  HubWebResearch,
  RetrievalContextLibrary,
  SqlBugReportCounts,
} from './interview/research-sources.service';
import { ContextLibraryModule } from 'src/context-library/context-library.module';
import { AnalyticsModule } from 'src/analytics/analytics.module';
import { AnalyticsAgentModule } from 'src/analytics-agent/analytics-agent.module';
import { INTERVIEW_STORE, InterviewStore } from './interview/interview.store';
import { STRATEGY_LINK, StrategyLink } from './interview/strategy-link.service';
import { BetDecisionService } from './interview/bet-decision.service';
import {
  BET_DECISION_STORE,
  BetDecisionStore,
} from './interview/bet-decision.store';
import { PIECE_STORE, PieceStore } from './pieces/pieces.store';
import { NeedsYouRemindersService } from './needs-you/needs-you-reminders.service';
import { HUB_MAILER, SesHubMailer } from './needs-you/needs-you.mailer';
import { NeedsYouService } from './needs-you/needs-you.service';
import { NEEDS_YOU_STORE, NeedsYouStore } from './needs-you/needs-you.store';
import { ProductHubAccessService } from './service/product-hub-access.service';
import { DecisionRulesService } from './decision-rules/decision-rules.service';
import { HubDefinitionsService } from './decision-rules/hub-definitions.service';
import { ProductHubRolesController } from './controller/product-hub-roles.controller';
import { HubRolesService } from './roles/hub-roles.service';
import { ProductHubSettingsService } from './service/product-hub-settings.service';
import { OpportunitiesService } from './opportunities/opportunities.service';
import { OpportunityLifecycleService } from './opportunities/opportunity-lifecycle.service';
import { OpportunityBuilderService } from './opportunities/opportunity-builder.service';
import {
  HUB_BUILDER,
  HubBuilderAdapter,
} from './opportunities/opportunity-builder.port';
import {
  OLD_ROADMAP_LINK,
  OldRoadmapLink,
} from './opportunities/old-roadmap-link';
import { ProductOpportunitiesModule } from 'src/product-opportunities/product-opportunities.module';
import {
  OPPORTUNITY_STORE,
  OpportunityStore,
} from './opportunities/opportunities.store';
import {
  INTERVIEWED_AGENTS,
  OPPORTUNITY_HOOK,
  OpportunityGenerator,
} from './opportunities/opportunity-generator';
import { INTERVIEW_AGENTS } from './interview/interview.constants';

import {
  IMPORT_STORE,
  OldRoadmapImportStore,
} from './old-roadmap/old-roadmap-import.store';
import { OldRoadmapImportService } from './old-roadmap/old-roadmap-import.service';
import { ProductHubFrontDoorController } from './controller/product-hub-front-door.controller';
import { ComposerAgentService } from './front-door/composer-agent.service';
import {
  COMPOSER_AGENT_STORE,
  ComposerAgentStore,
} from './front-door/composer-agent.store';
import { FrontDoorService } from './front-door/front-door.service';
import {
  FRONT_DOOR_STORE,
  FrontDoorStore,
} from './front-door/front-door.store';
import {
  HUB_AGENT_AI,
  HubAgentAiClient,
} from './front-door/hub-agent-ai.client';
import { HubAgentTools } from './front-door/hub-agent-tools.service';
import { ProductHubAgentLessonsController } from './controller/product-hub-agent-lessons.controller';
import { ProductHubGeneratorController } from './controller/product-hub-generator.controller';
import {
  GENERATOR_AI,
  GeneratorAiClient,
} from './generator/generator-ai.client';
import { HUB_GENERATOR_GATEWAY } from './generator/generator-gateway.port';
import { GENERATOR_WEB, GeneratorWebSearch } from './generator/generator-web';
import { HubGeneratorService } from './generator/generator.service';
import { RANKING_AI, RankingAiClient } from './ranking/ranking-ai.client';
import { HubRankingService } from './ranking/ranking.service';
import { ProductHubShelfController } from './controller/product-hub-shelf.controller';
import { ProductHubWatchListController } from './controller/product-hub-watch-list.controller';
import { CostReportService } from 'src/billing/service/cost-report.service';
import { HubMetricReadingsService } from './shelf/metric-readings.service';
import {
  METRIC_READINGS_STORE,
  MetricReadingsStore,
} from './shelf/metric-readings.store';
import { HubMetricsService } from './shelf/metrics.service';
import { WATCH_SEARCH, WatchSearch } from './watch-list/watch-search';
import { HubWatchListService } from './watch-list/watch.service';
import { WATCH_STORE, WatchStore } from './watch-list/watch.store';
import { METRICS_STORE, MetricsStore } from './shelf/metrics.store';
import { LlmShelfAnswerer, SHELF_ANSWERER } from './shelf/shelf-answerer';
import { HubShelfService } from './shelf/shelf.service';
import { HubPageChangesService } from './shelf/page-changes.service';
import { PAGE_CHANGE_STORE, PageChangeStore } from './shelf/page-changes.store';
import { SHELF_STORE, ShelfStore } from './shelf/shelf.store';
import { HubIdeaPageService } from './shelf/idea-page.service';
import { IDEA_PAGE_STORE, IdeaPageStore } from './shelf/idea-page.store';
import { PAGE_CHECK_AI, PageCheckAiClient } from './shelf/page-check-ai.client';
import { QuestionBudgetService } from './question-budget/question-budget.service';
import {
  QUESTION_BUDGET_STORE,
  QuestionBudgetStore,
} from './question-budget/question-budget.store';
import { RANKING_STORE, RankingStore } from './ranking/ranking.store';
import { AgentLessonsService } from './generator/agent-lessons.service';
import {
  AGENT_LESSONS_STORE,
  AgentLessonsStore,
} from './generator/agent-lessons.store';
import { HUB_LESSONS } from './generator/lessons.port';
import { HubAgentLearningService } from './generator/learning.service';
import { LEARNING_STORE, LearningStore } from './generator/learning.store';
import { GENERATOR_STORE, GeneratorStore } from './generator/generator.store';
import { RoadmapOrderService } from './roadmap-order/roadmap-order.service';
import {
  ROADMAP_ORDER_STORE,
  RoadmapOrderStore,
} from './roadmap-order/roadmap-order.store';
import {
  LlmRoadmapOrderWriter,
  ROADMAP_ORDER_WRITER,
} from './roadmap-order/roadmap-order.writer';
import { ShippedConnector } from './generator/connectors/shipped.connector';
import { DraftAnswersConnector } from './generator/connectors/draft-answers.connector';
import { HubQuestionsConnector } from './generator/connectors/hub-questions.connector';
import { QualityJudgesConnector } from './generator/connectors/quality-judges.connector';
import { AiCostsConnector } from './generator/connectors/ai-costs.connector';
import { UnusedCodeConnector } from './generator/connectors/unused-code.connector';
import { WatchListConnector } from './generator/connectors/watch-list.connector';
import { OrgUsageConnector } from './generator/connectors/org-usage.connector';
import { StrategyQuestionsConnector } from './generator/connectors/strategy-questions.connector';
import { HUB_SIGNAL_CONNECTORS } from './generator/signal-connectors';
import { GENERATED_DRAFT_DECISIONS } from './owner-decisions/owner-decisions.hook';
import { HubAgentSourceAccess } from './front-door/hub-agent-sources';
import { ProductPlanningModule } from 'src/product-planning/product-planning.module';
import { HUB_BUG_REPORTS, HubBugReports } from './front-door/hub-bug-reports';
import { HubBugQuestionsService } from './bug-questions/bug-questions.service';
import {
  BUG_QUESTION_STORE,
  BugQuestionStore,
} from './bug-questions/bug-questions.store';
import { HUB_CLASSIFIER, LlmHubClassifier } from './front-door/hub-classifier';
import {
  DecisionHubKindReader,
  HUB_KIND_READER,
} from './front-door/hub-kind-reader';
import { HubPrivacyFence } from './privacy/hub-privacy-fence';
import { HubModelsService } from './hub-models';
import { PRD_DOCUMENT_HOOK } from './prd-document/prd-document.hook';
import { PrdDocumentService } from './prd-document/prd-document.service';
import {
  PRD_DOCUMENT_STORE,
  PrdDocumentStore,
} from './prd-document/prd-document.store';
import {
  INTERVIEW_WRITER,
  LlmInterviewWriter,
} from './interview/interview-writer';
import { GeminiPrdWriter, PRD_WRITER } from './prd-document/prd-writer';

/**
 * The Product Hub (docs/product-hub/plan.md): the Roadmap's successor, behind the Dark
 * PRODUCT_HUB toggle. Chunk 01: the Settings model and API. Chunk 03: the Old Roadmap dry run,
 * which reads the old Roadmap and writes only its own `product_hub_assessment_*` tables.
 * Chunk 04: ideas, notes and capture on Home (`product_hub_ideas`, `_idea_links`).
 * Chunk 05: piece state and locking (`product_hub_idea_pieces`, `_criterion_evidence`,
 * `_piece_events`).
 * Chunk 06: the Opportunity case interview (`product_hub_interview_runs`, `_questions`) and the
 * Idea agent's tools on the shared agent gateway.
 * Chunk 07: passing questions and Needs you (`product_hub_question_moves`, `_notifications`,
 * `_daily_emails`), reminders and the daily email, for PRODUCT_HUB holders only.
 * Chunk 08: Opportunities generated when an idea's pieces lock (`product_hub_opportunities`,
 * `_opportunity_events`), the Roadmap feed, documents and choosing a leader.
 * Chunk 10a: the one-way, re-runnable copy of the old Roadmap into Hub ideas and Opportunities
 * (`product_hub_old_roadmap_imports`, `_refreshes`).
 * Chunk 10c: the front door: one composer (the Hub classifier), the Hub agent's tools, search,
 * the event inbox (`product_hub_events`) and activity log.
 * FeatureToggleService comes from the global authorization module.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature(PRODUCT_HUB_ENTITIES),
    LlmModule,
    LlmAgentModule,
    PromptModule,
    LlmUsageModule,
    // Chunk 06: the Idea agent's tools on the shared gateway, and the shared code tools.
    AgentGatewayModule,
    BuilderModule,
    // Chunk 07: the daily Needs you email (SES).
    AwsModule,
    // Chunk 09: Strategy fit reads the Strategy Agent's model and files conflicts on its feed.
    StrategyAgentModule,
    PmAgentModule,
    // Chunk 10r: the Context Library's retrieval, for the researcher's context_library_search.
    ContextLibraryModule,
    // Chunk 10o: the interview researcher reads the admin Analytics page's aggregates.
    AnalyticsModule,
    // 12-23: the Hub agent asks the Analytics Agent totals-only questions.
    AnalyticsAgentModule,
    // Chunk 10d: an imported Opportunity reads its old Roadmap item through the old read model.
    ProductOpportunitiesModule,
    // hub-qa 12-11: the Hub agent's Manual reads follow the Manual's Roadmap-role rule.
    ProductPlanningModule,
  ],
  controllers: [
    ProductHubSettingsController,
    ProductHubRolesController,
    ProductHubOldRoadmapController,
    ProductHubIdeasController,
    ProductHubOwnerDecisionsController,
    ProductHubDecisionCardsController,
    ProductHubAgentDecisionCardsController,
    ProductHubPiecesController,
    ProductHubInterviewController,
    ProductHubDraftNotesController,
    ProductHubNotesController,
    ProductHubOpportunityChatController,
    ProductHubNeedsYouController,
    ProductHubRoadmapController,
    ProductHubFrontDoorController,
    ProductHubGeneratorController,
    ProductHubAgentLessonsController,
    ProductHubShelfController,
    ProductHubWatchListController,
  ],
  providers: [
    HubPrivacyFence,
    HubModelsService,
    ProductHubAccessService,
    DecisionRulesService,
    HubDefinitionsService,
    ProductHubSettingsService,
    HubRolesService,
    OldRoadmapReader,
    OldRoadmapGrader,
    OldRoadmapRunService,
    // Chunk 04: capture. The transcriber is the Roadmap mic's own class (stateless; needs only
    // AppConfigService), provided here rather than importing the whole Roadmap module.
    SpeechToTextService,
    { provide: CAPTURE_STORE, useClass: CaptureStore },
    { provide: CAPTURE_UNDERSTANDER, useClass: CaptureUnderstander },
    CaptureService,
    CaptureDictationService,
    // Chunk 05: piece state and locking. The grading judge arrives with Strategy port chunk 16;
    // until then the seat is bound to one that refuses, and no route calls it.
    { provide: PIECE_STORE, useClass: PieceStore },
    { provide: PIECE_GRADING_JUDGE, useClass: UnavailableGradingJudge },
    PieceStateService,
    // Chunk 06: the Opportunity case interview (ally-ai runs the Idea agent; state lives here).
    { provide: INTERVIEW_STORE, useClass: InterviewStore },
    { provide: STRATEGY_LINK, useClass: StrategyLink },
    { provide: INTERVIEW_AI, useClass: InterviewAiClient },
    InterviewService,
    InterviewGatewayTools,
    // Chunk 10o: the researcher's checkable sources and the web search switch.
    HubResearchSources,
    // Chunk 10q: the catalog and strategy reads that let the interview propose answers.
    HubAnswerFirstReads,
    { provide: HUB_BUG_REPORT_COUNTS, useClass: SqlBugReportCounts },
    { provide: HUB_CONTEXT_LIBRARY, useClass: RetrievalContextLibrary },
    { provide: HUB_WEB_RESEARCH, useClass: HubWebResearch },
    // Chunk 07: passing questions, Needs you, reminders and the daily email (toggle holders only).
    { provide: NEEDS_YOU_STORE, useClass: NeedsYouStore },
    { provide: HUB_MAILER, useClass: SesHubMailer },
    NeedsYouService,
    NeedsYouRemindersService,
    // "Outside the strategy bets": the Hub product owner decides, in Needs you.
    { provide: BET_DECISION_STORE, useClass: BetDecisionStore },
    BetDecisionService,
    // Chunk 08: Opportunities. The generator runs inside chunk 05's piece writes (one writer per
    // idea); the service serves the Roadmap feed, documents and the leader choice.
    { provide: OPPORTUNITY_STORE, useClass: OpportunityStore },
    { provide: OLD_ROADMAP_LINK, useClass: OldRoadmapLink },
    OpportunityLifecycleService,
    // 12-15: Send to Builder, through the one seam into Builder.
    OpportunityBuilderService,
    { provide: HUB_BUILDER, useClass: HubBuilderAdapter },
    // Only pieces an agent interviews today hold the Opportunity back (Design and Engineering docs
    // wait for chunk 11's agents).
    { provide: INTERVIEWED_AGENTS, useValue: INTERVIEW_AGENTS },
    OpportunityGenerator,
    { provide: OPPORTUNITY_HOOK, useExisting: OpportunityGenerator },
    OpportunitiesService,
    // Chunk 10a: the one-way copy of the old Roadmap into the Hub, and its refreshes.
    { provide: IMPORT_STORE, useClass: OldRoadmapImportStore },
    OldRoadmapImportService,
    // Chunk 10c: the front door. The classifier and the Hub agent (ally-ai) sit behind interfaces;
    // the agent's tools register on the shared gateway as `product_hub_agent`.
    { provide: FRONT_DOOR_STORE, useClass: FrontDoorStore },
    { provide: HUB_CLASSIFIER, useClass: LlmHubClassifier },
    { provide: HUB_KIND_READER, useClass: DecisionHubKindReader },
    // Chunk 10l: Home files "something's broken" through the sidebar's bug-reports service.
    { provide: HUB_BUG_REPORTS, useClass: HubBugReports },
    // 12-25: "Looks like a bug": the Hub asks, a person decides.
    { provide: BUG_QUESTION_STORE, useClass: BugQuestionStore },
    HubBugQuestionsService,
    // 12-25: what became of accepted proposals: figures, and "Did this solve the problem?".
    { provide: OUTCOME_STORE, useClass: OutcomeStore },
    { provide: BET_RESULT_STORE, useClass: BetResultStore },
    HubBetResultsService,
    HubOutcomesService,
    // 12-30: "Is it live?", once a PRD's code has merged.
    { provide: RELEASE_ASK_STORE, useClass: ReleaseAskStore },
    HubReleaseAskService,
    // 12-30: at least five questions whose answers make the next PRDs better.
    { provide: PRD_QUESTION_STORE, useClass: PrdQuestionStore },
    { provide: PRD_QUESTION_WRITER, useClass: LlmPrdQuestionWriter },
    HubPrdQuestionsService,
    { provide: HUB_AGENT_AI, useClass: HubAgentAiClient },
    FrontDoorService,
    { provide: DRAFT_NOTES_STORE, useClass: DraftNotesStore },
    DraftNotesService,
    { provide: NOTES_STORE, useClass: NotesStore },
    NotesService,
    { provide: NOTE_MOVE_STORE, useClass: NoteMoveStore },
    NoteMoveService,
    // 12-23: plans saved from Claude Code, copied in from the private repository as notes.
    { provide: PLAN_SOURCE_PORT, useClass: GithubPlanSource },
    { provide: PLAN_IMPORT_STORE, useClass: PlanImportStore },
    PlanImportService,
    { provide: OPPORTUNITY_CHAT_STORE, useClass: OpportunityChatStore },
    { provide: CHAT_SUGGESTER, useClass: GeminiChatSuggester },
    OpportunityChatService,
    ReviewWork,
    { provide: COMPOSER_AGENT_STORE, useClass: ComposerAgentStore },
    ComposerAgentService,
    HubAgentTools,
    // hub-qa 12-11: who may ask the Hub agent about the Manual and the Analytics aggregates.
    HubAgentSourceAccess,
    // Chunk 10p: the PRD as a written document. A writer pass (Gemini only) runs after a piece
    // write commits when a needed piece locked, and on an Opportunity's first open.
    { provide: PRD_DOCUMENT_STORE, useClass: PrdDocumentStore },
    { provide: PRD_WRITER, useClass: GeminiPrdWriter },
    // 12-22: writes the parts of a manual Opportunity its person isn't asked.
    { provide: INTERVIEW_WRITER, useClass: LlmInterviewWriter },
    PrdDocumentService,
    { provide: OWNER_DECISION_STORE, useClass: OwnerDecisionStore },
    // 12-29: at most ten questions a day for whoever decides, across every agent and person.
    { provide: QUESTION_BUDGET_STORE, useClass: QuestionBudgetStore },
    QuestionBudgetService,
    { provide: DECISION_CARD_STORE, useClass: DecisionCardStore },
    DecisionCardsService,
    StrategyDecisionBridge,
    PmDecisionBridge,
    { provide: RANKING_STORE, useClass: RankingStore },
    { provide: RANKING_AI, useClass: RankingAiClient },
    HubRankingService,
    // 12-29: the shelf of three one-page PRDs, and the metrics they are bets on.
    { provide: METRICS_STORE, useClass: MetricsStore },
    { provide: METRIC_READINGS_STORE, useClass: MetricReadingsStore },
    // Needs only the database; the billing module would bring its whole graph.
    CostReportService,
    HubMetricReadingsService,
    HubMetricsService,
    { provide: WATCH_STORE, useClass: WatchStore },
    { provide: WATCH_SEARCH, useClass: WatchSearch },
    HubWatchListService,
    { provide: SHELF_STORE, useClass: ShelfStore },
    { provide: IDEA_PAGE_STORE, useClass: IdeaPageStore },
    { provide: PAGE_CHECK_AI, useClass: PageCheckAiClient },
    HubIdeaPageService,
    { provide: SHELF_ANSWERER, useClass: LlmShelfAnswerer },
    HubShelfService,
    // 12-30: a changed bet goes back to the product owner.
    { provide: PAGE_CHANGE_STORE, useClass: PageChangeStore },
    HubPageChangesService,
    OwnerDecisionsService,
    { provide: OWNER_DECISION_HOOK, useExisting: OwnerDecisionsService },
    { provide: PRD_DOCUMENT_HOOK, useExisting: PrdDocumentService },
    // Chunk 13g: the weekly Opportunity generator. Its tools join the Hub agent's gateway
    // registration (HubAgentTools); it decides `agent` owner-decision rows (the HP11 port).
    { provide: GENERATOR_STORE, useClass: GeneratorStore },
    { provide: GENERATOR_AI, useClass: GeneratorAiClient },
    { provide: GENERATOR_WEB, useClass: GeneratorWebSearch },
    // Piece 7: one connector per source other than notes, packed as signals into each run.
    StrategyQuestionsConnector,
    ShippedConnector,
    DraftAnswersConnector,
    HubQuestionsConnector,
    QualityJudgesConnector,
    OrgUsageConnector,
    AiCostsConnector,
    UnusedCodeConnector,
    WatchListConnector,
    {
      provide: HUB_SIGNAL_CONNECTORS,
      useFactory: (...connectors: unknown[]) => connectors,
      inject: [
        StrategyQuestionsConnector,
        ShippedConnector,
        DraftAnswersConnector,
        HubQuestionsConnector,
        QualityJudgesConnector,
        OrgUsageConnector,
        AiCostsConnector,
        UnusedCodeConnector,
        WatchListConnector,
      ],
    },
    HubGeneratorService,
    { provide: HUB_GENERATOR_GATEWAY, useExisting: HubGeneratorService },
    { provide: LEARNING_STORE, useClass: LearningStore },
    HubAgentLearningService,
    // 12-25: what the agent learned about writing; its runs read and add to it.
    { provide: AGENT_LESSONS_STORE, useClass: AgentLessonsStore },
    AgentLessonsService,
    { provide: HUB_LESSONS, useExisting: AgentLessonsService },
    // 12-23: the agent keeps the Roadmap in order, around what a product owner placed.
    { provide: ROADMAP_ORDER_STORE, useClass: RoadmapOrderStore },
    { provide: ROADMAP_ORDER_WRITER, useClass: LlmRoadmapOrderWriter },
    RoadmapOrderService,
    { provide: GENERATED_DRAFT_DECISIONS, useExisting: HubGeneratorService },
  ],
  exports: [
    ProductHubSettingsService,
    ProductHubAccessService,
    DecisionCardsService,
  ],
})
export class ProductHubModule {}
