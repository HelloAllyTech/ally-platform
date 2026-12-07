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
import { OldRoadmapRunService } from '../old-roadmap/old-roadmap-run.service';

type AuthedRequest = { user: { id: number } };

/**
 * The Old Roadmap dry run (chunk 03), under Hub Settings › Old Roadmap. Every route needs the
 * PRODUCT_HUB toggle (class level) and Settings access (PRODUCT_HUB_SETTINGS, checked in the
 * service). A run starts only from POST runs; nothing starts one on a schedule.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/old-roadmap')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubOldRoadmapController {
  constructor(private readonly runs: OldRoadmapRunService) {}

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
