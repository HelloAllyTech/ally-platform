import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiAuthGuard } from 'src/auth/guards/api-auth.guard';
import { RoleplayLabRunLogDto } from '../dto/roleplay-lab.dto';
import { RoleplayLabRunService } from '../service/roleplay-lab-run.service';

/**
 * The roleplay worker's one call into the Lab: a run's log, sent when the
 * session ends (ally-ai-learn app/core/roleplay_lab/runlog.py). Two locks: the
 * service API key, and the run's own room name in the body.
 */
@ApiTags('Roleplay Lab — worker')
@ApiSecurity('api-key')
@UseGuards(ApiAuthGuard)
@Controller({ path: 'roleplay-lab', version: '1' })
export class RoleplayLabWorkerController {
  constructor(private readonly runs: RoleplayLabRunService) {}

  @Post('runs/:runId/log')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Store a run's log (once per run)" })
  recordLog(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Body() dto: RoleplayLabRunLogDto,
  ): Promise<{ ref: string }> {
    return this.runs.recordLog(runId, dto);
  }
}
