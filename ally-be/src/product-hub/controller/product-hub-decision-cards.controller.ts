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
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import { ProductHubDecisionAnswerDto } from '../dto/product-hub-decision-cards.dto';

type AuthedRequest = { user: { id: number } };

/** Decisions, the one inbox: one card at a time. Every route needs PRODUCT_HUB. */
@ApiTags('Product Hub')
@Controller('v1/product-hub/decision-cards')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubDecisionCardsController {
  constructor(private readonly cards: DecisionCardsService) {}

  @Get('next')
  @ApiOperation({ summary: 'The card to decide now, and where it stands' })
  next(
    @Query('exclude') exclude: string | undefined,
    @Req() req: AuthedRequest,
  ) {
    const ids = (exclude ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter((x) => /^[0-9a-f-]{36}$/i.test(x))
      .slice(0, 20);
    return this.cards.next(req.user.id, ids);
  }

  @Get('count')
  @ApiOperation({ summary: 'How many cards wait on me' })
  count(@Req() req: AuthedRequest) {
    return this.cards.count(req.user.id);
  }

  @Get('history')
  @ApiOperation({ summary: 'Cards I decided lately, newest first' })
  history(@Req() req: AuthedRequest) {
    return this.cards.history(req.user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One card of mine' })
  one(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.cards.one(req.user.id, id);
  }

  @Post(':id/answer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Decide a card; the agent that posted it carries on',
  })
  answer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubDecisionAnswerDto,
    @Req() req: AuthedRequest,
  ) {
    return this.cards.answer(req.user.id, id, dto);
  }

  @Post(':id/skip')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move a card to the back of the queue' })
  skip(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.cards.skip(req.user.id, id);
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reopen a card I decided (also how Undo works)' })
  reopen(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.cards.reopen(req.user.id, id);
  }
}
