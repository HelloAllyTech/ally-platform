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
  ApiProperty,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { ChatbotCan } from 'src/chatbot/access/chatbot-role.decorator';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import {
  LEAVE_REASON_MAX,
  MistakesService,
} from '../mistakes/mistakes.service';

const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class LeaveMistakeDto {
  @ApiProperty({ description: 'Why the builder leaves it as is' })
  @IsString()
  @MaxLength(LEAVE_REASON_MAX)
  reason!: string;
}

/**
 * Good Bots phase 3: the mistakes checklist for the screen (the form edits outside the copilot read
 * it after each save) and Leave it, with a reason History keeps. Builders only (Owner, Editor).
 */
@ApiTags('Assistant copilot')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
export class MistakesController {
  constructor(private readonly mistakes: MistakesService) {}

  @Get(':id/mistakes')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Common mistakes found on this good bot: the four that block going live first, then the rest, each with any reason it was left',
  })
  check(@Param('id', ParseUUIDPipe) id: string) {
    return this.mistakes.check(id);
  }

  @Post(':id/mistakes/:key/leave')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Leave a Heads-up as is, with a reason History keeps (not for the four that block going live)',
  })
  async leave(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('key') key: string,
    @Body() dto: LeaveMistakeDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.mistakes.leave(id, key, dto.reason, user.id);
    return this.mistakes.check(id);
  }
}
