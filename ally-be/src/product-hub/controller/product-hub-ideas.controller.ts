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
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { DICTATION_MAX_BYTES } from 'src/product-roadmap/draft/roadmap-dictation.service';
import { CaptureDictationService } from '../capture/capture-dictation.service';
import { CaptureService } from '../capture/capture.service';
import { InterviewService } from '../interview/interview.service';
import { PieceStateService } from '../pieces/piece-state.service';
import {
  ProductHubCaptureDto,
  ProductHubDictationDto,
  ProductHubIdeaEditDto,
  ProductHubLinkDto,
  ProductHubStartFromChatDto,
} from '../dto/product-hub-ideas.dto';

type AuthedRequest = { user: { id: number } };

/**
 * Ideas, notes and capture on Hub Home (chunk 04). Every route needs the PRODUCT_HUB toggle
 * (class level) and touches only the caller's own captures; the similar-notes lookup reads Hub
 * rows only. "Start the interview" starts the Opportunity case interview (chunk 06) for the caller's
 * own idea; nothing else here starts a job, and nothing sends a notification.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/ideas')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubIdeasController {
  constructor(
    private readonly captures: CaptureService,
    private readonly dictation: CaptureDictationService,
    private readonly pieces: PieceStateService,
    private readonly interviews: InterviewService,
  ) {}

  @Post()
  @ApiOperation({
    summary:
      'Capture: save the words as a Not started idea, then say what was understood (title, type, area, similar ideas)',
  })
  capture(@Body() dto: ProductHubCaptureDto, @Req() req: AuthedRequest) {
    return this.captures.capture(req.user.id, dto);
  }

  @Get()
  @ApiOperation({
    summary:
      'My ideas, newest first: every state, or one (state=not_started|in_interview|opportunity|closed). kind=idea|note is the pre-HP10 query, still answered.',
  })
  list(
    @Query('state') state: string | undefined,
    @Query('kind') kind: string | undefined,
    @Req() req: AuthedRequest,
  ) {
    return this.captures.list(req.user.id, { state, kind });
  }

  @Get('options')
  @ApiOperation({
    summary: "Settings' current types and the areas already in use",
  })
  options() {
    return this.captures.options();
  }

  /** Memory storage: the clip is a buffer for this request only, never stored. */
  @Post('dictation')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('audio', { limits: { fileSize: DICTATION_MAX_BYTES } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'The Home mic: one clip (max 2 minutes) to editable text. Audio is never stored.',
  })
  dictate(
    @UploadedFile() audio: Express.Multer.File,
    @Body() dto: ProductHubDictationDto,
    @Req() req: AuthedRequest,
  ) {
    return this.dictation.dictate(req.user.id, {
      audio,
      durationMs: dto.durationMs,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'One of my ideas, its links and similar ideas' })
  detail(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.captures.detail(req.user.id, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      "Change the title, type or area. The type can't change once pieces are set up (chunk 05).",
  })
  async edit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubIdeaEditDto,
    @Req() req: AuthedRequest,
  ) {
    await this.pieces.assertTypeChange(req.user.id, id, dto.typeId);
    const idea = await this.captures.edit(req.user.id, id, dto);
    // A type picked on an idea whose interview has started sets up its pieces (chunk 05).
    if (dto.typeId) await this.pieces.pinIfReady(req.user.id, id);
    return idea;
  }

  @Post(':id/keep-as-note')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    deprecated: true,
    summary:
      'Before HP10 (no notes now): an idea in interview goes back to Not started. Kept for older admin builds.',
  })
  keepAsNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    return this.captures.keepAsNote(req.user.id, id);
  }

  @Post(':id/make-idea')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    deprecated: true,
    summary:
      'Before HP10 (no notes now): changes nothing, as every capture is an idea. Kept for older admin builds.',
  })
  makeIdea(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.captures.makeIdea(req.user.id, id);
  }

  @Post(':id/start-interview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Not started → In interview, set up its pieces at the current criteria, and start the Opportunity case interview (research first)',
  })
  async startInterview(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    const idea = await this.captures.startInterview(req.user.id, id);
    // Pins the pieces its type uses (chunk 05, HP5). An idea with no type yet pins later.
    await this.pieces.pinIfReady(req.user.id, id);
    // Chunk 06: the Opportunity case interview starts (quietly does nothing when it can't).
    await this.interviews.startIfReady(req.user.id, id);
    return idea;
  }

  @Post(':id/opportunity')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Chunk 10s: the idea's owner accepts, in its chat, making it an Opportunity once every needed piece is locked (403 for anyone else, 409 when it isn't ready; already one: its code)",
  })
  acceptOpportunity(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    return this.pieces.acceptOpportunity(req.user.id, id);
  }

  @Post(':id/start-from-chat')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Chunk 10f: the first reply in a Not started note's chat. Adds the words, picks a likely type when there is none, and starts the interview",
  })
  async startFromChat(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProductHubStartFromChatDto,
    @Req() req: AuthedRequest,
  ) {
    const out = await this.captures.startFromChat(req.user.id, id, body.words);
    await this.pieces.pinIfReady(req.user.id, id);
    await this.interviews.startIfReady(req.user.id, id);
    return out;
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Close one of my ideas that is Not started or In interview, with no Opportunity (kept for reference; its waiting cards are withdrawn)',
  })
  close(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.captures.close(req.user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Chunk 10i: delete one of my ideas for good, with its chat, answers and pieces. Never an Opportunity or an old Roadmap import',
  })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    await this.captures.remove(req.user.id, id);
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Undo a close: back to Not started' })
  reopen(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.captures.reopen(req.user.id, id);
  }

  @Post(':id/links')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Link an earlier idea as evidence' })
  async link(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubLinkDto,
    @Req() req: AuthedRequest,
  ) {
    await this.captures.link(req.user.id, id, dto.linkedId);
  }

  @Delete(':id/links/:linkedId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a link' })
  async unlink(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('linkedId', ParseUUIDPipe) linkedId: string,
    @Req() req: AuthedRequest,
  ) {
    await this.captures.unlink(req.user.id, id, linkedId);
  }
}
