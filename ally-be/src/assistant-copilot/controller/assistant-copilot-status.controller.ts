import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { AssistantScope } from 'src/chatbot/access/chatbot-role.decorator';
import { AssistantCopilotOrchestratorService } from '../service/assistant-copilot-orchestrator.service';

const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

/**
 * Whether the assistant copilot is switched on for the platform (book plan P6), before any
 * assistant exists: the create screen uses it to drop its 1280px floor, which stays only for the
 * three-pane workspace. It names no assistant and returns nothing about one, hence `list` scope.
 */
@ApiTags('Assistant copilot')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/assistant-copilot')
export class AssistantCopilotStatusController {
  constructor(
    private readonly orchestrator: AssistantCopilotOrchestratorService,
  ) {}

  @Get('status')
  @AssistantScope('list')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Whether the assistant copilot is on' })
  async status() {
    return { enabled: await this.orchestrator.enabled() };
  }
}
