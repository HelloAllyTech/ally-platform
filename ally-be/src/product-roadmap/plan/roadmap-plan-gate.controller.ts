import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { PlanSettingsService } from 'src/product-planning/service/plan-settings.service';
import {
  RoadmapPlanMessageDto,
  RoadmapResolveFindingDto,
  RoadmapSuccessMeasureDto,
} from './plan-gate.dto';
import { PlanPanelService } from './plan-panel.service';
import { PlanCloseReadinessService } from './plan-close-readiness.service';
import { PlanTurnService } from './plan-turn.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_PRODUCT_ROADMAP] };

/**
 * Planning from the idea page (audit 2026-11-19, recs 1 and 2): what the plan
 * still needs before it closes, and the planner's message to the planning
 * agent. Who may call each is decided by the idea's `can` (capabilitiesFor).
 * 404 first while `roadmap_v2` is off, like the rest of the idea flow.
 */
@ApiTags('Roadmap v2')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'roadmap', version: '1' })
export class RoadmapPlanGateController {
  constructor(
    private readonly settings: PlanSettingsService,
    private readonly readiness: PlanCloseReadinessService,
    private readonly turns: PlanTurnService,
    private readonly panel: PlanPanelService,
  ) {}

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Get('items/:code/close-readiness')
  @ApiOperation({
    summary:
      "What the plan still needs before it closes: the Close plan dialog's list",
  })
  async closeReadiness(
    @Param('code') code: string,
    @CurrentUser() user: TokenUser,
  ) {
    await this.settings.assertRoadmapV2();
    return this.readiness.forItem(user.id, code);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post('items/:code/plan-message')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'The planner sends the planning agent a message; it answers in the conversation',
  })
  async planMessage(
    @Param('code') code: string,
    @Body() dto: RoadmapPlanMessageDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.settings.assertRoadmapV2();
    return this.turns.send(user.id, code, dto.text, dto.briefResponse);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Get('items/:code/plan-state')
  @ApiOperation({
    summary:
      "The plan panel: checks and findings, the success measure, readiness, the agent's working state and spend",
  })
  async planState(@Param('code') code: string, @CurrentUser() user: TokenUser) {
    await this.settings.assertRoadmapV2();
    return this.panel.state(user.id, code);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post('items/:code/checks/run')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Run the specialist reviews in the background (or one with ?kind=); poll plan-state for progress',
  })
  async runChecks(
    @Param('code') code: string,
    @CurrentUser() user: TokenUser,
    @Query('kind') kind?: string,
  ) {
    await this.settings.assertRoadmapV2();
    return this.panel.runChecks(user.id, code, kind);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post('items/:code/checks/:kind/findings/:findingId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Fix or Dismiss one review finding, with a reason (recorded)',
  })
  async resolveFinding(
    @Param('code') code: string,
    @Param('kind') kind: string,
    @Param('findingId') findingId: string,
    @Body() dto: RoadmapResolveFindingDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.settings.assertRoadmapV2();
    return this.panel.resolveFinding(user.id, code, kind, findingId, dto);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Put('items/:code/success-measure')
  @ApiOperation({
    summary:
      'Set the success measure; once frozen a change needs a reason, which is recorded',
  })
  async setSuccessMeasure(
    @Param('code') code: string,
    @Body() dto: RoadmapSuccessMeasureDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.settings.assertRoadmapV2();
    return this.panel.setSuccessMeasure(user.id, code, dto.measure, dto.reason);
  }
}
