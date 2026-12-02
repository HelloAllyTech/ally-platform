import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsDateString,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { CallerScopedRoute } from 'src/auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ChatbotRole } from 'src/chatbot/access/chatbot-role.decorator';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { CampaignAudience, CampaignVariable } from './campaign.types';
import { CampaignDraftService } from './campaign-draft.service';
import { CampaignsService } from './campaigns.service';

const userId = (): number | undefined =>
  Number(ExecutionManager.getUserId() ?? 0) || undefined;

export class CampaignTemplateDto {
  @IsString() @MaxLength(512) name!: string;
  @IsString() @MaxLength(16) language!: string;
  @IsOptional() @IsString() id?: string | null;
}

export class CampaignInputDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
  @ApiPropertyOptional() @IsOptional() @IsObject() audience?: CampaignAudience;
  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  template?: CampaignTemplateDto | null;
  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  variables?: Record<string, CampaignVariable>;
}

export class CampaignSendDto {
  @ApiPropertyOptional({
    description: 'Send at this time (ISO). Omit to send now.',
  })
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  @ApiPropertyOptional({
    description:
      "Send at this wall time on the assistant's clock, e.g. 2026-12-05T09:00",
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  scheduledLocal?: string;
}

export class CampaignDescribeDto {
  @IsString() @MaxLength(1000) description!: string;
}

/**
 * WA-C: an assistant's WhatsApp campaigns (Share → Campaigns). Viewers read the list and results;
 * editors draft, preview, test, send, pause, resume and cancel.
 */
@ApiTags('WhatsApp campaigns')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots/:id/whatsapp/campaigns')
@CallerScopedRoute()
export class CampaignsController {
  constructor(
    private readonly campaigns: CampaignsService,
    private readonly drafts: CampaignDraftService,
  ) {}

  @Get()
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'The assistant’s campaigns, newest first' })
  list(@Param('id', ParseUUIDPipe) chatbotId: string) {
    return this.campaigns.list(chatbotId);
  }

  @Get('test-number')
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'The last 4 digits of the caller’s own phone, for a test send',
  })
  testNumber(@Param('id', ParseUUIDPipe) chatbotId: string) {
    return this.campaigns.testTarget(chatbotId, userId());
  }

  @Get(':campaignId')
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'One campaign' })
  get(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
  ) {
    return this.campaigns.get(chatbotId, campaignId);
  }

  @Get(':campaignId/results')
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'Sent, delivered, read, replied, opted out, failed',
  })
  results(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
  ) {
    return this.campaigns.results(chatbotId, campaignId);
  }

  @Get(':campaignId/recipients')
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Each person and what happened to their message' })
  recipients(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
  ) {
    return this.campaigns.recipients(chatbotId, campaignId);
  }

  @Post()
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Start a draft' })
  create(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: CampaignInputDto,
  ) {
    return this.campaigns.create(chatbotId, body, userId());
  }

  @Post('describe')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'Draft a campaign from a description (nothing is sent)',
  })
  describe(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: CampaignDescribeDto,
  ) {
    return this.drafts.describe(chatbotId, body.description, userId());
  }

  @Patch(':campaignId')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Change a draft' })
  update(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
    @Body() body: CampaignInputDto,
  ) {
    return this.campaigns.update(chatbotId, campaignId, body);
  }

  @Delete(':campaignId')
  @HttpCode(204)
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Delete a draft' })
  async remove(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
  ): Promise<void> {
    await this.campaigns.remove(chatbotId, campaignId);
  }

  @Post(':campaignId/preview')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'Who gets it, who is skipped and why, and the cost',
  })
  preview(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
  ) {
    return this.campaigns.preview(chatbotId, campaignId);
  }

  @Post(':campaignId/test')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Send a test to my number' })
  test(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
  ) {
    return this.campaigns.testSend(chatbotId, campaignId, userId());
  }

  @Post(':campaignId/send')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Send now, or schedule' })
  async send(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
    @Body() body: CampaignSendDto,
  ) {
    const at = body.scheduledLocal
      ? await this.campaigns.atLocalTime(chatbotId, body.scheduledLocal)
      : body.scheduledAt
        ? new Date(body.scheduledAt)
        : null;
    return this.campaigns.send(chatbotId, campaignId, at);
  }

  @Post(':campaignId/pause')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Pause' })
  pause(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
  ) {
    return this.campaigns.pause(chatbotId, campaignId);
  }

  @Post(':campaignId/resume')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Resume a paused campaign' })
  resume(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
  ) {
    return this.campaigns.resume(chatbotId, campaignId);
  }

  @Post(':campaignId/cancel')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Stop for good' })
  cancel(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
  ) {
    return this.campaigns.cancel(chatbotId, campaignId);
  }

  @Post(':campaignId/resend')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'A new draft for the people who didn’t read it' })
  resend(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('campaignId', ParseUUIDPipe) campaignId: string,
  ) {
    return this.campaigns.resendToNonReaders(chatbotId, campaignId, userId());
  }
}
