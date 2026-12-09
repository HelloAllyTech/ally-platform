import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
  ProductHubAnswerDto,
  ProductHubNotSureDto,
} from '../dto/product-hub-interview.dto';
import {
  ProductHubBetDecisionDto,
  ProductHubPassDto,
  ProductHubSendBackDto,
} from '../dto/product-hub-needs-you.dto';
import { NeedsYouService } from '../needs-you/needs-you.service';

type AuthedRequest = { user: { id: number } };

/**
 * Passing questions and Needs you (chunk 07). Every route needs the PRODUCT_HUB toggle (class
 * level) and the service checks it again. A card moves only for its owner (while it waits on
 * them) or its holder; who it may go to and whose answer counts are decided in code.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/needs-you')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubNeedsYouController {
  constructor(private readonly needsYou: NeedsYouService) {}

  @Get()
  @ApiOperation({
    summary:
      'What waits on me (questions passed or sent back to me, oldest first) and my Hub updates',
  })
  list(@Req() req: AuthedRequest) {
    return this.needsYou.list(req.user.id);
  }

  @Get('count')
  @ApiOperation({ summary: 'How many questions wait on me (the header count)' })
  count(@Req() req: AuthedRequest) {
    return this.needsYou.count(req.user.id);
  }

  @Post('updates/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark my Hub updates read' })
  readUpdates(@Req() req: AuthedRequest) {
    return this.needsYou.readUpdates(req.user.id);
  }

  @Get('questions/:questionId/people')
  @ApiOperation({
    summary:
      'Who a question can be passed to: suggested by expertise first, and whether their answer counts',
  })
  people(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.needsYou.people(req.user.id, questionId);
  }

  @Post('questions/:questionId/pass')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Pass a question to someone (the owner) or pass it on (its holder)',
  })
  pass(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: ProductHubPassDto,
    @Req() req: AuthedRequest,
  ) {
    return this.needsYou.pass(req.user.id, questionId, dto.toUserId, dto.note);
  }

  @Post('questions/:questionId/send-back')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a question back to whoever passed it to me' })
  sendBack(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: ProductHubSendBackDto,
    @Req() req: AuthedRequest,
  ) {
    return this.needsYou.sendBack(req.user.id, questionId, dto.reason);
  }

  @Post('questions/:questionId/answer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Answer a question I hold, in my own words' })
  answer(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: ProductHubAnswerDto,
    @Req() req: AuthedRequest,
  ) {
    return this.needsYou.answer(req.user.id, questionId, dto.answer);
  }

  @Post('questions/:questionId/not-sure')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Not sure: the question goes back to the idea's interview",
  })
  notSure(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: ProductHubNotSureDto,
    @Req() req: AuthedRequest,
  ) {
    return this.needsYou.notSure(req.user.id, questionId, dto.note);
  }

  @Post('decisions/:decisionId/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Product owner: accept an idea as worth doing outside the strategy bets',
  })
  acceptBet(
    @Param('decisionId', ParseUUIDPipe) decisionId: string,
    @Body() dto: ProductHubBetDecisionDto,
    @Req() req: AuthedRequest,
  ) {
    return this.needsYou.decideBet(req.user.id, decisionId, true, dto.note);
  }

  @Post('decisions/:decisionId/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Product owner: decline it as outside the strategy bets (the owner is asked to name a bet)',
  })
  declineBet(
    @Param('decisionId', ParseUUIDPipe) decisionId: string,
    @Body() dto: ProductHubBetDecisionDto,
    @Req() req: AuthedRequest,
  ) {
    return this.needsYou.decideBet(req.user.id, decisionId, false, dto.note);
  }

  @Post('questions/:questionId/skip')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Skip a question I hold' })
  skip(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.needsYou.skip(req.user.id, questionId);
  }
}
