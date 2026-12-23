import { ChecklistService } from './home/checklist.service';
import { AnswerRowsService } from './home/answer-rows.service';
import { Module } from '@nestjs/common';
import { ChatbotTemplateInstall } from './entity/chatbot-template-install.entity';
import { TemplateController } from './templates/template.controller';
import { DemosController } from './demos/demos.controller';
import { DemosService } from './demos/demos.service';
import { PlanService } from './templates/plan.service';
import { TemplateAdminController } from './templates/template-admin.controller';
import { TemplateAdminService } from './templates/template-admin.service';
import { TemplateCheckService } from './templates/template-check.service';
import { TemplateSafetyFixService } from './templates/template-safety-fix.service';
import { TemplateRegistryService } from './templates/template-registry.service';
import { AssistantTemplate } from './entity/assistant-template.entity';
import { SetupAnswersService } from './templates/setup-answers.service';
import { TemplateService } from './templates/template.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatbotModule } from '../chatbot/chatbot.module';
import { Chatbot } from '../chatbot/entity/chatbot.entity';
import { ChatbotDocument } from '../chatbot/entity/chatbot-document.entity';
import { ChatbotMember } from '../chatbot/entity/chatbot-member.entity';
import { AiModule } from '../ai/ai.module';
import { BotPageModule } from '../chatbot/bot-page/bot-page.module';
import { KnowledgeBaseModule } from '../knowledge-base/knowledge-base.module';
import { BotDraftController } from './controller/bot-draft.controller';
import { DraftToolsController } from './controller/draft-tools.controller';
import { WorkingCopyController } from './controller/working-copy.controller';
import { WorkingCopyService } from './working-copy/working-copy.service';
import { BlankChatbotService } from './blank/blank-chatbot.service';
import { LibraryTemplateService } from './templates/library-template.service';
import { CopilotService } from './copilot/copilot.service';
import { SAFETY_APPLY_CHECK } from './working-copy/safety-apply-check';
import { JudgedSafetyApplyCheck } from './working-copy/judged-safety-apply-check';
import { CrisisSuiteService } from './checkup/crisis-suite.service';
import { CrisisSuiteController } from './checkup/crisis-suite.controller';
import { SafetyPackReleaseController } from './safety-pack/releases/safety-pack-release.controller';
import { SafetyPackReleaseService } from './safety-pack/releases/safety-pack-release.service';
import { BotDraftLikelyService } from './service/bot-draft-likely.service';
import { DraftChangeService } from './service/draft-change.service';
import { ChatbotChangesController } from './controller/chatbot-changes.controller';
import { AssistantHomeController } from './home/assistant-home.controller';
import { SafetyRulesController } from './home/safety-rules.controller';
import { SafetyRulesService } from './home/safety-rules.service';
import { ChecklistSummaryController } from './home/checklist-summary.controller';
import { OnboardingMetricsController } from './onboarding/onboarding-metrics.controller';
import { OnboardingMetricsService } from './onboarding/onboarding-metrics.service';
import { AssistantHomeService } from './home/assistant-home.service';
import { ChangeService } from './home/change.service';
import { SourcesService } from './home/sources.service';
import { HomeListsService } from './home/home-lists.service';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { ScorecardController } from './scorecard/scorecard.controller';
import { GapsController } from './gaps/gaps.controller';
import { GapsService } from './gaps/gaps.service';
import { ScorecardService } from './scorecard/scorecard.service';
import { SuccessMeasureService } from './scorecard/success-measure.service';
import { ChatbotMessageFeedback } from '../chatbot/entity/chatbot-message-feedback.entity';
import { CRAWL_LEARNER } from './crawl/site-crawl.service';
import { BotDraftPreviewService } from './service/bot-draft-preview.service';
import { BotDraftPublishService } from './service/bot-draft-publish.service';
import { BotDraftSessionService } from './service/bot-draft-session.service';
import { SiteCrawlService } from './crawl/site-crawl.service';
import { BotDraftEntity } from './entity/bot-draft.entity';
import {
  ChatbotCheckupCase,
  ChatbotCheckupResult,
  ChatbotCheckupRun,
} from './entity/chatbot-checkup.entity';
import { CheckupController } from './checkup/checkup.controller';
import { CheckupService } from './checkup/checkup.service';
import { DraftCheckupService } from './checkup/draft-checkup.service';
import { CheckupCasesService } from './checkup/checkup-cases.service';
import { BotDraftEventsService } from './service/bot-draft-events.service';
import { BotDraftService } from './service/bot-draft.service';

/**
 * Agent-first onboarding (Agents v2, chunk 20a): the draft an owner builds with the builder agent,
 * the website crawl that fills it, and publishing it as a chatbot with its bot page. Its own module
 * because publishing reaches into both ChatbotModule and BotPageModule (which imports ChatbotModule).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      BotDraftEntity,
      Chatbot,
      ChatbotMember,
      ChatbotDocument,
      ChatbotCheckupCase,
      ChatbotCheckupRun,
      ChatbotCheckupResult,
      ChatbotMessageFeedback,
      ChatbotTemplateInstall,
      AssistantTemplate,
    ]),
    ChatbotModule,
    BotPageModule,
    KnowledgeBaseModule,
    AiModule,
    WhatsAppModule,
  ],
  controllers: [
    BotDraftController,
    DraftToolsController,
    // Stage 3: the working copy, templates and Copilot's sources.
    WorkingCopyController,
    ChatbotChangesController,
    AssistantHomeController,
    // GR1: Settings → Safety rules.
    SafetyRulesController,
    ChecklistSummaryController,
    OnboardingMetricsController,
    CheckupController,
    // Stage 4: the per-language crisis check the go-live gate reads.
    CrisisSuiteController,
    // Stage 9: safety pack releases (Ally curators).
    SafetyPackReleaseController,
    ScorecardController,
    GapsController,
    TemplateController,
    DemosController,
    // Assistants admin → Templates (Ally staff).
    TemplateAdminController,
  ],
  providers: [
    BotDraftService,
    BotDraftEventsService,
    SiteCrawlService,
    BotDraftSessionService,
    BotDraftPublishService,
    // SB1: chat with the assistant while building it.
    BotDraftPreviewService,
    BotDraftLikelyService,
    DraftChangeService,
    AssistantHomeService,
    SafetyRulesService,
    ChangeService,
    SourcesService,
    HomeListsService,
    ScorecardService,
    // Good Bots phase 2: the success measure the Scorecard leads with.
    SuccessMeasureService,
    GapsService,
    CheckupService,
    DraftCheckupService,
    CheckupCasesService,
    CrisisSuiteService,
    SafetyPackReleaseService,
    // Use-case templates (T1).
    TemplateService,
    DemosService,
    PlanService,
    TemplateRegistryService,
    SetupAnswersService,
    ChecklistService,
    OnboardingMetricsService,
    AnswerRowsService,
    TemplateAdminService,
    TemplateSafetyFixService,
    TemplateCheckService,
    // Stage 3: Create and Build.
    WorkingCopyService,
    BlankChatbotService,
    LibraryTemplateService,
    CopilotService,
    // Stage 4: patterns first, then the model judge and the crisis check, failing closed.
    { provide: SAFETY_APPLY_CHECK, useClass: JudgedSafetyApplyCheck },
    // CREDITS_GATE comes from the global BillingModule (LedgerCreditsGate, stage 6). Every
    // injection is optional: without it everything is available (the stage 1 stub's answer).
    // The crawl hands each batch of pages to the builder's fact extraction.
    { provide: CRAWL_LEARNER, useExisting: BotDraftSessionService },
  ],
  // AssistantHomeService and WorkingCopyService: the assistant copilot's config registry writes
  // through them (book plan P4).
  exports: [
    SourcesService,
    ChecklistService,
    // AF2 step 4: the Copilot's settle_gap runs through it.
    GapsService,
    // Book plan P5: the interview reads a template start's open questions.
    TemplateRegistryService,
    // AF2 step 4: the Copilot's create_bot reads the new bot's description through it.
    BotDraftSessionService,
    BotDraftService,
    SiteCrawlService,
    AssistantHomeService,
    WorkingCopyService,
    // OX1 P1a: the copilot's set_test_questions runs through it.
    CheckupCasesService,
    // AF2 step 4: the copilot's edit_checkup answers a question and keeps suggestions.
    DraftCheckupService,
    // SS1 S10: the template upgrade runs the checkup again.
    CheckupService,
    // Good Bots phase 2: the config registry runs it on every change the copilot proposed.
    SAFETY_APPLY_CHECK,
    // Good Bots phase 2: the copilot's set_quick_replies runs through it.
    HomeListsService,
    // Good Bots phase 2: the copilot's catch-up gives the success measure's number.
    SuccessMeasureService,
    // Good Bots: the copilot module registers the template lever presets' writer and reader.
    TemplateService,
    TemplateAdminService,
    // MESH3-FX A: the recipe's safety-model guard and dress rehearsal run the crisis suite.
    CrisisSuiteService,
    SafetyRulesService,
  ],
})
export class BotDraftModule {}
