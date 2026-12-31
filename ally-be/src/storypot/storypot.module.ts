import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from 'src/ai/ai.module';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { AwsModule } from 'src/aws/aws.module';
import { StorypotAdminController } from './controller/storypot-admin.controller';
import { StorypotWorkerController } from './controller/storypot-worker.controller';
import { StorypotController } from './controller/storypot.controller';
import { StorypotCreditAccount } from './entity/storypot-credit-account.entity';
import { StorypotCreditLedger } from './entity/storypot-credit-ledger.entity';
import { StorypotIngredient } from './entity/storypot-ingredient.entity';
import { StorypotMember } from './entity/storypot-member.entity';
import { StorypotCheckRun } from './entity/storypot-check-run.entity';
import { StorypotClaim } from './entity/storypot-claim.entity';
import { StorypotVideoEvent } from './entity/storypot-video-event.entity';
import { StorypotRenderJob } from './entity/storypot-render-job.entity';
import { StorypotVoiceClip } from './entity/storypot-voice-clip.entity';
import { StorypotOrgSettings } from './entity/storypot-org-settings.entity';
import { StorypotSetting } from './entity/storypot-setting.entity';
import { StorypotStaffAccessLog } from './entity/storypot-staff-access-log.entity';
import { StorypotSuggestion } from './entity/storypot-suggestion.entity';
import { StorypotVideoVersion } from './entity/storypot-video-version.entity';
import { StorypotOauthState } from './entity/storypot-oauth-state.entity';
import { StorypotSharePost } from './entity/storypot-share-post.entity';
import { StorypotShare } from './entity/storypot-share.entity';
import { StorypotSocialAccount } from './entity/storypot-social-account.entity';
import { StorypotPublicController } from './controller/storypot-public.controller';
import { StorypotAccountsService } from './service/storypot-accounts.service';
import { StorypotShareService } from './service/storypot-share.service';
import { CryptoService } from 'src/common/service/crypto.service';
import { StorypotVideo } from './entity/storypot-video.entity';
import { StorypotWebsiteRead } from './entity/storypot-website-read.entity';
import { StorypotAccessGuard } from './guard/storypot-access.guard';
import { StorypotWorkerGuard } from './guard/storypot-worker.guard';
import { StorypotAccessService } from './service/storypot-access.service';
import { StorypotApprovalService } from './service/storypot-approval.service';
import { StorypotCreditsService } from './service/storypot-credits.service';
import { StorypotIngredientsService } from './service/storypot-ingredients.service';
import { StorypotMailService } from './service/storypot-mail.service';
import { StorypotRenderService } from './service/storypot-render.service';
import { StorypotVoiceService } from './service/storypot-voice.service';
import { StorypotSettingsService } from './service/storypot-settings.service';
import { StorypotStaffService } from './service/storypot-staff.service';
import { StorypotStorageService } from './service/storypot-storage.service';
import { StorypotTeamService } from './service/storypot-team.service';
import { StorypotVideosService } from './service/storypot-videos.service';
import { StorypotWebsiteService } from './service/storypot-website.service';
import { StorypotWriterService } from './service/storypot-writer.service';

/**
 * Ally Storypot: organisations put in ingredients and get short animated videos.
 * Stands on general platform parts only (sign-in, organisations, toggles, files, email).
 * It imports nothing from Good Bots and must keep working if Good Bots is deleted.
 * Decisions and progress: docs/storypot/CONTEXT.md.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      StorypotOrgSettings,
      StorypotMember,
      StorypotCreditAccount,
      StorypotCreditLedger,
      StorypotIngredient,
      StorypotWebsiteRead,
      StorypotStaffAccessLog,
      StorypotSetting,
      StorypotVideo,
      StorypotVideoVersion,
      StorypotSuggestion,
      StorypotVoiceClip,
      StorypotRenderJob,
      StorypotClaim,
      StorypotCheckRun,
      StorypotVideoEvent,
      StorypotSocialAccount,
      StorypotOauthState,
      StorypotShare,
      StorypotSharePost,
    ]),
    AwsModule,
    // Writes each voice call to Ally's usage log. A small module with no other imports.
    LlmUsageModule,
    // The door to ally-ai, where Storypot's agent runs on Ally's shared AI layer.
    AiModule,
  ],
  controllers: [
    StorypotController,
    StorypotAdminController,
    StorypotWorkerController,
    StorypotPublicController,
  ],
  providers: [
    StorypotAccessGuard,
    StorypotWorkerGuard,
    StorypotAccessService,
    StorypotApprovalService,
    StorypotRenderService,
    StorypotVoiceService,
    StorypotCreditsService,
    StorypotIngredientsService,
    StorypotMailService,
    StorypotSettingsService,
    StorypotStaffService,
    StorypotStorageService,
    StorypotTeamService,
    StorypotVideosService,
    StorypotWebsiteService,
    StorypotWriterService,
    StorypotAccountsService,
    StorypotShareService,
    // The platform's AES-256-GCM helper, provided here so Storypot does not lean on the
    // module that also carries other products' parts.
    CryptoService,
  ],
})
export class StorypotModule {}
