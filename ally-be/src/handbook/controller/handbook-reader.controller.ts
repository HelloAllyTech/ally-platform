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
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { TokenUser } from 'src/auth/type/auth.types';
import { RateLimit } from 'src/rate-limit/decorator/rate-limit.decorator';
import { HANDBOOK_READER_RATE_LIMITS } from '../constants/handbook-reader.constants';
import {
  CreateHandbookReaderNoteDto,
  SyncHandbookReaderStateDto,
  UpdateHandbookReaderNoteDto,
} from '../dto/handbook-reader.dto';
import { HandbookReaderService } from '../service/handbook-reader.service';
import { ReaderNoteView, ReaderStateView } from '../type/handbook-reader.types';

/** Per signed-in reader, not per address: the throttler runs after the JWT guard has set `req.user`. */
const limited = (kind: keyof typeof HANDBOOK_READER_RATE_LIMITS) =>
  RateLimit({
    key: 'userId',
    limit: HANDBOOK_READER_RATE_LIMITS[kind].LIMIT,
    ttl: HANDBOOK_READER_RATE_LIMITS[kind].TTL_MS,
    errorMessage: HANDBOOK_READER_RATE_LIMITS[kind].MESSAGE,
  });

/**
 * A signed-in reader's own handbook data (plans/book-ai §9.10, §9.11; CONTRACT "Reader sync API").
 * Any signed-in account can use it: it is the reader's own data, so there is no role, permission or
 * admin toggle, only a valid login. Every route answers 404 until the book is live.
 *
 * The user is always the caller (`@CurrentUser`); no route takes a user id, and the service scopes
 * every query to it. Nothing here logs a request or response: notes are personal.
 */
@ApiTags('Handbook — reader sync')
@ApiBearerAuth()
@ApiSecurity('access-token')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'books/:slug/me', version: '1' })
export class HandbookReaderController {
  constructor(private readonly service: HandbookReaderService) {}

  @limited('read')
  @Get('state')
  @ApiOperation({
    summary: "The reader's settings, progress, bookmarks and last chapter",
  })
  state(
    @Param('slug') slug: string,
    @CurrentUser() user: TokenUser,
  ): Promise<ReaderStateView> {
    return this.service.getState(slug, user.id);
  }

  @limited('sync')
  @Put('state')
  @ApiOperation({
    summary:
      'Merge a device into the account (last write wins per chapter; adds bookmarks, never removes)',
  })
  syncState(
    @Param('slug') slug: string,
    @Body() dto: SyncHandbookReaderStateDto,
    @CurrentUser() user: TokenUser,
  ): Promise<ReaderStateView> {
    return this.service.syncState(slug, user.id, dto);
  }

  @limited('write')
  @Put('bookmarks/:chapterId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Bookmark a chapter (idempotent)' })
  async addBookmark(
    @Param('slug') slug: string,
    @Param('chapterId', ParseUUIDPipe) chapterId: string,
    @CurrentUser() user: TokenUser,
  ): Promise<void> {
    await this.service.addBookmark(slug, user.id, chapterId);
  }

  @limited('write')
  @Delete('bookmarks/:chapterId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a bookmark (idempotent)' })
  async removeBookmark(
    @Param('slug') slug: string,
    @Param('chapterId', ParseUUIDPipe) chapterId: string,
    @CurrentUser() user: TokenUser,
  ): Promise<void> {
    await this.service.removeBookmark(slug, user.id, chapterId);
  }

  @limited('read')
  @Get('notes')
  @ApiOperation({
    summary: "The reader's highlights and notes, for one chapter or the book",
  })
  @ApiQuery({ name: 'chapterId', required: false })
  notes(
    @Param('slug') slug: string,
    @Query('chapterId', new ParseUUIDPipe({ optional: true }))
    chapterId: string | undefined,
    @CurrentUser() user: TokenUser,
  ): Promise<{ notes: ReaderNoteView[] }> {
    return this.service.listNotes(slug, user.id, chapterId);
  }

  @limited('write')
  @Post('notes')
  @ApiOperation({ summary: 'Save a highlight or a note on a passage' })
  createNote(
    @Param('slug') slug: string,
    @Body() dto: CreateHandbookReaderNoteDto,
    @CurrentUser() user: TokenUser,
  ): Promise<ReaderNoteView> {
    return this.service.createNote(slug, user.id, dto);
  }

  @limited('write')
  @Patch('notes/:id')
  @ApiOperation({
    summary: 'Edit a note, or report the result of re-anchoring it',
  })
  updateNote(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHandbookReaderNoteDto,
    @CurrentUser() user: TokenUser,
  ): Promise<ReaderNoteView> {
    return this.service.updateNote(slug, user.id, id, dto);
  }

  @limited('write')
  @Delete('notes/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete one of your notes' })
  async deleteNote(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ): Promise<void> {
    await this.service.deleteNote(slug, user.id, id);
  }
}
