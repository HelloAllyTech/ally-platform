import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { AuthPermissions } from 'src/auth/decorators/auth-permissions.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { CourseChatAskDto, CourseChatPlaceDto } from '../dto/course-chat.dto';
import { CourseChatService } from '../service/course-chat.service';
import { CourseChatSettingsService } from '../settings/course-chat-settings.service';

/**
 * A course taken as a chat. The course's content, progress and gates come
 * from the course's own learner routes (`v1/learn/tracks…`); these routes add
 * only who has the chat, the conversation's place, and typed questions.
 */
@ApiTags('Chat courses')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/course-chat')
export class CourseChatLearnerController {
  constructor(
    private readonly chat: CourseChatService,
    private readonly settings: CourseChatSettingsService,
  ) {}

  @Get('access')
  @AuthPermissions([PERMISSIONS.VIEW_TRACK])
  @ApiOperation({
    summary:
      "Whether the learner's organisation has chat courses, which courses, and what a course opens in",
  })
  access(@CurrentUser() user: TokenUser) {
    return this.settings.accessFor(user.tenantId);
  }

  @Get('tracks/:trackId/thread')
  @AuthPermissions([PERMISSIONS.VIEW_TRACK])
  @ApiOperation({
    summary:
      "The learner's chat for a course: where it had got to and what they asked",
  })
  thread(
    @Param('trackId', ParseUUIDPipe) trackId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.chat.thread(trackId, user);
  }

  @Put('tracks/:trackId/place')
  @AuthPermissions([PERMISSIONS.EDIT_TRACK])
  @ApiOperation({
    summary: 'Remember where in the current part the conversation has got to',
  })
  savePlace(
    @Param('trackId', ParseUUIDPipe) trackId: string,
    @Body() dto: CourseChatPlaceDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.chat.savePlace(trackId, dto, user);
  }

  @Post('tracks/:trackId/messages')
  @AuthPermissions([PERMISSIONS.EDIT_TRACK])
  @ApiOperation({
    summary:
      'Ask Ally something about the part of the course the learner is on',
  })
  ask(
    @Param('trackId', ParseUUIDPipe) trackId: string,
    @Body() dto: CourseChatAskDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.chat.ask(trackId, dto, user);
  }
}
