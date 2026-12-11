import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AwsModule } from '../../aws/aws.module';
import { BotImagePublicController } from '../bot-image/bot-image-public.controller';
import { BotImageController } from '../bot-image/bot-image.controller';
import { BotImage } from '../entity/bot-image.entity';
import { BotImageService } from '../bot-image/bot-image.service';
import { NotificationModule } from '../../notification/notification.module';
import { WaUnansweredQuestion } from '../../whatsapp/entity/wa-unanswered-question.entity';
import { ChatbotModule } from '../chatbot.module';
import { ChatbotPageAccess } from '../entity/chatbot-page-access.entity';
import { ChatbotPage } from '../entity/chatbot-page.entity';
import { Chatbot } from '../entity/chatbot.entity';
import { ChatbotDomain } from '../entity/chatbot-domain.entity';
import { WidgetSite } from '../entity/widget-site.entity';
import {
  BotPageDomainController,
  BotPageDomainPublicController,
} from './bot-page-domain.controller';
import { BotPageDomainService } from './bot-page-domain.service';
import { WidgetSitesService } from './widget-sites.service';
import { BotPageAccessService } from './bot-page-access.service';
import { BotPageAdminController } from './bot-page-admin.controller';
import { BotPageGuardMiddleware } from './bot-page-guard.middleware';
import { BotPageOtpService } from './bot-page-otp.service';
import { WaSignInService } from './wa-sign-in.service';
import { BotPagePublicController } from './bot-page-public.controller';
import { WidgetPublicController } from './widget-public.controller';
import { LeadAlertService } from './lead-alert.service';
import { BotPagePublicService } from './bot-page-public.service';
import { BotPageRateLimitService } from './bot-page-rate-limit.service';
import { BotPageVisitorService } from './bot-page-visitor.service';
import { BotPageService } from './bot-page.service';
import { TurnstileService } from './turnstile.service';
import { LibraryWelcomeMedia, WELCOME_MEDIA_SOURCE } from './welcome-media';
import { StartCardsService } from './start-cards.service';

/**
 * The bot page (Agents v2, chunk 12b): a bot's branded chat link, the Bot page tab behind it, and
 * the public API a visitor's browser talks to. A channel like WhatsApp: it imports ChatbotModule and
 * hands each message to the engine; ChatbotModule knows nothing about it.
 *
 * Unanswered questions go to `wa_unanswered_questions` (it has no foreign keys, and the dashboard's
 * Unanswered tab reads it), with the shared store's conversation and message ids.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChatbotPage,
      ChatbotPageAccess,
      Chatbot,
      WaUnansweredQuestion,
      BotImage,
      WidgetSite,
      ChatbotDomain,
    ]),
    JwtModule.register({}),
    ChatbotModule,
    AwsModule,
    NotificationModule,
  ],
  controllers: [
    BotPageAdminController,
    BotPagePublicController,
    WidgetPublicController,
    BotImageController,
    BotImagePublicController,
    BotPageDomainController,
    BotPageDomainPublicController,
  ],
  providers: [
    BotPageService,
    // CP1: the welcome's picture or sound, from MM1's library ("What it can send").
    { provide: WELCOME_MEDIA_SOURCE, useClass: LibraryWelcomeMedia },
    // The start cards of a new chat: automatic, or the owner's choice.
    StartCardsService,
    BotPageAccessService,
    BotPageRateLimitService,
    BotPageVisitorService,
    BotPageOtpService,
    // WA-C §4: signing in by a WhatsApp message (also provided to the WhatsApp module).
    WaSignInService,
    TurnstileService,
    BotPagePublicService,
    BotImageService,
    LeadAlertService,
    WidgetSitesService,
    BotPageDomainService,
  ],
  // The access service too: onboarding's publish (chunk 20a) writes the page's list through it.
  // The image service: onboarding stores the logo it found through it (chunk 20d).
  exports: [
    BotPageService,
    BotPageAccessService,
    BotImageService,
    BotPagePublicService,
  ],
})
export class BotPageModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(BotPageGuardMiddleware).forRoutes(BotPagePublicController);
  }
}
