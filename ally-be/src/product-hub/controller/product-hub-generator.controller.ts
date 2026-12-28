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
  ProductHubCandidateReactionDto,
  ProductHubProposalChoiceDto,
  ProductHubDraftAnswerDto,
  ProductHubDraftPassDto,
} from '../dto/product-hub-generator.dto';
import { HubGeneratorService } from '../generator/generator.service';
import { HubAgentLearningService } from '../generator/learning.service';

type AuthedRequest = { user: { id: number } };

/**
 * Chunk 13g (plan.md HP12): the weekly Opportunity generator's screens: the run report and Run
 * now (people who edit Hub Settings), a generated draft, and answering or passing its questions.
 * Every route needs PRODUCT_HUB (class level); the Hub agent setting is checked in the service.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/hub-agent')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubGeneratorController {
  constructor(
    private readonly generator: HubGeneratorService,
    private readonly learning: HubAgentLearningService,
  ) {}

  @Get('runs')
  @ApiOperation({
    summary: 'Recent Hub agent runs, the month’s spend and the queue',
  })
  runs(@Req() req: AuthedRequest) {
    return this.generator.runs(req.user.id);
  }

  @Post('runs')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run now: start a Hub agent run' })
  runNow(@Req() req: AuthedRequest) {
    return this.generator.runNow(req.user.id);
  }

  @Get('today')
  @ApiOperation({
    summary: 'Today against the daily minimum and maximum, and why it is short',
  })
  today(@Req() req: AuthedRequest) {
    return this.generator.today(req.user.id);
  }

  @Get('runs/:id')
  @ApiOperation({ summary: 'One run’s report and its drafts' })
  run(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.generator.run(req.user.id, id);
  }

  @Get('questions')
  @ApiOperation({ summary: 'Questions on generated drafts waiting on me' })
  questions(@Req() req: AuthedRequest) {
    return this.generator.questionsFor(req.user.id);
  }

  @Get('candidates')
  @ApiOperation({
    summary:
      'Candidate cards waiting on me as a product owner, and the 👎 reasons',
  })
  async candidates(@Req() req: AuthedRequest) {
    return {
      candidates: await this.generator.candidatesFor(req.user.id),
      declineReasons: this.generator.declineReasons(),
    };
  }

  @Post('candidates/:id/reaction')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '👍, 👎 (with a reason) or Later on a candidate' })
  react(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubCandidateReactionDto,
    @Req() req: AuthedRequest,
  ) {
    return this.generator.react(req.user.id, id, dto);
  }

  @Get('proposals')
  @ApiOperation({
    summary:
      "The Hub agent's suggestions waiting on me as a product owner (tuning, strategy questions)",
  })
  proposals(@Req() req: AuthedRequest) {
    return this.learning.proposalsFor(req.user.id);
  }

  @Post('proposals/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Apply, dismiss, or answer a strategy question' })
  decideProposal(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubProposalChoiceDto,
    @Req() req: AuthedRequest,
  ) {
    return this.learning.decide(req.user.id, id, dto.choice);
  }

  @Get('pass-options')
  @ApiOperation({
    summary: 'Who a question on a generated draft can be passed to',
  })
  passOptions(@Req() req: AuthedRequest) {
    return this.generator.passOptions(req.user.id);
  }

  @Get('drafts/:id')
  @ApiOperation({
    summary: 'One generated draft: PRD draft, signals, questions',
  })
  draft(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.generator.draft(req.user.id, id);
  }

  @Post('drafts/:id/questions/:questionId/answer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Answer a question on a generated draft' })
  answer(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: ProductHubDraftAnswerDto,
    @Req() req: AuthedRequest,
  ) {
    return this.generator.answer(req.user.id, id, questionId, dto);
  }

  @Post('drafts/:id/questions/:questionId/unsure')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "I don't know: the question goes to the next person",
  })
  unsure(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.generator.unsure(req.user.id, id, questionId);
  }

  @Post('drafts/:id/questions/:questionId/pass')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Pass a question on a generated draft to someone else',
  })
  pass(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: ProductHubDraftPassDto,
    @Req() req: AuthedRequest,
  ) {
    return this.generator.pass(req.user.id, id, questionId, dto);
  }
}
