import { SwitchStatesService } from './safety/switch-states.service';
import { AwsModule } from '../aws/aws.module';
import { ChatbotMedia } from './entity/chatbot-media.entity';
import { MediaLibraryController } from './media/media-library.controller';
import { MediaLibraryService } from './media/media-library.service';
import { MediaDeliveryService } from './media/media-delivery.service';
import { SendMediaTool } from './agent-tools/send-media.tool';
import { CareTeamController } from './care-team/care-team.controller';
import { SessionService } from './sessions/session.service';
import { PracticeModelService } from './sessions/practice-model.service';
import { OutputScreenService } from './safety/output-screen.service';
import { HelperRunnerService } from '../shelf/helpers/helper-runner.service';
import { HelperSummaryService } from '../shelf/helpers/helper-summary.service';
import { RiskAskService } from './risk-ladder/risk-ask.service';
import { SessionResultsService } from './sessions/session-results.service';
import { SessionSuggestService } from './sessions/session-suggest.service';
import { CareTeamService } from './care-team/care-team.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module';
import { LlmModule } from '../llm/llm.module';
import { PromptModule } from '../prompt/prompt.module';
import { ChatbotExactAnswers } from './exact-answers/chatbot-exact-answers.entity';
import { ChatbotExactAnswersService } from './exact-answers/chatbot-exact-answers.service';
import { GlobalSettings } from '../settings/entity/global-settings.entity';
import { GlobalSettingsRepository } from '../settings/repository/global-settings.repository';
import { WaKeywordTemplate } from '../whatsapp/entity/wa-keyword-template.entity';
import { ConnectorRegistry } from './connector/connector-registry';
import { ChatbotController } from './controller/chatbot.controller';
import { ConnectorController } from './controller/connector.controller';
import { AgentRuntimeRunner } from './engine/agent-runtime-runner.service';
import { ChatbotEngineService } from './engine/chatbot-engine.service';
import { ChatbotAudience } from './entity/chatbot-audience.entity';
import { ChatbotDocument } from './entity/chatbot-document.entity';
import { ChatbotMember } from './entity/chatbot-member.entity';
import { Chatbot } from './entity/chatbot.entity';
import { Connector } from './entity/connector.entity';
import { ChatbotContactIdentity } from './entity/chatbot-contact-identity.entity';
import { ChatbotContact } from './entity/chatbot-contact.entity';
import { ChatbotConversation } from './entity/chatbot-conversation.entity';
import { ChatbotMessage } from './entity/chatbot-message.entity';
import { AgentRuntimeAlertThrottle } from './service/agent-runtime-alert-throttle.service';
import { ChatbotAccessService } from './service/chatbot-access.service';
import { RecipeKnowledgeModule } from 'src/llm/router/recipe/recipe-knowledge.module';
import { CostLockService } from './service/cost-lock.service';
import { ChatbotAudienceService } from './service/chatbot-audience.service';
import { ChatbotReplyService } from './service/chatbot-reply.service';
import { ChatbotSettingsService } from './service/chatbot-settings.service';
import { ChatbotService } from './service/chatbot.service';
import { KnowledgeBaseModule } from '../knowledge-base/knowledge-base.module';
import { KnowledgeBookController } from './knowledge/knowledge-book.controller';
import { KnowledgeBookRegroupController } from './knowledge/knowledge-book-regroup.controller';
import { KnowledgeTesterService } from './knowledge/knowledge-tester.service';
import { ConnectorService } from './service/connector.service';
import { ConversationService } from './service/conversation.service';
import { AlertOutboxService } from './safety/alert-outbox.service';
import { AssistantsMonitoringService } from './safety/assistants-monitoring.service';
import { CrisisAlertService } from './safety/crisis-alert.service';
import { RiskCaseReportService } from './safety/risk/risk-case-report.service';
import { LateCrisisService } from './safety/late-crisis.service';
import { GoLiveController } from './safety/go-live.controller';
import { CrisisNumbersController } from './crisis-numbers/crisis-numbers.controller';
import { CrisisNumbersService } from './crisis-numbers/crisis-numbers.service';
import { GoLiveGateService } from './safety/go-live-gate.service';
import { GoLiveBackfillService } from './safety/go-live-backfill.service';
import { SafetyStateService } from './safety/safety-state.service';
import { CrisisBackfillService } from './safety/crisis-backfill.service';
import { HandoverService } from './handover/handover.service';
import { InboxEventsService } from './inbox/inbox-events.service';
import { InboxController } from './inbox/inbox.controller';
import { InboxService } from './inbox/inbox.service';
import { NotificationModule } from '../notification/notification.module';
import { AgentGatewayController } from './agent-tools/agent-gateway.controller';
import { AgentGatewayService } from './agent-tools/agent-gateway.service';
import { ActionPartsService } from './actions/action-parts.service';
import { ActionTokenService } from './actions/action-token.service';
import { ActionsService } from './actions/actions.service';
import { AgentRunTokenService } from './agent-tools/agent-run-token.service';
import { HandOverTool } from './agent-tools/hand-over.tool';
import { ListConsentService } from './agent-tools/list-consent.service';
import { ListToolsService } from './agent-tools/list-tools.service';
import { AGENT_GATEWAY_TOOLS, AgentToolRegistry } from './agent-tools/tools';
import { SendSourceFileTool } from './agent-tools/send-source-file.tool';
import { ToolRun } from './entity/tool-run.entity';
import { MemoryEntry } from './entity/memory-entry.entity';
import { MemoryService } from './memory/memory.service';
import { SummaryService } from './memory/summary.service';
import { Collection } from './entity/collection.entity';
import { CollectionConstraint } from './entity/collection-constraint.entity';
import { CollectionView } from './entity/collection-view.entity';
import { PeopleService } from './tables/people.service';
import {
  AssistantSentence,
  SentenceFiring,
} from './entity/assistant-sentence.entity';
import { SentencesService } from './sentences/sentences.service';
import { EngineClockService } from './sentences/engine-clock';
import { RulesController } from './sentences/rules.controller';
import { RulesOwnerService } from './sentences/rules-owner.service';
import { SteeringService } from './sentences/steering.service';
import { CollectionField } from './entity/collection-field.entity';
import { CollectionRecord } from './entity/collection-record.entity';
import { RecordEvent } from './entity/record-event.entity';
import { RecordLink } from './entity/record-link.entity';
import { ListController } from './lists/list.controller';
import { ListCsvService } from './lists/list-csv.service';
import { ListDefinitionsService } from './lists/list-definitions.service';
import { ListOwnerService } from './lists/list-owner.service';
import { ListRecordsService } from './lists/list-records.service';
import { ChatbotInvite } from './entity/chatbot-invite.entity';
import { ResponderAgreement } from './entity/responder-agreement.entity';
import { ChatbotMembersService } from './members/chatbot-members.service';
import { ChatbotInvitesService } from './members/chatbot-invites.service';
import { ResponderAgreementService } from './members/responder-agreement.service';
import {
  AssistantMembersController,
  ChatbotTeamController,
  PublicAssistantInvitesController,
} from './members/chatbot-team.controller';

import { AssistantRetentionService } from './privacy/assistant-retention.service';
import { CustomerErasureService } from './privacy/customer-erasure.service';
import { ChatPrivacyService } from './privacy/chat-privacy.service';
import { MemoryConsentService } from './privacy/memory-consent.service';
import { AnswerConflictService } from './knowledge/answer-conflict.service';
import { KnowledgeFreshnessService } from './knowledge/knowledge-freshness.service';
import { SafetyTranslationsService } from './languages/safety-translations.service';
import { QuickReplyCopyService } from './quick-replies/quick-reply-copy.service';
import { ChatbotSharingService } from './sharing/chatbot-sharing.service';
import {
  ChatbotKnowledgeController,
  KnowledgePoolController,
} from './sharing/chatbot-knowledge.controller';
import { StaffAssistantsController } from './sharing/staff-assistants.controller';
import { LlmAgentModule } from '../llm-agent/llm-agent.module';
import { ChatbotAccessGrant } from './entity/chatbot-access-grant.entity';
import { ChatbotStaffView } from './entity/chatbot-staff-view.entity';
import { ChatbotStaffAccessService } from './staff/chatbot-staff-access.service';
import { RunModeStaffService } from './run-mode/run-mode-staff.service';
import { AgeCheckService } from './age-check/age-check.service';
import {
  ChatbotStaffAccessController,
  StaffChatbotsController,
} from './staff/chatbot-staff-access.controller';
import { RedTeamController } from './safety/red-team/red-team.controller';
import { RedTeamService } from './safety/red-team/red-team.service';

/**
 * Chatbots: configurable bots reached through connectors.
 *
 * Channel-agnostic by construction — nothing here imports a channel. Channels (the WhatsApp module
 * today) import THIS module: they register their connector type with ConnectorRegistry, resolve the
 * bot a message is for with ConnectorService, and hand the message to ChatbotEngineService, which
 * decides the reply without sending or storing anything.
 *
 * `GlobalSettingsRepository` is registered locally because SettingsModule does not export it; a
 * TypeORM repository is a stateless wrapper over the shared DataSource, so a second instance is safe.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChatbotExactAnswers,
      Chatbot,
      ChatbotMember,
      ChatbotAudience,
      ChatbotDocument,
      Connector,
      ChatbotContact,
      ChatbotContactIdentity,
      ChatbotConversation,
      ChatbotMessage,
      ToolRun,
      MemoryEntry,
      // Lists (chunk 5a).
      Collection,
      CollectionField,
      CollectionConstraint,
      CollectionRecord,
      RecordLink,
      RecordEvent,
      // TE1: views over a list, and the owner's rules.
      CollectionView,
      AssistantSentence,
      SentenceFiring,
      WaKeywordTemplate,
      GlobalSettings,
      // Team invites and the responder agreement (Stage 1b).
      ChatbotInvite,
      ResponderAgreement,
      // Stage 8: owners' grants to Ally staff, and the staff view log.
      ChatbotAccessGrant,
      ChatbotStaffView,
      // The media library (MM1).
      ChatbotMedia,
    ]),
    AiModule,
    PromptModule,
    LlmModule,
    KnowledgeBaseModule,
    // The inbox's "nobody opened it" email (chunk 11a).
    NotificationModule,
    // Stage 5: the knowledge conflict judge.
    LlmAgentModule,
    // S3 for the media library, inbox attachments, and retention and erasure of stored files.
    // Their S3Service is @Optional, so without this import it was silently undefined.
    AwsModule,
    // MESH3-FX A: the agent runner reads the bot's embedding model and re-reads missing documents.
    RecipeKnowledgeModule,
  ],
  controllers: [
    RulesController,
    ChatbotController,
    // The media library, "What it can send" (MM1).
    MediaLibraryController,
    ConnectorController,
    InboxController,
    AgentGatewayController,
    ListController,
    // The team: remove, leave, transfer, invites, responder agreement (Stage 1b).
    ChatbotTeamController,
    AssistantMembersController,
    PublicAssistantInvitesController,
    // Customer data, knowledge and sharing (stage 5).
    ChatbotKnowledgeController,
    KnowledgeBookController,
    KnowledgeBookRegroupController,
    KnowledgePoolController,
    StaffAssistantsController,
    // Stage 8: staff read-only view (owner grants + who looked; staff search).
    ChatbotStaffAccessController,
    StaffChatbotsController,
    RedTeamController,
    // Safety core (stage 4): go-live checklist, safety terms, unpublish backfill.
    GoLiveController,
    CrisisNumbersController,
    // MD1: a care-team assistant's clinical approval and crisis procedure.
    CareTeamController,
  ],
  providers: [
    // FX21 (TA-9): every switch and its state, for the Launch page.
    SwitchStatesService,
    CrisisNumbersService,
    ChatbotExactAnswersService,
    CareTeamService,
    // Assistant book P8: the retrieval tester (K8).
    KnowledgeTesterService,
    GlobalSettingsRepository,
    ConnectorRegistry,
    ChatbotAccessService,
    // Assistant book P6: the Author's cost lock on the form's own routes.
    CostLockService,
    ChatbotAudienceService,
    ChatbotSettingsService,
    ChatbotReplyService,
    ChatbotEngineService,
    AgentRuntimeRunner,
    // SS1: guided single sessions and their anonymous results (both inert unless switched on).
    SessionService,
    // Good Bots phase 5: the practice step's model calls.
    PracticeModelService,
    // Good Bots phase 5: the output screen (inert unless GOOD_BOTS_OUTPUT_SCREEN_ENABLED is on).
    OutputScreenService,
    // MESH5: the starter helpers run inside the engine's answer (off unless MESH_HELPERS_ENABLED).
    HelperRunnerService,
    HelperSummaryService,
    // Good Bots phase 5: the risk ladder's ask-first question, waiting for its answer.
    RiskAskService,
    SessionResultsService,
    SessionSuggestService,
    ConnectorService,
    ChatbotService,
    AgentRuntimeAlertThrottle,
    ConversationService,
    InboxEventsService,
    InboxService,
    HandoverService,
    // Crisis flags, the alert outbox and the one-minute job (assistants build, stage 1b).
    AlertOutboxService,
    AssistantsMonitoringService,
    CrisisAlertService,
    // RX1 A5: "this safety reply was wrong", from the Inbox.
    RiskCaseReportService,
    CrisisBackfillService,
    // WA-A §0a: a crisis verdict that arrives after the reply still flags and alerts.
    LateCrisisService,
    // Safety core (stage 4): the go-live gate on every path, and the D10 backfill.
    SafetyStateService,
    GoLiveGateService,
    GoLiveBackfillService,
    // The agent's tool gateway (chunk 3b). A new tool is one provider here, listed below.
    AgentRunTokenService,
    AgentGatewayService,
    HandOverTool,
    SendSourceFileTool,
    // MM1: the media library, its tool and what each reply carries.
    MediaLibraryService,
    MediaDeliveryService,
    SendMediaTool,
    {
      provide: AGENT_GATEWAY_TOOLS,
      // WA-A §2: send_source_file, opt-in per assistant like hand_over. MM1: send_media, on while
      // the library has published, active items.
      useFactory: (
        handOver: HandOverTool,
        sendFile: SendSourceFileTool,
        sendMedia: SendMediaTool,
      ) => [handOver, sendFile, sendMedia],
      inject: [HandOverTool, SendSourceFileTool, SendMediaTool],
    },
    AgentToolRegistry,
    ListToolsService,
    ListConsentService,
    // Act by tap (BT1): tokens, the parts a reply carries, and taps answered in code.
    ActionTokenService,
    ActionPartsService,
    ActionsService,
    // Lists (chunk 5a): the engine 6's tools and 5b's screens use.
    ListRecordsService,
    ListDefinitionsService,
    PeopleService,
    SentencesService,
    SteeringService,
    EngineClockService,
    RulesOwnerService,
    ListCsvService,
    // The owner's Lists section (chunk 5b): ready-made lists, Repeat weekly, switches.
    ListOwnerService,
    // Memory, light (chunk 8a): what it remembers about each person, and the rolling summary.
    MemoryService,
    SummaryService,
    // The team (Stage 1b).
    ChatbotMembersService,
    ChatbotInvitesService,
    ResponderAgreementService,
    // Customer data, knowledge and sharing (stage 5).
    AssistantRetentionService,
    CustomerErasureService,
    ChatPrivacyService,
    MemoryConsentService,
    AnswerConflictService,
    KnowledgeFreshnessService,
    SafetyTranslationsService,
    QuickReplyCopyService,
    ChatbotSharingService,
    // Stage 8: the staff read-only view (ChatbotAccessService takes it optionally).
    ChatbotStaffAccessService,
    RedTeamService,
    RunModeStaffService,
    // Good Bots phase 5: a contact's place in the age check (the engine takes it optionally).
    AgeCheckService,
  ],
  exports: [
    ChatbotSharingService,
    RulesOwnerService,
    ChatbotExactAnswersService,
    CostLockService,
    // MM1: the bot page and WhatsApp send a reply's library file; CP1's welcome reads an item.
    MediaLibraryService,
    MediaDeliveryService,
    // SS1: the Scorecard's session results and the copilot's session checks.
    SessionService,
    SessionResultsService,
    // AF2 step 4: the copilot's run_test shows which passages a question finds.
    KnowledgeTesterService,
    // The Checkup (chunk 20a-2) asks questions through Preview's path.
    ChatbotService,
    ConnectorRegistry,
    ConnectorService,
    ChatbotAccessService,
    ChatbotSettingsService,
    ChatbotReplyService,
    ChatbotEngineService,
    AgentRuntimeAlertThrottle,
    ConversationService,
    // Channels report each decision and deliver the team's replies (chunk 11a).
    HandoverService,
    CrisisAlertService,
    AlertOutboxService,
    InboxEventsService,
    // Stage 4: publish and the page toggle go through the same go-live gate.
    GoLiveGateService,
    SafetyStateService,
    // The assistant home's WhatsApp audience list (chunk 20d-2).
    ChatbotAudienceService,
    // Lists (chunk 5a).
    ListRecordsService,
    ListDefinitionsService,
    // AF3-R: the Copilot's "Needs you" reads the Inbox's own counts.
    InboxService,
    PeopleService,
    SentencesService,
    SteeringService,
    // Use-case templates install lists through it (T1).
    ListOwnerService,
    // The bot page's confirmation card reads the record a reply booked (chunk 6b).
    ListToolsService,
    // Channels redeem taps and build a reply's chips and cards (BT1).
    ActionsService,
    // WA-B §4: a reminder's Change and Cancel become BT1 taps.
    ActionTokenService,
    ActionPartsService,
    // Channels apply memory after a reply (chunk 8a).
    MemoryService,
    SummaryService,
    // The home's team list replaces the team through it (Stage 1b).
    ChatbotMembersService,
    // OX1 P1a: the copilot's manage_team invites through it.
    ChatbotInvitesService,
    // Stage 5: the WhatsApp retention task delegates to the per-chatbot sweep; the engine, the bot
    // page and WhatsApp inbound reach erase, consent, conflicts and languages through these.
    AssistantRetentionService,
    CustomerErasureService,
    ChatPrivacyService,
    MemoryConsentService,
    AnswerConflictService,
    KnowledgeFreshnessService,
    SafetyTranslationsService,
    QuickReplyCopyService,
  ],
})
export class ChatbotModule {}
