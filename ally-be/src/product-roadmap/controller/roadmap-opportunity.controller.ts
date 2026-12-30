import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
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
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { TokenUser } from 'src/auth/type/auth.types';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { RateLimit } from 'src/rate-limit/decorator/rate-limit.decorator';

import { BUG_REPORT_RATE_LIMIT } from '../constants/product-roadmap.constants';
import { CreateBugReportDto } from '../dto/roadmap-opportunity.dto';
import {
  BugReportResponseDto,
  MyBugReportsResponseDto,
  OpportunityResponseDto,
} from '../dto/roadmap-response.dto';
import { RoadmapBugIntakeService } from '../service/roadmap-bug-intake.service';
import { RoadmapOpportunityService } from '../service/roadmap-opportunity.service';

/**
 * One opportunity by id, and the bug-report routes web, mobile and helpline file on. The rest of
 * the old board's routes are in `RoadmapOldBoardController`.
 */
@ApiTags('Product Roadmap')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'product-roadmap', version: '1' })
export class RoadmapOpportunityController {
  constructor(
    private readonly opportunityService: RoadmapOpportunityService,
    private readonly bugIntake: RoadmapBugIntakeService,
  ) {}

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, {
    permissions: [PERMISSIONS.VIEW_PRODUCT_ROADMAP],
  })
  @Get('opportunities/:id')
  @ApiOperation({
    summary: 'One opportunity',
    description:
      'Used for the ?opportunity=<id> deep link, where the row may not be on the current page.',
  })
  @ApiResponse({ status: 200, type: OpportunityResponseDto })
  findOne(
    @CurrentUser() user: TokenUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OpportunityResponseDto> {
    return this.opportunityService.findOne(user.id, id);
  }

  /**
   * The ONE route every bug report takes: a consumer in web/mobile/helpline, and a staff
   * member using the admin roadmap's "Report a problem" button, both land here. Deliberately
   * a plain JwtAuthGuard rather than widening vote:admin:product-roadmap to consumer
   * accounts, so every report carries the same silently-captured triage context regardless
   * of who filed it. `source` is derived from the reporter's own roles; see
   * isInternalReporter.
   *
   * Goes through the same RoadmapOpportunityService.create() pipeline every opportunity
   * takes (Bug Hunter inbox row, vector indexing), so it needs no bespoke follow-up work to
   * show up where bugs are triaged.
   */
  // @RateLimit stays ABOVE @UseGuards(JwtAuthGuard): guard decorators stack bottom-up, and
  // the per-user throttle has to run after JwtAuthGuard has set req.user.
  @RateLimit({
    key: 'userId',
    limit: BUG_REPORT_RATE_LIMIT.LIMIT,
    ttl: BUG_REPORT_RATE_LIMIT.TTL_MS,
    errorMessage: 'Too many bug reports. Please try again later.',
  })
  @UseGuards(JwtAuthGuard)
  @Post('bug-reports')
  @ApiOperation({
    summary: 'File a bug report as any logged-in user',
    description:
      'Lands as a `bug`-type opportunity and, through the same pipeline, as a row in Bug ' +
      "Hunter's findings table — where bugs are triaged, since they no longer render on " +
      "the roadmap board. `source` is stamped 'staff' or 'consumer' from the reporter's " +
      'own roles. No severity or category picker — the description is the answer to a ' +
      'single guided prompt. Not run through any crisis-content safety pipeline: this is ' +
      'a plain admin-visible field.',
  })
  @ApiResponse({ status: 201, type: BugReportResponseDto })
  createBugReport(
    @CurrentUser() user: TokenUser,
    @Body() dto: CreateBugReportDto,
  ): Promise<BugReportResponseDto> {
    return this.opportunityService.createBugReport(
      user.id,
      user.tenantId ?? null,
      dto,
    );
  }

  /**
   * The caller's own bug reports and where each one stands (US-12). Same plain JwtAuthGuard as
   * filing one, because consumers file through it too; it only ever returns the caller's own rows.
   */
  @UseGuards(JwtAuthGuard)
  @Get('bug-reports/mine')
  @ApiOperation({
    summary: "The caller's own bug reports, each with one plain status",
    description:
      "Bug Hunter's internal states are translated into the reporter's words " +
      '(Received, Being investigated, With the team, Fix in review, Fixed, Fixed and live, Closed). ' +
      'Only reports the caller filed.',
  })
  @ApiResponse({ status: 200, type: MyBugReportsResponseDto })
  async myBugReports(
    @CurrentUser() user: TokenUser,
  ): Promise<MyBugReportsResponseDto> {
    return { reports: await this.bugIntake.myReports(user.id) };
  }
}
