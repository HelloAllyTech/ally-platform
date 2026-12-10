import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module';
import { AwsModule } from '../aws/aws.module';
import { AppConfigService } from '../config/config.service';
import { KnowledgeBaseModule } from '../knowledge-base/knowledge-base.module';
import { PromptModule } from '../prompt/prompt.module';
import { RedisModule } from '../redis/redis.module';
import { Tenant } from '../tenant/entity/tenant.entity';
import { User } from '../user/entity/user.entity';
import {
  WhatsAppInboundConsumer,
  WhatsAppInboundDlqConsumer,
} from './consumer/whatsapp-inbound.consumer';
import { WhatsAppAdminController } from './controller/whatsapp-admin.controller';
import { WhatsAppBusinessNumberController } from './controller/whatsapp-business-number.controller';
import { WhatsAppConversationController } from './controller/whatsapp-conversation.controller';
import { WhatsAppPhoneMappingController } from './controller/whatsapp-phone-mapping.controller';
import { WhatsAppWebhookController } from './controller/whatsapp-webhook.controller';
import { WaBusinessNumber } from './entity/wa-business-number.entity';
import { WaContact } from './entity/wa-contact.entity';
import { WaConversation } from './entity/wa-conversation.entity';
import { WaKeywordTemplate } from './entity/wa-keyword-template.entity';
import { WaMessage } from './entity/wa-message.entity';
import { WaPhoneMapping } from './entity/wa-phone-mapping.entity';
import { WaUnansweredQuestion } from './entity/wa-unanswered-question.entity';
import { WhatsAppInboundProducer } from './producer/whatsapp-inbound.producer';
import { KbDocument } from '../knowledge-base/entity/kb-document.entity';
import { MetaWhatsAppProvider } from './provider/meta-whatsapp.provider';
import { WaAnalyticsRepository } from './repository/wa-analytics.repository';
import { WhatsAppAdminService } from './service/whatsapp-admin.service';
import { WhatsAppBusinessNumberService } from './service/whatsapp-business-number.service';
import { WhatsAppCredentialCipherService } from './service/whatsapp-credential-cipher.service';
import { WhatsAppConversationService } from './service/whatsapp-conversation.service';
import { WhatsAppIdentityService } from './service/whatsapp-identity.service';
import { WhatsAppPhoneMappingService } from './service/whatsapp-phone-mapping.service';
import { WhatsAppInboxSender } from './service/whatsapp-inbox-sender.service';
import { WhatsAppInboundService } from './service/whatsapp-inbound.service';
import { WhatsAppRateLimitService } from './service/whatsapp-rate-limit.service';
import { WhatsAppRetentionService } from './service/whatsapp-retention.service';
import { WhatsAppSchedulerRegistrationService } from './service/whatsapp-scheduler-registration.service';
import { WHATSAPP_PROVIDER } from './type/whatsapp-provider.interface';
import { GupshupWhatsAppProvider } from './provider/gupshup-whatsapp.provider';
import { WhatsAppProviderRouter } from './provider/whatsapp-provider.router';
import { GupshupPartnerClient } from './provider/gupshup-partner.client';
import { GupshupSelfServeClient } from './provider/gupshup-self-serve.client';
import { GupshupOwnAuthService } from './provider/gupshup-own-auth.service';
import { WaSetupService } from './setup/wa-setup.service';
import {
  WaSetupAdminController,
  WaSetupController,
} from './setup/wa-setup.controller';
import { NotificationModule } from '../notification/notification.module';
import { WhatsAppConnectorType } from './service/whatsapp-connector-type.service';
import { WaSharedStoreWriter } from './shared-store/wa-shared-store.writer';
import { ChatbotModule } from '../chatbot/chatbot.module';
import { WaStatusService } from './service/wa-status.service';
import { WaMediaService } from './service/wa-media.service';
import { Chatbot } from '../chatbot/entity/chatbot.entity';
import { Connector } from '../chatbot/entity/connector.entity';
import { OutboundNumberService } from './outbound/outbound-number.service';
import { OutboundJobsService } from './outbound/outbound-jobs.service';
import { MessageTemplatesService } from './outbound/templates/message-templates.service';
import { MessageTemplatesController } from './outbound/templates/message-templates.controller';
import { ConsentLedgerService } from './outbound/contacts/consent-ledger.service';
import { ContactsService } from './outbound/contacts/contacts.service';
import { ContactsController } from './outbound/contacts/contacts.controller';
import { SegmentService } from './outbound/contacts/segment.service';
import { EntryFactsService } from './outbound/uses/entry-facts.service';
import { OutboundSenderService } from './outbound/send/outbound-sender.service';
import { SessionCheckInService } from './outbound/uses/session-check-in.service';
import { FollowUpsService } from './outbound/uses/follow-ups.service';
import { OutboundActionsService } from './outbound/uses/outbound-actions.service';
import { FirstUsesService } from './outbound/uses/first-uses.service';
import { OutboundController } from './outbound/outbound.controller';
import { CampaignsController } from './campaigns/campaigns.controller';
import { CampaignsService } from './campaigns/campaigns.service';
import { CampaignJobsService } from './campaigns/campaign-jobs.service';
import { CampaignDraftService } from './campaigns/campaign-draft.service';
import { CampaignContextService } from './campaigns/campaign-context.service';
import { WaSignInService } from '../chatbot/bot-page/wa-sign-in.service';
import { WaSignInInboundService } from './sign-in/wa-sign-in-inbound.service';
import { LlmAgentModule } from '../llm-agent/llm-agent.module';

/**
 * WhatsApp: the first connector type for chatbots.
 *
 * Receives messages on Meta's webhook, works out which bot a number serves (ChatbotModule's
 * ConnectorService), handles what is WhatsApp-only — dedupe, consent/STOP, media, rate limits,
 * sending — and hands the message itself to ChatbotEngineService for the decision.
 *
 * The provider is bound behind the `WHATSAPP_PROVIDER` token rather than injected directly, so
 * swapping Meta for a BSP is one factory change and nothing downstream — the consumer, templates,
 * consent and retrieval are all provider-agnostic.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      WaContact,
      WaConversation,
      WaMessage,
      WaKeywordTemplate,
      WaUnansweredQuestion,
      WaPhoneMapping,
      WaBusinessNumber,
      Chatbot,
      Connector,
      // Counted (never written) by the settings screen's readiness check: an empty WhatsApp corpus
      // means every question is declined. The entity, not KnowledgeBaseModule's internals.
      KbDocument,
      // The User and Tenant ENTITIES, not their modules. Identity resolution needs one query
      // over `users.phone` and one name lookup, and importing UserModule for that would pull a
      // service graph this module has no other use for — src/user has a live circular-import DI
      // trap that makes a static import from it a boot failure rather than a code smell.
      User,
      Tenant,
    ]),
    AwsModule,
    AiModule,
    RedisModule,
    PromptModule,
    // WA-C: "Describe it" drafts a campaign with one model call.
    LlmAgentModule,
    KnowledgeBaseModule,
    ChatbotModule,
    // WA-G: "Ask Ally to do it for me" tells the team on Slack.
    NotificationModule,
  ],
  controllers: [
    WhatsAppWebhookController,
    WhatsAppAdminController,
    WhatsAppConversationController,
    WhatsAppPhoneMappingController,
    WhatsAppBusinessNumberController,
    // WA-B: Meta message templates.
    MessageTemplatesController,
    ContactsController,
    OutboundController,
    CampaignsController,
    // WA-G: the guided setup, and Ally admins' view of it.
    WaSetupController,
    WaSetupAdminController,
  ],
  providers: [
    // WA-A §3: delivery status per outgoing message.
    WaStatusService,
    // WA-A §1–2: voice notes (transcribed), images and documents in.
    WaMediaService,
    // WA-B: outbound (templates, contacts and consent, the send engine, first uses).
    OutboundNumberService,
    MessageTemplatesService,
    OutboundJobsService,
    ConsentLedgerService,
    SegmentService,
    EntryFactsService,
    ContactsService,
    OutboundSenderService,
    // SS1 S10: a guided session's one check-in.
    SessionCheckInService,
    // Good Bots phase 5: the Follow-ups lever's check-ins after a session.
    FollowUpsService,
    OutboundActionsService,
    FirstUsesService,
    CampaignsService,
    CampaignJobsService,
    CampaignDraftService,
    CampaignContextService,
    WaSignInService,
    WaSignInInboundService,
    WhatsAppRateLimitService,
    WhatsAppIdentityService,
    WhatsAppPhoneMappingService,
    WhatsAppCredentialCipherService,
    WhatsAppBusinessNumberService,
    WhatsAppConnectorType,
    WhatsAppInboundProducer,
    WhatsAppInboundService,
    // Sends the inbox's messages (chunk 11a).
    WhatsAppInboxSender,
    WaSharedStoreWriter,
    WhatsAppAdminService,
    WaAnalyticsRepository,
    WhatsAppConversationService,
    WhatsAppRetentionService,
    WhatsAppSchedulerRegistrationService,
    WhatsAppInboundConsumer,
    WhatsAppInboundDlqConsumer,
    MetaWhatsAppProvider,
    // WA-G: Gupshup numbers, and the router that picks Meta or Gupshup per number.
    GupshupWhatsAppProvider,
    GupshupPartnerClient,
    // WA-G2: an organisation's own Gupshup account.
    GupshupSelfServeClient,
    GupshupOwnAuthService,
    WhatsAppProviderRouter,
    WaSetupService,
    {
      provide: WHATSAPP_PROVIDER,
      // A factory rather than a plain class binding, so selecting a provider is a branch here
      // instead of a change at every injection site. WA-G: the router chooses per number, from the
      // number's own credentials; a number with no provider set (every Meta number, and the env
      // platform number) goes to Meta exactly as before.
      useFactory: (
        config: AppConfigService,
        router: WhatsAppProviderRouter,
      ) => {
        void config;
        return router;
      },
      inject: [AppConfigService, WhatsAppProviderRouter],
    },
  ],
  // The assistant home's quick replies (chunk 20d-2) go through the same service.
  exports: [WhatsAppAdminService],
})
export class WhatsAppModule {}
