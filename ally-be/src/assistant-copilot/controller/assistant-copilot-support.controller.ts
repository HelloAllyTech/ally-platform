import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { PlatformAdminOnly } from 'src/auth/decorators/platform-admin-only.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
import { AssistantCopilotThreadService } from '../service/assistant-copilot-thread.service';

/**
 * Ally staff reading an assistant's copilot thread and decision notes for a support case: only
 * platform admins, and only while an Author's time-limited grant to them is live (checked in
 * `AssistantCopilotAccessService.assertReader`). Read only; a staff read records no visit.
 * Outside `v1/chatbots/:id` because staff are not members, so the member guard would 404 them.
 */
@ApiTags('Assistant copilot')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/support/assistant-copilot')
export class AssistantCopilotSupportController {
  constructor(private readonly thread: AssistantCopilotThreadService) {}

  @Get(':chatbotId')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary: 'Staff: read a copilot thread under a live support grant',
  })
  open(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.thread.open(chatbotId, user.id);
  }

  @Get(':chatbotId/notes')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  notes(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.thread.listNotes(chatbotId, user.id);
  }
}
