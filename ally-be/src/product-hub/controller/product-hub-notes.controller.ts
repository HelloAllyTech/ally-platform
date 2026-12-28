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
import { NotesFeedQueryDto } from '../dto/notes-feed.dto';
import { MoveNoteDto } from '../dto/note-move.dto';
import { NoteMoveService } from '../notes/note-move.service';
import { NotesService } from '../notes/notes.service';

type AuthedRequest = { user: { id: number } };

/**
 * Notes (12-15): a note is saved from Home's composer (`POST composer` with `kind: note`). Here it
 * is listed, opened read-only and withdrawn. There is deliberately no route that edits a note.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubNotesController {
  constructor(
    private readonly notes: NotesService,
    private readonly moves: NoteMoveService,
  ) {}

  @Get('notes')
  @ApiOperation({
    summary:
      '12-15: my notes, newest first (Recent chats); withdrawn ones are left out',
  })
  mine(@Req() req: AuthedRequest) {
    return this.notes.mine(req.user.id);
  }

  // Before `notes/:id`, which would read "feed" as an id.
  @Get('notes/feed')
  @ApiOperation({
    summary:
      "12-22: the team's notes and finished interviews, newest first, a page at a time; `author` keeps one person's",
  })
  feed(@Query() query: NotesFeedQueryDto, @Req() req: AuthedRequest) {
    return this.notes.feed(req.user.id, query);
  }

  @Get('notes/:id')
  @ApiOperation({
    summary: "12-15: one note, read-only (12-22: anyone's, with the Hub)",
  })
  note(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.notes.get(req.user.id, id);
  }

  @Post('notes/:id/move')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      '12-28: a product owner moves an old Roadmap idea to To build, with its PRD and number',
  })
  move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: MoveNoteDto,
    @Req() req: AuthedRequest,
  ) {
    return this.moves.move(req.user.id, id, body.leaderUserId);
  }

  @Post('notes/:id/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      '12-15: withdraw my note posted by mistake. It is hidden; its words are never changed',
  })
  withdraw(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.notes.withdraw(req.user.id, id);
  }
}
