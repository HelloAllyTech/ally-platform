import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ProductHubOpportunityChatDto } from '../dto/product-hub-roadmap.dto';
import { OpportunityChatService } from '../opportunity-chat/opportunity-chat.service';

type AuthedRequest = { user: { id: number } };

/**
 * An Opportunity's chat, reopened (revamp R9): ask about it, or tell the Hub what changed. Every
 * route needs PRODUCT_HUB; anyone with it may read and write the chat of an Opportunity.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/opportunities/:code/chat')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubOpportunityChatController {
  constructor(private readonly chat: OpportunityChatService) {}

  @Get()
  @ApiOperation({
    summary: "The Opportunity's chat, oldest first, with the Hub's replies",
  })
  list(@Param('code') code: string, @Req() req: AuthedRequest) {
    return this.chat.list(req.user.id, code);
  }

  @Post()
  @ApiOperation({
    summary:
      'Write in the chat: the Hub answers, or suggests a PRD edit when it is a change',
  })
  say(
    @Param('code') code: string,
    @Req() req: AuthedRequest,
    @Body() body: ProductHubOpportunityChatDto,
  ) {
    return this.chat.say(req.user.id, code, body.body);
  }
}
