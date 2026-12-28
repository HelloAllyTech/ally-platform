import { CopilotAcross } from 'src/copilot-core/across/copilot-across.service';
import { CopilotReports } from 'src/copilot-core/reports/copilot-reports.service';
import { CopilotScheduleService } from 'src/copilot-core/reports/copilot-schedule.service';
import { BehaviourDiffService } from 'src/copilot-core/releases/behaviour-diff.service';
import { CopilotReleases } from 'src/copilot-core/releases/copilot-releases.service';
import { DiffCapService } from 'src/copilot-core/releases/diff-cap';
import { ReleaseGate } from 'src/copilot-core/releases/release-gate';
import { ReleaseService } from 'src/copilot-core/releases/release.service';
import { NeedsYouService } from 'src/copilot-core/reports/needs-you';
import { CrossBotScopeService } from 'src/copilot-core/across/cross-bot-scope';
import { VERIFY_BINDINGS } from 'src/copilot-core/verify/verify-bindings';
import { BotPageModule } from 'src/chatbot/bot-page/bot-page.module';
import { PermissionService } from 'src/chatbot/access/permission/permission.service';
import { ReadinessService } from 'src/bot-draft/home/readiness/readiness';
import { CopilotMemoryService } from 'src/copilot-core/memory/copilot-memory.service';
import { Module } from '@nestjs/common';
import { ShelfModule } from 'src/shelf/shelf.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BotDraftModule } from 'src/bot-draft/bot-draft.module';
import { AiModule } from 'src/ai/ai.module';
import { ChatbotTemplateInstall } from 'src/bot-draft/entity/chatbot-template-install.entity';
import { ChatbotModule } from 'src/chatbot/chatbot.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { KnowledgeBaseModule } from 'src/knowledge-base/knowledge-base.module';
import { AssistantCopilotSession } from './entity/assistant-copilot-session.entity';
import { AssistantCopilotMessage } from './entity/assistant-copilot-message.entity';
import { AssistantCopilotDecisionNote } from './entity/assistant-copilot-decision-note.entity';
import { AssistantCopilotAccessGrant } from './entity/assistant-copilot-access-grant.entity';
import { AssistantCopilotVisit } from './entity/assistant-copilot-visit.entity';
import { AssistantChangeEvent } from './entity/assistant-change-event.entity';
import {
  AssistantCopilotMessageRepository,
  AssistantCopilotSessionRepository,
} from './repository/assistant-copilot.repository';
import { ChangeEventService } from './service/change-event.service';
import { ConfigRegistryService } from './service/config-registry.service';
import { MistakesService } from './mistakes/mistakes.service';
import { MistakesController } from './controller/mistakes.controller';
import { CheckReaderService } from './check/check-reader.service';
import { CheckController } from './controller/check.controller';
import { AssistantCopilotAccessService } from './service/assistant-copilot-access.service';
import { AssistantCopilotThreadService } from './service/assistant-copilot-thread.service';
import { AssistantCopilotKnowledgeService } from './service/assistant-copilot-knowledge.service';
import { AssistantCopilotMeteringService } from './service/assistant-copilot-metering.service';
import { AssistantCopilotCatchUpService } from './service/assistant-copilot-catch-up.service';
import { AssistantCopilotToolsService } from './service/assistant-copilot-tools.service';
import { AssistantCopilotOrchestratorService } from './service/assistant-copilot-orchestrator.service';
import { AssistantCopilotConfirmService } from './service/assistant-copilot-confirm.service';
import { VerifyJudgeService } from 'src/copilot-core/verify/verify-judge.service';
import { SetupReaderService } from 'src/copilot-core/relay/setup-reader.service';
import { CopilotGoLiveService } from './go-live/copilot-go-live.service';
import { VerifySimulatorService } from 'src/copilot-core/verify/verify-simulator.service';
import { AssistantCopilotBeforeAfterService } from './service/assistant-copilot-before-after.service';
import { ExactAnswerDraftService } from './service/exact-answer-draft.service';
import { AssistantCopilotController } from './controller/assistant-copilot.controller';
import { AssistantCopilotSupportController } from './controller/assistant-copilot-support.controller';
import { AssistantCopilotStatusController } from './controller/assistant-copilot-status.controller';
import { AssistantCopilotInterviewController } from './controller/assistant-copilot-interview.controller';
import { AssistantCopilotInterviewService } from './service/assistant-copilot-interview.service';
import { AssistantCopilotFirstWinService } from './service/assistant-copilot-first-win.service';
import { AssistantCopilotActionsService } from './service/assistant-copilot-actions.service';
import { TemplateUpgradeController } from './upgrade/template-upgrade.controller';
import { SessionScriptController } from './session/session-script.controller';
import { TemplateLeverService } from './template-levers/template-lever.service';
import { TemplateUpgradeService } from './upgrade/template-upgrade.service';
import { CopilotEvalModule } from './eval/copilot-eval.module';
import { AgentGatewayModule } from 'src/agent-gateway/agent-gateway.module';
import { CopilotCoreSharedModule } from 'src/copilot-core/copilot-core-shared.module';
import { CopilotGatewayController } from 'src/copilot-core/gateway/copilot-gateway.controller';
import { VerifyLoopService } from 'src/copilot-core/verify/verify-loop.service';
import { AnalyzeService } from 'src/copilot-core/analyze/analyze.service';
import { AnalyzeDatasetsService } from 'src/copilot-core/analyze/analyze-datasets.service';
import { CopilotAnalyzer } from 'src/copilot-core/analyze/analyze-tool';
import { CopilotUploads } from 'src/copilot-core/analyze/uploads';
import { CopilotGatewayService } from 'src/copilot-core/gateway/copilot-gateway.service';
import { CopilotLiveTestScreens } from 'src/copilot-core/gateway/screen-tools/live-test-screens.service';
import { VerifyCapService } from 'src/copilot-core/verify/verify-cap';
import { VerifySafetyService } from 'src/copilot-core/verify/verify-safety.service';
import { CopilotLiveScreens } from 'src/copilot-core/gateway/screen-tools/live-screens.service';
import { CopilotModelsService } from './models/copilot-models.service';
import { CopilotModelsController } from './models/copilot-models.controller';

/**
 * The assistant copilot (assistant book plan, P4): one saved copilot per assistant, the config
 * registry it writes through, and the unified change history the form shares. Billing is global
 * (credits gate, usage events, ledger); Redis is global.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      AssistantCopilotSession,
      AssistantCopilotMessage,
      AssistantCopilotDecisionNote,
      AssistantCopilotAccessGrant,
      AssistantCopilotVisit,
      AssistantChangeEvent,
      ChatbotTemplateInstall,
    ]),
    AiModule,
    BotDraftModule,
    ChatbotModule,
    LlmAgentModule,
    LlmUsageModule,
    PromptModule,
    // Assistant book P8: knowledge Undo from the History, and the copilot's knowledge tools (K10).
    KnowledgeBaseModule,
    // Good Bots phase 2: the copilot's evaluation set and the gate on its prompts.
    CopilotEvalModule,
    // AF1: the Copilot's new core (behind MANAGER_ENABLED): its gateway's idempotent writes and
    // the relay to ally-ai.
    AgentGatewayModule,
    CopilotCoreSharedModule,
    // MESH5: the designer adds a part through the shelf's path (a leaf module).
    ShelfModule,
    // AF2 step 4: the Copilot's chat page tools call the Share screen's own services.
    BotPageModule,
  ],
  controllers: [
    AssistantCopilotController,
    AssistantCopilotSupportController,
    AssistantCopilotStatusController,
    AssistantCopilotInterviewController,
    // SS1 S10: the upgrade from a single-session template to its guided-session version.
    TemplateUpgradeController,
    // SS1 S11: the step editor's live checks, and an owner's sign-off.
    SessionScriptController,
    // Good Bots phase 3: the mistakes checklist and Leave it.
    MistakesController,
    CheckController,
    // MESH4: the model and cost cards and the one section → part map.
    CopilotModelsController,
    // AF1: the core's gateway (`v1/internal/copilot`), called back by ally-ai with a run token.
    CopilotGatewayController,
  ],
  providers: [
    AssistantCopilotSessionRepository,
    AssistantCopilotMessageRepository,
    ChangeEventService,
    ConfigRegistryService,
    MistakesService,
    CheckReaderService,
    AssistantCopilotAccessService,
    AssistantCopilotThreadService,
    AssistantCopilotKnowledgeService,
    AssistantCopilotMeteringService,
    AssistantCopilotCatchUpService,
    AssistantCopilotToolsService,
    AssistantCopilotOrchestratorService,
    AssistantCopilotConfirmService,
    AssistantCopilotBeforeAfterService,
    ExactAnswerDraftService,
    AssistantCopilotInterviewService,
    AssistantCopilotFirstWinService,
    AssistantCopilotActionsService,
    TemplateUpgradeService,
    // Good Bots: template lever presets, written and read through the registry.
    TemplateLeverService,
    // MESH4: the Copilot's model and cost tools.
    CopilotModelsService,
    VerifyLoopService,
    ...VERIFY_BINDINGS,
    CopilotGatewayService,
    CopilotLiveTestScreens,
    // AF2 Part C: the safety reviewer (Ally's crisis suite and RX1) and the daily test cap.
    VerifySafetyService,
    VerifyCapService,
    CopilotLiveScreens,
    // AF2 Part C: the verify loop's simulator, and its judge and language reviewer.
    VerifySimulatorService,
    SetupReaderService,
    CopilotGoLiveService,
    VerifyJudgeService,
    // AF1 §7b–c: the permission catalogue and readiness, over the access service and the gate.
    PermissionService,
    ReadinessService,
    // AF1 §9: the Copilot's memory files (NOTES.md, BUILDER.md, ORG.md).
    CopilotMemoryService,
    // AF3-X: the sandbox (`analyze`): its runtime from the environment, and its datasets.
    { provide: AnalyzeService, useFactory: () => new AnalyzeService() },
    AnalyzeDatasetsService,
    CopilotAnalyzer,
    CopilotUploads,
    // AF3-M: one organisation's bots, through AF1's check, and their numbers.
    CrossBotScopeService,
    CopilotAcross,
    // AF3-R: reports, watches and "Needs you".
    NeedsYouService,
    CopilotScheduleService,
    // AF3-L: releases, the behaviour diff and the Publish gate.
    ReleaseService,
    DiffCapService,
    BehaviourDiffService,
    CopilotReleases,
    ReleaseGate,
    CopilotReports,
  ],
  exports: [
    ChangeEventService,
    ConfigRegistryService,
    // AF2 Part C: the verify loop's simulator and judge, for the loop that runs them.
    VerifySimulatorService,
    VerifyJudgeService,
    // MESH3-FX A: the recipe's dress rehearsal judges reply pairs with the compare judge.
    AssistantCopilotBeforeAfterService,
  ],
})
export class AssistantCopilotModule {}
