import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  EmailLogDetailDto,
  ListEmailLogsQueryDto,
  ListEmailLogsResponseDto,
} from '../dto/email-log.dto';
import { EmailLogService } from '../service/email-log.service';

@Controller('v1/email-logs')
@ApiTags('Email Logs')
@ApiBearerAuth()
@ApiSecurity('access-token')
export class EmailLogController {
  constructor(private readonly emailLogs: EmailLogService) {}

  @Get()
  @RequireFeatureToggle(FeatureToggleKey.EMAIL_LOGS)
  @ApiOperation({
    summary:
      'List or search the emails Ally has sent, with their latest status',
  })
  @ApiResponse({ status: 200, type: ListEmailLogsResponseDto })
  list(
    @Query() query: ListEmailLogsQueryDto,
  ): Promise<ListEmailLogsResponseDto> {
    return this.emailLogs.list(query);
  }

  @Get(':id')
  @RequireFeatureToggle(FeatureToggleKey.EMAIL_LOGS)
  @ApiOperation({ summary: 'One email and its delivery history' })
  @ApiResponse({ status: 200, type: EmailLogDetailDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<EmailLogDetailDto> {
    return this.emailLogs.get(id);
  }
}
