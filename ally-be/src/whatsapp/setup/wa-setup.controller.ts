import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CallerScopedRoute } from 'src/auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  AssistantScope,
  ChatbotRole,
} from 'src/chatbot/access/chatbot-role.decorator';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import {
  AskAllyDto,
  GupshupOwnCheckDto,
  GupshupOwnConnectDto,
  GupshupOwnRemoveWebhookDto,
  GupshupSignupDto,
  SetupOwnAppDto,
  SetupProgressDto,
  StartSetupDto,
} from '../dto/setup.dto';
import { WhatsAppBusinessNumberService } from '../service/whatsapp-business-number.service';
import {
  GupshupOwnOtherWebhook,
  SetupAdminView,
  SetupView,
  WaSetupService,
} from './wa-setup.service';

/**
 * WA-G §2: the guided WhatsApp setup (Share → On WhatsApp → Connect). Anyone on the assistant
 * can see where it is. Moving it is gated here as building (editors) and narrowed in the service
 * to owners, as connecting a number already is (`WhatsAppBusinessNumberService.connectManual`).
 */
@ApiTags('WhatsApp setup')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots/:id/whatsapp/setup')
@CallerScopedRoute()
export class WaSetupController {
  constructor(private readonly setups: WaSetupService) {}

  @Get()
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary:
      'The setup in progress (or the last one), and which routes are open',
  })
  async current(@Param('id', ParseUUIDPipe) chatbotId: string): Promise<{
    setup: SetupView | null;
    gupshupAvailable: boolean;
    gupshupOwnAvailable: boolean;
  }> {
    return {
      setup: await this.setups.current(chatbotId),
      gupshupAvailable: this.setups.gupshupAvailable(),
      gupshupOwnAvailable: this.setups.gupshupOwnAvailable(),
    };
  }

  @Post()
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Start the setup on a route, or carry on with it' })
  start(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: StartSetupDto,
  ): Promise<SetupView> {
    return this.setups.start(chatbotId, body);
  }

  @Patch('progress')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Where the person is, and what they answered' })
  progress(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: SetupProgressDto,
  ): Promise<SetupView> {
    return this.setups.saveProgress(chatbotId, body);
  }

  @Post('gupshup/connect-link')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: '"Connect with Meta": the sign-up link for a new window',
  })
  signup(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: GupshupSignupDto,
  ): Promise<{ link: string }> {
    return this.setups.openGupshupSignup(chatbotId, body);
  }

  @Post('own-app')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: "Connect from the organisation's own Meta app" })
  ownApp(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: SetupOwnAppDto,
  ): Promise<{
    setup: SetupView;
    callbackUrl: string | null;
    verifyToken: string | null;
  }> {
    return this.setups.connectOwnApp(chatbotId, body);
  }

  @Post('gupshup-own/check')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary:
      '"I already use Gupshup": check the app and key with Gupshup, and keep them',
  })
  gupshupOwnCheck(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: GupshupOwnCheckDto,
  ): Promise<{
    setup: SetupView;
    found: {
      number: string | null;
      name: string | null;
      business: string | null;
    };
  }> {
    return this.setups.checkGupshupOwn(chatbotId, {
      appId: body.appId.trim(),
      kind: body.kind,
      value: body.value.trim(),
      expiresOn: body.expiresOn,
    });
  }

  @Get('gupshup-own/webhooks')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary:
      "The client's app's other webhooks (null when Gupshup won't list them)",
  })
  gupshupOwnWebhooks(
    @Param('id', ParseUUIDPipe) chatbotId: string,
  ): Promise<{ others: GupshupOwnOtherWebhook[] | null }> {
    return this.setups.gupshupOwnWebhooks(chatbotId);
  }

  @Post('gupshup-own/webhooks/remove')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: "Remove one of the app's other webhooks, with the owner's yes",
  })
  gupshupOwnRemoveWebhook(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: GupshupOwnRemoveWebhookDto,
  ): Promise<{ others: GupshupOwnOtherWebhook[] | null }> {
    return this.setups.removeGupshupOwnWebhook(chatbotId, body);
  }

  @Post('gupshup-own/connect')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: "Add Ally's webhook to the client's app, or give the URL to paste",
  })
  gupshupOwnConnect(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: GupshupOwnConnectDto,
  ): Promise<{
    setup: SetupView;
    mode: 'api' | 'manual';
    callbackUrl: string | null;
  }> {
    return this.setups.connectGupshupOwn(chatbotId, body);
  }

  @Post('ask-ally')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: '"Ask Ally to do it for me"' })
  askAlly(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: AskAllyDto,
  ): Promise<SetupView> {
    return this.setups.askAlly(chatbotId, body);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Stop setting up' })
  async cancel(@Param('id', ParseUUIDPipe) chatbotId: string): Promise<void> {
    await this.setups.cancel(chatbotId);
  }
}

/**
 * WA-G §3: Ally admins' view (Assistants admin → Channels & numbers): every setup with the step
 * it waits on, and the Gupshup wallet. Platform admins only, checked in the services.
 */
@ApiTags('WhatsApp setup')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/whatsapp/setups')
@CallerScopedRoute()
export class WaSetupAdminController {
  constructor(
    private readonly setups: WaSetupService,
    private readonly numbers: WhatsAppBusinessNumberService,
  ) {}

  @Get()
  @AssistantScope('platform')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'Every WhatsApp setup in progress or recently ended',
  })
  list(): Promise<SetupAdminView[]> {
    return this.setups.adminList();
  }

  @Get('wallet/:numberId')
  @AssistantScope('platform')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: "The Gupshup wallet's balance, through one of its numbers",
  })
  async wallet(
    @Param('numberId', ParseUUIDPipe) numberId: string,
  ): Promise<{ wallet: { currency: string; balance: number } | null }> {
    return { wallet: await this.numbers.gupshupWallet(numberId) };
  }
}
