import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';

import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';

import { PairPickDto, PairPickResponseDto } from '../dto/roadmap-pair.dto';
import { RoadmapPairService } from '../service/roadmap-pair.service';

/**
 * The daily pairs' one write: a tapped card in the product-updates email.
 *
 * The email's cards link to the admin app's pick page, which calls this once the person is
 * signed in (signed out, the app's login sends them back to the same page). Signing in IS the
 * check: a pick counts only for the person the pair was sent to, so a forwarded email or a link
 * scanner that opens every link records nothing.
 */
@ApiTags('Product Roadmap')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'roadmap/pairs', version: '1' })
export class RoadmapPairController {
  constructor(private readonly pairs: RoadmapPairService) {}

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
