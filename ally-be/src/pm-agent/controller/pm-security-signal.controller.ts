import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiAuthGuard } from 'src/auth/guards/api-auth.guard';
import {
  IngestSecurityCheckDto,
  IngestSecurityCheckResult,
} from '../dto/pm-security-signal.dto';
import { PmSecuritySignalService } from '../service/pm-security-signal.service';

/**
 * Machine-only: the weekly security check posts one service's results here (`x-api-key`, the
 * same platform key Bug Hunter's pipeline uses). Own controller so it never shares a route
 * table with the admin (JWT) PM Agent routes.
 */
@ApiTags('PM Agent')
@Controller('v1/internal/pm-agent/signals')
@UseGuards(ApiAuthGuard)
@ApiSecurity('api-key')
export class PmSecuritySignalController {
  constructor(private readonly service: PmSecuritySignalService) {}

  @Post('security-audit')
  @HttpCode(200)
  @ApiOperation({
    summary: "File a service's weekly security check as Product Hub notes",
  })
  ingest(
    @Body() dto: IngestSecurityCheckDto,
  ): Promise<IngestSecurityCheckResult> {
    return this.service.ingest(dto);
  }
}
