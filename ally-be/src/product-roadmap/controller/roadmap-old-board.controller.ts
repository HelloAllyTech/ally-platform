import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';

import {
  SuggestTitleDto,
  SetAllocationDto,
} from 'src/product-opportunities/dto/roadmap-opportunity.dto';
import {
  VoteBudgetDto,
  BreadthDto,
  RoadmapFacetsDto,
  OpportunityBriefResponseDto,
  SetAllocationResponseDto,
} from 'src/product-opportunities/dto/roadmap-response.dto';
import { RoadmapAiService } from 'src/product-opportunities/service/roadmap-ai.service';
import { RoadmapOpportunityService } from 'src/product-opportunities/service/roadmap-opportunity.service';
import { RoadmapMultiplierService } from '../service/roadmap-multiplier.service';
import { RoadmapAllocationService } from '../service/roadmap-allocation.service';
import { OldRoadmapClosed } from 'src/product-opportunities/closed/old-roadmap-closed.guard';

/**
 * The old board's own routes: filters, votes, an idea's brief and the title suggestion. No screen
 * calls them since the old Roadmap closed (12-30); setting a vote answers 410.
 *
 * Permission tiers, applied per handler:
 *   VIEW_PRODUCT_ROADMAP — read
 *   VOTE_PRODUCT_ROADMAP — cast votes, suggest a title
 */
@ApiTags('Product Roadmap')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'product-roadmap', version: '1' })
export class RoadmapOldBoardController {
  constructor(
    private readonly opportunityService: RoadmapOpportunityService,
    private readonly allocationService: RoadmapAllocationService,
    private readonly multiplierService: RoadmapMultiplierService,
    private readonly roadmapAi: RoadmapAiService,
  ) {}

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, {
    permissions: [PERMISSIONS.VIEW_PRODUCT_ROADMAP],
  })
  @Get('facets')
  @ApiOperation({
    summary: 'Distinct filter options',
    description:
      'Exists because deriving filter options from the loaded rows breaks as soon as the list ' +
      'is paginated.',
  })
  @ApiResponse({ status: 200, type: RoadmapFacetsDto })
  facets(): Promise<RoadmapFacetsDto> {
    return this.opportunityService.getFacets();
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, {
    permissions: [PERMISSIONS.VIEW_PRODUCT_ROADMAP],
  })
  @Get('me/vote-budget')
  @ApiOperation({
    summary: "The caller's remaining votes for the current period",
  })
  @ApiResponse({ status: 200, type: VoteBudgetDto })
  budget(@CurrentUser() user: TokenUser): Promise<VoteBudgetDto> {
    return this.allocationService.getBudget(user.id);
  }

  // VIEW tier, not VOTE: every viewer's score label ("points" vs "votes") hangs on `enabled`.
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, {
    permissions: [PERMISSIONS.VIEW_PRODUCT_ROADMAP],
  })
  @Get('me/breadth')
  @ApiOperation({
    summary: "The caller's breadth multiplier and what's behind it",
    description:
      'A vote is worth 1.0 to 1.3 of a vote by how many different colleagues the caller has ' +
      'backed in the last 14 days. `enabled` is false while the feature flag is off.',
  })
  @ApiResponse({ status: 200, type: BreadthDto })
  breadth(@CurrentUser() user: TokenUser): Promise<BreadthDto> {
    return this.multiplierService.getBreadth(user.id);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, {
    permissions: [PERMISSIONS.VIEW_PRODUCT_ROADMAP],
  })
  @Get('opportunities/:id/brief')
  @ApiOperation({
    summary: "The opportunity copilot's brief, as filed",
    description:
      'Strategic fit, reach, evidence, success metric, assumptions, what was dropped and the ' +
      "copilot's assessment. `brief` is null for anything filed without one. Fetched by the " +
      'drawer when `hasBrief` is true, rather than riding on every board row.',
  })
  @ApiResponse({ status: 200, type: OpportunityBriefResponseDto })
  findBrief(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OpportunityBriefResponseDto> {
    return this.opportunityService.getBrief(id);
  }

  /**
   * A suggested title for an idea's text, for the Title box to prefill. Always on: the form
   * that files an idea needs it whether or not the Roadmap is on. On the VOTE tier like filing
   * itself. A failed model call answers with the text's first sentence, never an error.
   */
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, {
    permissions: [PERMISSIONS.VOTE_PRODUCT_ROADMAP],
  })
  @Post('title-suggestion')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suggest a one-line title for an idea' })
  async suggestTitle(@Body() dto: SuggestTitleDto): Promise<{ title: string }> {
    return { title: await this.roadmapAi.suggestTitle(dto.text) };
  }

  @OldRoadmapClosed()
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, {
    permissions: [PERMISSIONS.VOTE_PRODUCT_ROADMAP],
  })
  @Put('allocations')
  @ApiOperation({
    summary: 'Set the caller’s votes on one opportunity',
    description:
      'Idempotent; votes:0 deletes the allocation. periodKey is NOT accepted — the server ' +
      'computes it in UTC, which closes the source hole where any period could be written. ' +
      'Returns both the opportunity aggregate and the budget so an optimistic client can ' +
      'reconcile without refetching the list.',
  })
  @ApiResponse({ status: 200, type: SetAllocationResponseDto })
  setAllocation(
    @CurrentUser() user: TokenUser,
    @Body() dto: SetAllocationDto,
  ): Promise<SetAllocationResponseDto> {
    return this.allocationService.setVotes(
      user.id,
      dto.opportunityId,
      dto.votes,
    );
  }
}
