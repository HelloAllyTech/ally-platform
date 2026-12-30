import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';

import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';

import {
  PairPickDto,
  PairPickResponseDto,
  PairSkipResponseDto,
  VotingPairResponseDto,
} from '../dto/roadmap-pair.dto';
import { ROADMAP_PAIRS } from 'src/product-opportunities/constants/product-roadmap.constants';
import { RoadmapPairService } from '../service/roadmap-pair.service';
import { OldRoadmapClosed } from 'src/product-opportunities/closed/old-roadmap-closed.guard';

/**
 * The daily pairs' writes: a tapped card in the product-updates email, and the Voting tab's
 * picks and skips.
 *
 * The email's cards link to the admin app's pick page, which calls the pick once the person is
 * signed in (signed out, the app's login sends them back to the same page). Signing in IS the
 * check: a pick counts only for the person the pair was sent to, so a forwarded email or a link
 * scanner that opens every link records nothing. The Voting tab (Roadmap → Voting) reads its
 * next pair here and answers it with the same pick call, or skips it.
 */
@ApiTags('Product Roadmap')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'roadmap/pairs', version: '1' })
export class RoadmapPairController {
  constructor(private readonly pairs: RoadmapPairService) {}

  @OldRoadmapClosed()
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, {
    permissions: [PERMISSIONS.VOTE_PRODUCT_ROADMAP],
  })
  @Get('next')
  @ApiOperation({
    summary: 'The pair to answer now (Roadmap → Voting)',
    description:
      'Today’s first unanswered pair from the caller’s daily email, else a new one made on the ' +
      'spot, so there is always one while two ideas are open for votes (`pair` is null only ' +
      'when fewer are). The same pair comes back until it is picked or skipped. `count` (1–5, ' +
      'default 1) asks for several at once, for a board of rows: they come back in `pairs`.',
  })
  @ApiQuery({
    name: 'count',
    required: false,
    description: `How many pairs to list, 1 to ${ROADMAP_PAIRS.BOARD_MAX}. Default 1.`,
  })
  @ApiResponse({ status: 200, type: VotingPairResponseDto })
  next(
    @CurrentUser() user: TokenUser,
    @Query('count', new ParseIntPipe({ optional: true })) count?: number,
  ): Promise<VotingPairResponseDto> {
    return this.pairs.nextPair(user.id, new Date(), count);
  }

  @OldRoadmapClosed()
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, {
    permissions: [PERMISSIONS.VOTE_PRODUCT_ROADMAP],
  })
  @Post(':pickId/skip')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Pass on a pair without choosing',
    description:
      'Marks the caller’s pair as skipped, so the Voting tab moves on and does not show it ' +
      'again. A skip is not a vote and never changes a score. 403 if the pair was sent to ' +
      'someone else; a pair already picked or skipped answers `unchanged`.',
  })
  @ApiResponse({ status: 200, type: PairSkipResponseDto })
  skip(
    @CurrentUser() user: TokenUser,
    @Param('pickId', ParseUUIDPipe) pickId: string,
  ): Promise<PairSkipResponseDto> {
    return this.pairs.skip(user.id, pickId);
  }

  @OldRoadmapClosed()
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, {
    permissions: [PERMISSIONS.VOTE_PRODUCT_ROADMAP],
  })
  @Post(':pickId/pick')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Pick one idea of a daily pair',
    description:
      'Records the caller’s pick on a pair from their daily email; picking the other idea later ' +
      'changes it. 403 if the pair was sent to someone else, 400 if the idea is not in the pair. ' +
      'A pair older than the pick window answers `expired` and records nothing.',
  })
  @ApiResponse({ status: 200, type: PairPickResponseDto })
  pick(
    @CurrentUser() user: TokenUser,
    @Param('pickId', ParseUUIDPipe) pickId: string,
    @Body() dto: PairPickDto,
  ): Promise<PairPickResponseDto> {
    return this.pairs.recordPick(user.id, pickId, dto.opportunityId);
  }
}
