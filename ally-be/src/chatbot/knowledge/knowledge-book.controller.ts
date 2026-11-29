import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { KbBookService } from '../../knowledge-base/book/kb-book.service';
import { ChatbotRole } from '../access/chatbot-role.decorator';
import {
  AddBookChunkDto,
  BookSearchQueryDto,
  BookTryQuestionDto,
  EditBookChunkDto,
} from '../dto/knowledge-book.dto';
import { KnowledgeTesterService } from './knowledge-tester.service';
import { ChatbotMemberRole } from '../enum/chatbot.enum';
import { BookRegroupLockGuard } from './knowledge-book-regroup.controller';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

const userId = () => Number(ExecutionManager.getUserId() ?? 0);

/**
 * Assistant book (plan phase P2): an assistant's knowledge as chapters and chunks, hand editing,
 * search and the Sources list. Dark: every route answers 404 unless the assistant has the
 * `knowledge_book` flag. Reading needs Viewer; changing needs Editor (Owner and Editor).
 */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
@CallerScopedRoute()
// Assistant book P9: no edits while a reorganise is in flight (409 book_regrouping).
@UseGuards(BookRegroupLockGuard)
export class KnowledgeBookController {
  constructor(
    private readonly book: KbBookService,
    private readonly tester: KnowledgeTesterService,
  ) {}

  @Get(':id/book/chapters')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'The knowledge book: own chapters with counts and indexing state, then shared chapters (read-only, owner’s title)',
  })
  chapters(@Param('id', ParseUUIDPipe) id: string) {
    return this.book.chapters(id);
  }

  @Get(':id/book/chapters/:chapterId/chunks')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({ summary: 'The passages of one chapter, in reading order' })
  async chapterChunks(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('chapterId', ParseUUIDPipe) chapterId: string,
  ) {
    return { chunks: await this.book.chapterChunks(id, chapterId) };
  }

  @Post(':id/book/chunks')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Add a passage typed by hand. Saved even with no credits; indexed then or later (waitingForCredits)',
  })
  addChunk(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddBookChunkDto,
  ) {
    return this.book.addChunk(id, userId(), dto);
  }

  @Put(':id/book/chunks/:chunkId')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Edit a passage: a new passage replaces it (the old one stays for citations). 409 with both texts when someone saved an edit since',
  })
  editChunk(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('chunkId', ParseUUIDPipe) chunkId: string,
    @Body() dto: EditBookChunkDto,
  ) {
    return this.book.editChunk(id, userId(), chunkId, dto);
  }

  @Delete(':id/book/chunks/:chunkId')
  @HttpCode(204)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Delete a passage: it stops answering at once' })
  async deleteChunk(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('chunkId', ParseUUIDPipe) chunkId: string,
  ) {
    await this.book.deleteChunk(id, userId(), chunkId);
  }

  @Get(':id/book/search')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Search by words and meaning; exact words only when credits are out (meaning: paused)',
  })
  search(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: BookSearchQueryDto,
  ) {
    return this.book.search(id, query.q, {
      chapterId: query.chapterId,
      documentId: query.documentId,
      status: query.status,
    });
  }

  @Post(':id/book/try')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Retrieval tester (K8): which passages a question would be answered from, their scores, and whether it would answer or decline. Meaning search only; no model call',
  })
  tryQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BookTryQuestionDto,
  ) {
    return this.tester.test(id, dto.question);
  }

  @Get(':id/book/sources')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Sources: status, step, last sync, chunk count, the after-upload summary and which actions apply',
  })
  async sources(@Param('id', ParseUUIDPipe) id: string) {
    return { sources: await this.book.sources(id) };
  }

  @Post(':id/book/sources/:documentId/resync')
  @HttpCode(204)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Read an own source again (a web page is fetched again)',
  })
  async resync(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    await this.book.resync(id, userId(), documentId);
  }

  @Post(':id/book/sources/:documentId/archive')
  @HttpCode(204)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Archive an own source: it stops answering, its passages are kept',
  })
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    await this.book.archive(id, userId(), documentId);
  }

  @Delete(':id/book/sources/:documentId')
  @HttpCode(204)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Remove a source from this assistant (a shared one is only detached)',
  })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    await this.book.remove(id, userId(), documentId);
  }

  @Get(':id/book/changes')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({ summary: 'One entry per knowledge operation, newest first' })
  async changes(@Param('id', ParseUUIDPipe) id: string) {
    return { changes: await this.book.changes(id) };
  }
}
