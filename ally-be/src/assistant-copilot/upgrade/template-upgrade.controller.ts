import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { IsObject, IsOptional } from 'class-validator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { ChatbotCan } from 'src/chatbot/access/chatbot-role.decorator';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import {
  UPGRADE_PARTS,
  type UpgradeChoice,
  type UpgradePart,
} from './template-upgrade';
import { TemplateUpgradeService } from './template-upgrade.service';

const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class TemplateUpgradeDto {
  @ApiPropertyOptional({
    description:
      'For each part the owner edited, which text to keep: `keep` (theirs, the default) or `new`. Keys: session, purpose, alwaysRead, instructions, introduction, tone, extraNever.',
    example: { instructions: 'new' },
  })
  @IsOptional()
  @IsObject()
  choices?: Record<string, unknown>;
}

/** Only known parts, and only `keep` or `new`; anything else is left out (so: keep). */
export function upgradeChoices(
  raw: Record<string, unknown> = {},
): Partial<Record<UpgradePart, UpgradeChoice>> {
  return Object.fromEntries(
    UPGRADE_PARTS.filter(
      (part) => raw[part] === 'keep' || raw[part] === 'new',
    ).map((part) => [part, raw[part] as UpgradeChoice]),
  );
}

/**
 * SS1 S10: the one-click upgrade from a single-session template (v1) to its guided-session
 * version, while `ASSISTANT_SESSIONS_ENABLED` is on. Off, the view says so and Apply is a 404.
 */
@ApiTags('Assistant copilot')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
export class TemplateUpgradeController {
  constructor(private readonly upgrades: TemplateUpgradeService) {}

  @Get(':id/template-upgrade')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Whether a newer version of its template is available',
    description:
      'Compares the install with the newest version. Lists each part that would change, beside the new text; `edited: true` marks a part the owner changed, which they choose to keep or replace.',
  })
  view(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: TokenUser) {
    return this.upgrades.view(id, user.id);
  }

  @Post(':id/template-upgrade')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Upgrade to the newest version of its template',
    description:
      'Writes each part through the settings registry (each has its before value in History and can be undone; on a live assistant they wait for Apply), adds the new starter checkups, pauses the dropped ones and runs the checkup again. Setup answers, contacts, languages, channels, lists and documents are kept. 409 `upgrade_unavailable`.',
  })
  apply(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TemplateUpgradeDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.upgrades.apply(id, user.id, upgradeChoices(dto.choices));
  }
}
