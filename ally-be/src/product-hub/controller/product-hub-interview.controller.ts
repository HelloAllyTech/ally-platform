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
  ProductHubAnswersDto,
  ProductHubNotQuiteDto,
  ProductHubNotSureDto,
  ProductHubTakeBackDto,
  ProductHubWrittenDto,
} from '../dto/product-hub-interview.dto';
import { InterviewService } from '../interview/interview.service';

type AuthedRequest = { user: { id: number } };

/**
 * An idea's Opportunity case interview (chunk 06). Every route needs the PRODUCT_HUB toggle (class
 * level) and touches only the caller's own ideas; every run checks the toggle again. Answers are
 * kept as the person's words; the agent's grading reaches the lock only through chunk 05's code.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/ideas/:id/interview')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubInterviewController {
  constructor(private readonly interviews: InterviewService) {}

  @Get()
  @ApiOperation({
    summary:
      "One of my ideas' interview: the card waiting, answered cards, research, the agent's state",
  })
  view(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.interviews.view(req.user.id, id);
  }

  @Post('start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Start (or start again) the Opportunity case interview: research first, then one card',
  })
  start(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.interviews.start(req.user.id, id, 'start');
  }

  @Post('sections/:pieceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Add a section the type leaves optional (owner, leader or product owner), then start its interview',
  })
  addSection(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.interviews.addSection(req.user.id, id, pieceId);
  }

  @Post('questions/:questionId/answer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Answer the waiting card in your own words' })
  answer(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: ProductHubAnswerDto,
    @Req() req: AuthedRequest,
  ) {
    return this.interviews.answer(req.user.id, id, questionId, dto.answer, {
      via: dto.via,
      ms: dto.ms,
    });
  }

  @Post('answers')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Send the round: every waiting card answered at once (picked options, a confirm, or your own words), then one pass grades them',
  })
  answers(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubAnswersDto,
    @Req() req: AuthedRequest,
  ) {
    return this.interviews.answerMany(req.user.id, id, dto.answers);
  }

  @Post('written')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Put a part the agent wrote in your own words, before it is decided',
  })
  correctWritten(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubWrittenDto,
    @Req() req: AuthedRequest,
  ) {
    return this.interviews.correctWritten(
      req.user.id,
      id,
      dto.ideaPieceId,
      dto.criterionKey,
      dto.words,
    );
  }

  @Post('checks/not-quite')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Not quite: send back a check the interview worked out, so it is asked again (open sections only)',
  })
  notQuite(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubNotQuiteDto,
    @Req() req: AuthedRequest,
  ) {
    return this.interviews.notQuite(
      req.user.id,
      id,
      dto.ideaPieceId,
      dto.criterionKey,
    );
  }

  @Post('questions/:questionId/not-sure')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Not sure: put the card aside (it may come back later, from another angle)',
  })
  notSure(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: ProductHubNotSureDto,
    @Req() req: AuthedRequest,
  ) {
    return this.interviews.notSure(req.user.id, id, questionId, dto.note);
  }

  @Post('questions/:questionId/skip')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Skip the card' })
  skip(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.interviews.skip(req.user.id, id, questionId);
  }

  @Post('questions/:questionId/take-back')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Answer it myself: take back a check asked twice that still waits, so the interview asks it again',
  })
  takeBack(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: ProductHubTakeBackDto,
    @Req() req: AuthedRequest,
  ) {
    return this.interviews.takeBack(
      req.user.id,
      id,
      questionId,
      dto.criterionKey,
    );
  }
}
