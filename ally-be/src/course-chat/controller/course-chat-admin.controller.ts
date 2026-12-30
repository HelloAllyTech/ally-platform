import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { PlatformAdminOnly } from 'src/auth/decorators/platform-admin-only.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { UpdateCourseChatSettingsDto } from '../dto/course-chat.dto';
import { CourseChatSettingsService } from '../settings/course-chat-settings.service';

/**
 * Who has chat courses. The list covers every organisation, so only an
 * unrestricted Ally platform admin can read or change it.
 */
@ApiTags('Chat courses')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/course-chat/admin')
@PlatformAdminOnly()
export class CourseChatAdminController {
  constructor(private readonly settings: CourseChatSettingsService) {}

  @Get('settings')
  @ApiOperation({
    summary: 'The master switch and the organisations that have chat courses',
  })
  getSettings() {
    return this.settings.settings();
  }

  @Put('settings')
  @ApiOperation({
    summary:
      'Change the master switch or the list; takes effect within 30 seconds',
  })
  updateSettings(
    @Body() dto: UpdateCourseChatSettingsDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.settings.update(dto, user.id);
  }
}
