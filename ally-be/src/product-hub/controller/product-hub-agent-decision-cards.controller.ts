import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiAuthGuard } from 'src/auth/guards/api-auth.guard';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import type { NewDecisionCard } from '../decision-cards/decision-cards.rules';
import { AgentDecisionCardDto } from '../dto/product-hub-decision-cards.dto';

/** Sources a machine may post as. `strategy` is left out: its bridge owns those cards. */
const MACHINE_SOURCES = [
  'agents_v2',
  'pm_agent',
  'bug_hunter',
  'hub_agent',
  'other',
];

/**
 * Machine-only: an agent that lives outside ally-be (Agents v2, any future agent) posts a decision
 * card and reads the answer (`x-api-key`, the platform key). Same rules and the same card as every
 * other agent; the person answers it in Decisions and nowhere else. Nobody without PRODUCT_HUB is
 * given a card (`posted: false`). Not toggle-gated itself: with the Hub off for the recipient it
 * stores nothing.
 */
@ApiTags('Product Hub')
@Controller('v1/internal/agent/decision-cards')
@UseGuards(ApiAuthGuard)
@ApiSecurity('api-key')
export class ProductHubAgentDecisionCardsController {
  constructor(private readonly cards: DecisionCardsService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Post a decision card (safe to repeat)' })
  async post(@Body() dto: AgentDecisionCardDto) {
    const source = dto.source ?? 'agents_v2';
    if (!MACHINE_SOURCES.includes(source))
      throw new BadRequestException('Unknown source for this endpoint.');
    return this.cards.post({
      ...dto,
      source,
    } as unknown as NewDecisionCard);
  }

  @Get(':source/:externalRef')
  @ApiOperation({ summary: 'Read a posted card: its status and answer' })
  async read(
    @Param('source') source: string,
    @Param('externalRef') externalRef: string,
  ) {
    const c = await this.cards.forAgent(source, externalRef);
    return {
      id: c.id,
      status: c.status,
      answer: c.answer,
      answeredAt: c.answeredAt,
    };
  }

  @Delete(':source/:externalRef')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take back a card that no longer matters' })
  async withdraw(
    @Param('source') source: string,
    @Param('externalRef') externalRef: string,
  ) {
    return { withdrawn: await this.cards.withdraw(source, externalRef) };
  }
}
