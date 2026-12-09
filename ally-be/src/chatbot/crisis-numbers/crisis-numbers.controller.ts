import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { ChatbotRole } from '../access/chatbot-role.decorator';
import { ChatbotMemberRole } from '../enum/chatbot.enum';
import { CrisisNumbersService } from './crisis-numbers.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };

/** OX1 §6: the helpline numbers a chatbot's crisis replies can give, with "last checked". */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1')
@CallerScopedRoute()
export class CrisisNumbersController {
  constructor(private readonly numbers: CrisisNumbersService) {}

  @Get('chatbots/:id/crisis-numbers')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'The helpline numbers its crisis replies can give, each with its source and last-checked date',
  })
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.numbers.forChatbot(id);
  }
}
