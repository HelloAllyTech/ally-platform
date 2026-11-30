import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { DataSource } from 'typeorm';
import { CallerScopedRoute } from 'src/auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ChatbotRole } from 'src/chatbot/access/chatbot-role.decorator';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { DEFAULT_QUIET_HOURS } from './send/send-rules';

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export class QuietHoursDto {
  @ApiPropertyOptional({ example: '21:00' })
  @IsOptional()
  @Matches(HHMM)
  start?: string;
  @ApiPropertyOptional({ example: '08:00' })
  @IsOptional()
  @Matches(HHMM)
  end?: string;
}

export class OutboundSettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() confirmations?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() reminders?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() callbackFollowUps?: boolean;

  @ApiPropertyOptional({ type: QuietHoursDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => QuietHoursDto)
  quietHours?: QuietHoursDto;
}

export class OutboundSendsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export interface OutboundSettingsView {
  confirmations: boolean;
  reminders: boolean;
  callbackFollowUps: boolean;
  quietHours: { start: string; end: string };
}

/**
 * WA-B §4: an assistant's automatic WhatsApp messages (Channels → WhatsApp): the three switches,
 * each off until the owner turns it on, quiet hours, and the recent sends with why any was skipped.
 */
@ApiTags('WhatsApp outbound')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots/:id/whatsapp/outbound')
@CallerScopedRoute()
export class OutboundController {
  constructor(private readonly dataSource: DataSource) {}

  @Get('settings')
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'The automatic messages’ switches and quiet hours' })
  async settings(
    @Param('id', ParseUUIDPipe) chatbotId: string,
  ): Promise<OutboundSettingsView> {
    const [row]: { outbound: OutboundSettingsDto | null }[] =
      await this.dataSource.query(
        `SELECT settings->'outbound' AS outbound FROM chatbots WHERE id = $1`,
        [chatbotId],
      );
    return viewOf(row?.outbound ?? null);
  }

  @Put('settings')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'Turn the automatic messages on or off; set quiet hours',
  })
  async save(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: OutboundSettingsDto,
  ): Promise<OutboundSettingsView> {
    const [row]: { outbound: OutboundSettingsDto | null }[] =
      await this.dataSource.query(
        `SELECT settings->'outbound' AS outbound FROM chatbots WHERE id = $1`,
        [chatbotId],
      );
    const current = row?.outbound ?? {};
    const next = {
      ...current,
      ...(body.confirmations !== undefined
        ? { confirmations: body.confirmations }
        : {}),
      ...(body.reminders !== undefined ? { reminders: body.reminders } : {}),
      ...(body.callbackFollowUps !== undefined
        ? { callbackFollowUps: body.callbackFollowUps }
        : {}),
      ...(body.quietHours
        ? { quietHours: { ...(current.quietHours ?? {}), ...body.quietHours } }
        : {}),
    };
    await this.dataSource.query(
      `UPDATE chatbots
          SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{outbound}', $2::jsonb),
              "updatedAt" = now()
        WHERE id = $1`,
      [chatbotId, JSON.stringify(next)],
    );
    return viewOf(next);
  }

  @Get('sends')
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary:
      'Recent automatic messages: sent, waiting, skipped (with why) or failed',
  })
  async sends(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Query() query: OutboundSendsQueryDto,
  ) {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT s.id, s.purpose, s.status, s.skip_reason, s.deferred_for, s.failure_code,
              s.failure_reason, s.template_name, s.not_before, s.sent_at, s."createdAt",
              c.display_name AS contact_name, s.contact_id
         FROM wa_outbound_sends s
         LEFT JOIN chatbot_contacts c ON c.id = s.contact_id
        WHERE s.chatbot_id = $1
        ORDER BY s."createdAt" DESC
        LIMIT $2`,
      [chatbotId, query.limit ?? 50],
    );
    return rows.map((r) => ({
      id: r.id,
      purpose: r.purpose,
      status: r.status,
      skipReason: r.skip_reason,
      deferredFor: r.deferred_for,
      failureCode: r.failure_code,
      failureReason: r.failure_reason,
      template: r.template_name,
      notBefore: r.not_before,
      sentAt: r.sent_at,
      createdAt: r.createdAt,
      contactId: r.contact_id,
      contactName: r.contact_name,
    }));
  }
}

function viewOf(saved: OutboundSettingsDto | null): OutboundSettingsView {
  return {
    confirmations: saved?.confirmations === true,
    reminders: saved?.reminders === true,
    callbackFollowUps: saved?.callbackFollowUps === true,
    quietHours: {
      start: saved?.quietHours?.start ?? DEFAULT_QUIET_HOURS.start,
      end: saved?.quietHours?.end ?? DEFAULT_QUIET_HOURS.end,
    },
  };
}
