import {
  Body,
  Controller,
  Get,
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
import { RoleplayLabBundleService } from '../service/roleplay-lab-bundle.service';
import { RoleplayLabRunService } from '../service/roleplay-lab-run.service';

/**
 * The roleplay worker's calls into the Lab, behind the service API key: a run's
 * log, sent when the session ends (ally-ai-learn app/core/roleplay_lab/runlog.py;
 * also locked by the run's own room name in the body), and the roleplays
 * published from the Build tab, which it loads (bundles.py).
 */
@ApiTags('Roleplay Lab — worker')
@ApiSecurity('api-key')
@UseGuards(ApiAuthGuard)
@Controller({ path: 'roleplay-lab', version: '1' })
export class RoleplayLabWorkerController {
  constructor(
    private readonly runs: RoleplayLabRunService,
    private readonly bundles: RoleplayLabBundleService,
  ) {}

  @Get('bundles/published')
  @ApiOperation({ summary: 'The roleplays published from the Build tab' })
  published() {
    return this.bundles.published();
  }

  @Get('bundles/:roleplayId/published')
  @ApiOperation({ summary: "A published roleplay's files" })
  publishedFiles(@Param('roleplayId') roleplayId: string) {
    return this.bundles.publishedFiles(roleplayId);
  }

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
