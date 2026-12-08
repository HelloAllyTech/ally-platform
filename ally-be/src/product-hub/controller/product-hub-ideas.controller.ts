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
import { PieceStateService } from '../pieces/piece-state.service';
import {
  ProductHubCaptureDto,
  ProductHubDictationDto,
  ProductHubIdeaEditDto,
  ProductHubLinkDto,
} from '../dto/product-hub-ideas.dto';

type AuthedRequest = { user: { id: number } };

/**
 * Ideas, notes and capture on Hub Home (chunk 04). Every route needs the PRODUCT_HUB toggle
 * (class level) and touches only the caller's own captures; the similar-notes lookup reads Hub
 * rows only. Nothing here starts a job, an interview or a notification.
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
  ) {}

  @Post()
  @ApiOperation({
    summary:
      'Capture: save the words as an idea, then say what was understood (title, type, area, similar notes)',
  })
  capture(@Body() dto: ProductHubCaptureDto, @Req() req: AuthedRequest) {
    return this.captures.capture(req.user.id, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'My ideas (kind=idea) or My notes (kind=note), newest first',
  })
  list(@Query('kind') kind: string, @Req() req: AuthedRequest) {
    return this.captures.list(req.user.id, kind);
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
  @ApiOperation({ summary: 'One of my captures, its links and similar notes' })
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
  @ApiOperation({ summary: 'Keep it as a note' })
  keepAsNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    return this.captures.keepAsNote(req.user.id, id);
  }

  @Post(':id/make-idea')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Turn a note into an idea' })
  makeIdea(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.captures.makeIdea(req.user.id, id);
  }

  @Post(':id/start-interview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Mark it ready for interview and set up its pieces at the current criteria (no agent runs)',
  })
  async startInterview(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    const idea = await this.captures.startInterview(req.user.id, id);
    // Pins the pieces its type uses (chunk 05, HP5). An idea with no type yet pins later.
    await this.pieces.pinIfReady(req.user.id, id);
    return idea;
  }

  @Post(':id/links')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Link an earlier note or idea as evidence' })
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
