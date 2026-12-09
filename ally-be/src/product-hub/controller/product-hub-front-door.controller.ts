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
  ProductHubComposerDto,
  ProductHubSwitchDto,
} from '../dto/product-hub-front-door.dto';
import { FrontDoorService } from '../front-door/front-door.service';

type AuthedRequest = { user: { id: number } };

/**
 * The Hub's front door (chunk 10c): the one composer on Home, one-click corrections and undo,
 * search (Home and the top bar) and the activity log. PRODUCT_HUB at class level; every read is
 * filtered to what the caller could open themselves.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubFrontDoorController {
  constructor(private readonly frontDoor: FrontDoorService) {}

  @Post('composer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'One box: read the message as an idea (captured), a question (answered with links) or a request (carried out as you)',
  })
  composer(@Body() dto: ProductHubComposerDto, @Req() req: AuthedRequest) {
    return this.frontDoor.composer(req.user.id, dto);
  }

  @Post('composer/decisions/:id/switch')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '"This was a question" or "Save as an idea": switch one reading',
  })
  switchReading(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubSwitchDto,
    @Req() req: AuthedRequest,
  ) {
    return this.frontDoor.switchReading(req.user.id, id, dto);
  }

  @Post('composer/decisions/:id/keep')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'The reading was right (logged for the classifier)',
  })
  keep(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.frontDoor.keepReading(req.user.id, id);
  }

  @Post('composer/actions/:id/undo')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Undo one thing a request did for you' })
  undo(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.frontDoor.undoAction(req.user.id, id);
  }

  @Get('search')
  @ApiOperation({
    summary:
      'Search ideas, Opportunities and the old Roadmap copy you can see (by words, title or OPP code)',
  })
  search(@Query('q') q: string, @Req() req: AuthedRequest) {
    return this.frontDoor.search(req.user.id, q);
  }

  @Get('ideas/:id/activity')
  @ApiOperation({ summary: "An idea's activity log, newest first" })
  ideaActivity(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    return this.frontDoor.ideaActivity(req.user.id, id);
  }

  @Get('roadmap/:code/activity')
  @ApiOperation({ summary: "An Opportunity's activity log, newest first" })
  opportunityActivity(@Param('code') code: string, @Req() req: AuthedRequest) {
    return this.frontDoor.opportunityActivity(req.user.id, code);
  }
}
