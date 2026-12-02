import { applyDecorators, Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { AuthPermissions } from '../../auth/decorators/auth-permissions.decorator';
import { StaffOnly } from '../../auth/decorators/staff-only.decorator';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { AssistantScope } from '../../chatbot/access/chatbot-role.decorator';
import { OnboardingMetricsService } from './onboarding-metrics.service';

/** Ally staff (404 to anyone else) with system access, like the templates screens. */
const Staff = () =>
  applyDecorators(
    StaffOnly(),
    AssistantScope('platform'),
    AuthPermissions([PERMISSIONS.SYSTEM_ACCESS]),
  );

@ApiTags('Staff')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/staff/onboarding-metrics')
export class OnboardingMetricsController {
  constructor(private readonly metrics: OnboardingMetricsService) {}

  @Get()
  @Staff()
  @ApiOperation({
    summary:
      'UX3: how the new onboarding goes: where people stop, time to a first answer and to on, how easy it was',
  })
  summary(@Query('days') days?: string) {
    return this.metrics.summary(days ? Number(days) || 30 : 30);
  }
}
