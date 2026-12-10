import {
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
  ApiProperty,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { ChatbotCan } from 'src/chatbot/access/chatbot-role.decorator';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import { CheckReaderService } from '../check/check-reader.service';

const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class SetCopilotReadingDto {
  @ApiProperty({ description: 'Whether the copilot may read conversations' })
  @IsBoolean()
  on!: boolean;
}

/**
 * Good Bots phase 3, Check mode: the Check card (counts for the week and what the copilot may
 * read), and the owner's two controls: switch reading off or on, and add the review line to the
 * start notice. Builders read it; only an owner changes it.
 */
@ApiTags('Assistant copilot')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
export class CheckController {
  constructor(private readonly check: CheckReaderService) {}

  @Get(':id/copilot/check')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      "Check mode's card: the week's counts, whether the copilot may read conversations, and whether this person may change that",
  })
  status(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.check.status(id, user.id);
  }

  @Patch(':id/copilot/check/reading')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Owner only: let the copilot read conversations (personal details removed), or only counts and unanswered questions',
  })
  setReading(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetCopilotReadingDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.check.setReading(id, dto.on, user.id);
  }

  @Post(':id/copilot/check/review-notice')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Owner only: add "conversations may be reviewed, with personal details removed" to the start notice; reading starts from now',
  })
  addReviewNotice(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.check.addReviewNotice(id, user.id);
  }
}
