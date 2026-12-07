import {
  BadRequestException,
  Body,
  Controller,
  Get,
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
import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { ChatbotRole } from '../../chatbot/access/chatbot-role.decorator';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import type { OwnerRuleChange } from '../safety-pack/owner-rules';
import { SafetyRulesService } from './safety-rules.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class SafetyRuleChangeDto {
  /** One change (`OwnerRuleChange`); every field is checked against the rule's level. */
  @IsObject()
  change!: Record<string, unknown>;

  /** The version of the field being changed (`version`, or `neverVersion` for an old Never rule). */
  @IsString()
  @MaxLength(128)
  version!: string;
}

class TryRuleDto {
  @IsIn(['never', 'always', 'handover'])
  kind!: 'never' | 'always' | 'handover';

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  when!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  say?: string;
}

export class SafetyRuleTryDto {
  @ValidateNested()
  @Type(() => TryRuleDto)
  rule!: TryRuleDto;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  message!: string;
}

const OPS = ['off', 'on', 'tighten', 'reword', 'standard', 'add', 'remove'];

/**
 * GR1: Settings → Safety rules (owners and their team). The pack's rules and the owner's own, one
 * change at a time, staged for Publish changes. A floor rule can't be changed by any body sent
 * here; a protected rule can only be made stricter (`safety-pack/owner-rules.ts`).
 */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
@CallerScopedRoute()
export class SafetyRulesController {
  constructor(private readonly rules: SafetyRulesService) {}

  @Get(':id/safety-rules')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      "Every safety rule, what the owner changed, and the owner's own rules",
  })
  view(@Param('id', ParseUUIDPipe) id: string) {
    return this.rules.view(id);
  }

  @Patch(':id/safety-rules')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'One change to the safety rules, staged for Publish changes',
    description:
      '400 `floor_locked`, `protected_stricter_only`, `not_rewordable`, `reason_required`, `unknown_rule`, `too_many_rules`; 409 `stale_field`. Switching off, rewording and going back to the standard rule need the Owner role.',
  })
  change(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SafetyRuleChangeDto,
  ) {
    const op = String(dto.change.op ?? '');
    if (!OPS.includes(op)) {
      throw new BadRequestException({
        errorCode: 'unknown_rule',
        message: "Couldn't save that change. Try again.",
      });
    }
    return this.rules.change(
      id,
      dto.change as unknown as OwnerRuleChange,
      dto.version,
    );
  }

  @Post(':id/safety-rules/try')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Try a rule on one message before adding it (nothing is saved)',
  })
  tryRule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SafetyRuleTryDto,
  ) {
    return this.rules.tryRule(id, dto.rule, dto.message);
  }
}
