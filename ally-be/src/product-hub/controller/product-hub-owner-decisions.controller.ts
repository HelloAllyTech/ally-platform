import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import {
  ProductHubDraftChangeDto,
  ProductHubOwnerAcceptDto,
  ProductHubOwnerNotNowDto,
  ProductHubOwnerRejectDto,
  ProductHubOwnerSendBackDto,
} from '../dto/product-hub-owner-decisions.dto';
import { ProductHubIdeaPageDto } from '../dto/product-hub-shelf.dto';
import { OwnerDecisionsService } from '../owner-decisions/owner-decisions.service';

type AuthedRequest = { user: { id: number } };

/**
 * 12-15 (plan.md HP11): the product owners' decisions on manual Opportunities, and the draft PRD a
 * creator refines while they wait. Every route needs PRODUCT_HUB (class level); deciding needs a
 * place in Settings' product owners too (checked in the service).
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubOwnerDecisionsController {
  constructor(private readonly decisions: OwnerDecisionsService) {}

  @Get('owner-decisions')
  @ApiOperation({
    summary:
      'My decisions: ideas waiting on me as a product owner, and Opportunities assigned to me I have not opened',
  })
  mine(@Req() req: AuthedRequest) {
    return this.decisions.decisionsFor(req.user.id);
  }

  // Before `:id`, which takes only a UUID.
  @Get('owner-decisions/decided')
  @ApiOperation({
    summary: 'What I accepted or rejected as a product owner, newest first',
  })
  decided(@Req() req: AuthedRequest) {
    return this.decisions.decidedFor(req.user.id);
  }

  @Get('owner-decisions/:id')
  @ApiOperation({ summary: 'One decision, for the product owner’s page' })
  one(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.decisions.detail(req.user.id, id);
  }

  @Post('owner-decisions/:id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Accept: a person builds it (Accepted for building, they lead) or Builder. The first decision wins (409 after)',
  })
  accept(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubOwnerAcceptDto,
    @Req() req: AuthedRequest,
  ) {
    return this.decisions.accept(req.user.id, id, dto);
  }

  @Post('owner-decisions/:id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Send it back with feedback: the idea is Closed and its creator sees why. The first decision wins (409 after)',
  })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubOwnerRejectDto,
    @Req() req: AuthedRequest,
  ) {
    return this.decisions.reject(req.user.id, id, dto);
  }

  @Post('owner-decisions/:id/send-back')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Send a Hub agent PRD back with a comment: it is written again and comes back',
  })
  sendBack(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubOwnerSendBackDto,
    @Req() req: AuthedRequest,
  ) {
    return this.decisions.sendBack(req.user.id, id, dto.comment);
  }

  @Post('owner-decisions/:id/not-now')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Put it off: it goes to the back until something new backs it',
  })
  notNow(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubOwnerNotNowDto,
    @Req() req: AuthedRequest,
  ) {
    return this.decisions.notNow(req.user.id, id, dto.on);
  }

  @Post('owner-decisions/:id/seen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'The assigned person opened it: its Decisions card goes',
  })
  seen(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.decisions.seen(req.user.id, id);
  }

  @Get('ideas/:id/owner-decision')
  @ApiOperation({
    summary:
      'Where the idea stands with the product owners (waiting, accepted, sent back) and whether it can be sent again',
  })
  forIdea(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.decisions.forIdea(req.user.id, id);
  }

  @Post('ideas/:id/owner-decision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Send it to the product owners, once settled and (with a metric) every check passed (creator only)',
  })
  sendAgain(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.decisions.sendAgain(req.user.id, id);
  }

  @Post('ideas/:id/page')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Change the one page of your own PRD and check it again; with no edit it is written again from the interview',
  })
  checkPage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubIdeaPageDto,
    @Req() req: AuthedRequest,
  ) {
    return this.decisions.checkPage(req.user.id, id, dto.edit ?? null);
  }

  @Get('ideas/:id/draft')
  @ApiOperation({
    summary:
      'The draft PRD, before it is an Opportunity: its creator, or a product owner it was sent to',
  })
  draft(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('version') version: string | undefined,
    @Req() req: AuthedRequest,
  ) {
    const v = version != null && /^\d+$/.test(version) ? Number(version) : null;
    return this.decisions.draft(req.user.id, id, v);
  }

  @Get('ideas/:id/draft/changes')
  @ApiOperation({
    summary: 'Changes asked for in words on the draft, oldest first',
  })
  changes(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.decisions.changes(req.user.id, id);
  }

  @Post('ideas/:id/draft/changes')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Ask for a change in words; the Hub rewrites the section it means and the draft takes it',
  })
  askChange(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubDraftChangeDto,
    @Req() req: AuthedRequest,
  ) {
    return this.decisions.askChange(req.user.id, id, dto.body);
  }
}
