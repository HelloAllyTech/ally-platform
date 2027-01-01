import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import {
  ProductHubBetChangeDecisionDto,
  ProductHubBetChangeDto,
  ProductHubMetricDto,
  ProductHubMetricValueDto,
  ProductHubNewMetricDto,
  ProductHubShelfEditDto,
  ProductHubShelfQuestionDto,
} from '../dto/product-hub-shelf.dto';
import { HubMetricsService } from '../shelf/metrics.service';
import { HubPageChangesService } from '../shelf/page-changes.service';
import { HubShelfService } from '../shelf/shelf.service';

type AuthedRequest = { user: { id: number } };

/**
 * 12-29: the shelf of three one-page PRDs and the metrics they are bets on. Every route needs
 * PRODUCT_HUB (class level); deciding and changing a metric need a product owner, checked in the
 * services.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubShelfController {
  constructor(
    private readonly shelves: HubShelfService,
    private readonly metrics: HubMetricsService,
    private readonly changes: HubPageChangesService,
  ) {}

  @Get('shelf')
  @ApiOperation({ summary: 'The PRDs waiting for a decision' })
  shelf(@Req() req: AuthedRequest) {
    return this.shelves.shelf(req.user.id);
  }

  @Get('plan')
  @ApiOperation({
    summary: 'The strategy, goals and work the Hub agent goes by now',
  })
  plan() {
    return this.shelves.plan();
  }

  @Post('shelf/more')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Write more PRDs today' })
  more(@Req() req: AuthedRequest) {
    return this.shelves.more(req.user.id);
  }

  @Patch('shelf/drafts/:id')
  @ApiOperation({ summary: 'Change a PRD by hand while it waits' })
  edit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubShelfEditDto,
    @Req() req: AuthedRequest,
  ) {
    return this.shelves.edit(req.user.id, id, dto);
  }

  @Get('shelf/drafts/:id/talk')
  @ApiOperation({ summary: 'Questions asked and changes made, oldest first' })
  talk(@Param('id', ParseUUIDPipe) id: string) {
    return this.shelves.talk(id);
  }

  @Post('shelf/drafts/:id/talk')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Ask a question; the answer comes in a moment' })
  ask(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubShelfQuestionDto,
    @Req() req: AuthedRequest,
  ) {
    return this.shelves.ask(req.user.id, id, dto.question);
  }

  @Post('roadmap/:code/bet-change')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Change the users, goal, metric or size of an approved PRD: the product owner decides',
  })
  changeBet(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Body() dto: ProductHubBetChangeDto,
  ) {
    return this.changes.ask(req.user.id, code, dto);
  }

  @Delete('roadmap/:code/bet-change')
  @ApiOperation({ summary: 'Take a change that waits back' })
  takeBack(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.changes.takeBack(req.user.id, code);
  }

  @Post('shelf/changes/:id/decide')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a change, or keep the old bet' })
  decideChange(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubBetChangeDecisionDto,
    @Req() req: AuthedRequest,
  ) {
    return this.changes.decide(req.user.id, id, dto);
  }

  @Get('metrics')
  @ApiOperation({ summary: 'The metrics PRDs may move, with their values' })
  list(@Req() req: AuthedRequest) {
    return this.metrics.list(req.user.id);
  }

  @Post('metrics')
  @ApiOperation({ summary: 'Add a metric' })
  add(@Body() dto: ProductHubNewMetricDto, @Req() req: AuthedRequest) {
    return this.metrics.add(req.user.id, dto);
  }

  @Patch('metrics/:id')
  @ApiOperation({ summary: 'Change a metric' })
  change(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubMetricDto,
    @Req() req: AuthedRequest,
  ) {
    return this.metrics.change(req.user.id, id, dto);
  }

  @Post('metrics/:id/values')
  @ApiOperation({ summary: 'Add a measurement; earlier ones are kept' })
  measure(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubMetricValueDto,
    @Req() req: AuthedRequest,
  ) {
    return this.metrics.measure(req.user.id, id, dto);
  }

  @Delete('metrics/:id')
  @ApiOperation({ summary: 'Take a metric off the list; its history is kept' })
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.metrics.remove(req.user.id, id);
  }
}
