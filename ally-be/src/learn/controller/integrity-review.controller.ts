import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import {
  IntegrityReviewBackfillDto,
  IntegrityReviewProgressQueryDto,
} from '../dto/integrity-review.dto';
import { IntegrityReviewService } from '../service/integrity-review.service';

@ApiTags('Roleplay Session Logs')
@Controller('v1/roleplay-integrity-reviews')
@ApiBearerAuth()
@ApiSecurity('access-token')
export class IntegrityReviewController {
  constructor(private readonly reviews: IntegrityReviewService) {}

  @Post()
  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_SESSION_LOGS)
  @ApiOperation({
    summary: 'Run the integrity review over past sessions of chosen roleplays',
    description:
      'Queues the ended sessions of one organisation for the given roleplays; they are ' +
      'reviewed in the background, one or two model calls each. Already reviewed ' +
      'sessions are left alone unless recheck is true.',
  })
  async backfill(@Body() body: IntegrityReviewBackfillDto) {
    return this.reviews.backfill(
      body.tenantId,
      body.scenarioIds,
      body.recheck === true,
    );
  }

  @Get('progress')
  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_SESSION_LOGS)
  @ApiOperation({ summary: 'Count of reviews by flag, or still waiting' })
  async progress(@Query() query: IntegrityReviewProgressQueryDto) {
    return this.reviews.progress(query.tenantId);
  }
}
