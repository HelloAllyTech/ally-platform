import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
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
  ProductHubComposerTurnDto,
  ProductHubSwitchDto,
} from '../dto/product-hub-front-door.dto';
import { ComposerAgentService } from '../front-door/composer-agent.service';
import { FrontDoorService } from '../front-door/front-door.service';

type AuthedRequest = { user: { id: number; tenantId?: string | null } };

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
  constructor(
    private readonly frontDoor: FrontDoorService,
    private readonly composerAgent: ComposerAgentService,
  ) {}

  @Post('composer/turns')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Chunk 10f: one composer message in its chat (Home or an idea page). With the Hub setting on, the composer agent decides what it is and acts; otherwise the simple rule',
  })
  composerTurn(
    @Body() dto: ProductHubComposerTurnDto,
    @Req() req: AuthedRequest,
  ) {
    return this.composerAgent.send(req.user.id, dto);
  }

  @Get('composer/agent')
  @ApiOperation({
    summary:
      'Chunk 10f: whether composer messages go through the composer agent',
  })
  composerAgentOn(@Req() req: AuthedRequest) {
    return this.composerAgent.agentOn(req.user.id);
  }

  @Get('ideas/:id/composer-turns')
  @ApiOperation({
    summary: "Chunk 10f: the caller's composer turns in one idea's chat",
  })
  composerTurns(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    return this.composerAgent.turns(req.user.id, id);
  }

  @Post('composer/turns/:id/actions/:index/undo')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Chunk 10f: undo one action of a composer turn' })
  undoComposerTurn(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('index', ParseIntPipe) index: number,
    @Req() req: AuthedRequest,
  ) {
    return this.composerAgent.undo(req.user.id, id, index);
  }

  @Post('composer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'One box: read the message as an idea (captured), a question (answered with links), a request (carried out as you) or, with the Hub setting on, something broken (filed as a bug, chunk 10l)',
  })
  composer(@Body() dto: ProductHubComposerDto, @Req() req: AuthedRequest) {
    return this.frontDoor.composer(
      req.user.id,
      dto,
      undefined,
      req.user.tenantId ?? null,
    );
  }

  @Get('composer/chats')
  @ApiOperation({
    summary:
      '12-15: my question chats that are not an idea yet, and my notes (`kind`), for Recent chats, newest activity first',
  })
  questionChats(@Req() req: AuthedRequest) {
    return this.frontDoor.questionChats(req.user.id);
  }

  @Get('composer/chats/:id')
  @ApiOperation({
    summary:
      '12-15: one of my question chats, message by message; `ideaId` once it became an idea',
  })
  questionChat(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    return this.frontDoor.questionChat(req.user.id, id);
  }

  @Post('composer/decisions/:id/undo-bug')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Chunk 10l: Undo on a bug filed from Home. The report stays with Bug Hunter (no route withdraws one); the undo is logged',
  })
  undoBug(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.frontDoor.undoBugReading(req.user.id, id);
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
