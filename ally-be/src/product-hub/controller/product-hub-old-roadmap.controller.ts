import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ProductHubOldRoadmapReviewDto } from '../dto/product-hub-old-roadmap.dto';
import { OldRoadmapImportService } from '../old-roadmap/old-roadmap-import.service';
import { OldRoadmapRunService } from '../old-roadmap/old-roadmap-run.service';

type AuthedRequest = { user: { id: number } };

/**
 * The Old Roadmap dry run (chunk 03), under Hub Settings › Old Roadmap. Every route needs the
 * PRODUCT_HUB toggle (class level) and Settings access (PRODUCT_HUB_SETTINGS, checked in the
 * service). A run starts only from POST runs; nothing starts one on a schedule.
 *
 * Chunk 10a: `import` copies the old Roadmap into the Hub, one way (read only on the old Roadmap).
 * The first POST brings everything over; each later one is a refresh. A daily refresh runs only
 * when PRODUCT_HUB_OLD_ROADMAP_DAILY_REFRESH is `true` and someone holds PRODUCT_HUB.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/old-roadmap')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubOldRoadmapController {
  constructor(
    private readonly runs: OldRoadmapRunService,
    private readonly copies: OldRoadmapImportService,
  ) {}

  @Get('import')
  @ApiOperation({
    summary: 'The copy into the Hub: last refreshed, counts, cost, history',
  })
  importStatus(@Req() req: AuthedRequest) {
    return this.copies.status(req.user.id);
  }

  @Post('import')
  @HttpCode(202)
  @ApiOperation({
    summary:
      'Bring the old Roadmap over, or refresh it (one way; the old Roadmap is never written)',
  })
  startImport(@Req() req: AuthedRequest) {
    return this.copies.start(req.user.id);
  }

  @Post('import/:refreshId/stop')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop a refresh, keeping what it copied' })
  async stopImport(
    @Param('refreshId', ParseUUIDPipe) refreshId: string,
    @Req() req: AuthedRequest,
  ) {
    await this.copies.stop(refreshId, req.user.id);
  }

  @Get('runs')
  @ApiOperation({ summary: 'Dry runs, newest first' })
  listRuns(@Req() req: AuthedRequest) {
    return this.runs.runs(req.user.id);
  }

  @Post('runs')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Check every old Roadmap item again (refused over the $10 cap)',
  })
  start(@Req() req: AuthedRequest) {
    return this.runs.start(req.user.id);
  }

  @Get('runs/:runId')
  @ApiOperation({ summary: 'A run: counts by landing, criteria met, cost' })
  summary(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.runs.summary(runId, req.user.id);
  }

  @Post('runs/:runId/stop')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop a running check, keeping what it graded' })
  async stop(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Req() req: AuthedRequest,
  ) {
    await this.runs.stopRun(runId, req.user.id);
  }

  @Get('runs/:runId/items')
  @ApiOperation({ summary: "A run's items, filtered by where they land" })
  items(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Req() req: AuthedRequest,
    @Query('landing') landing?: string,
    @Query('offset') offset?: string,
  ) {
    return this.runs.items(runId, req.user.id, {
      landing,
      offset: offset ? Number(offset) : 0,
    });
  }

  @Get('runs/:runId/items/:itemId')
  @ApiOperation({ summary: 'One item: pieces, criteria, quotes, questions' })
  item(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.runs.item(runId, itemId, req.user.id);
  }

  @Patch('runs/:runId/items/:itemId')
  @ApiOperation({ summary: 'Lands as, leave out, looks right' })
  review(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: ProductHubOldRoadmapReviewDto,
    @Req() req: AuthedRequest,
  ) {
    return this.runs.review(runId, itemId, req.user.id, body);
  }
}
