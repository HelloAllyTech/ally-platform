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
import { DraftNotesService } from '../draft-notes/draft-notes.service';
import {
  ProductHubDraftNoteDto,
  ProductHubDraftReplyDto,
} from '../dto/product-hub-roadmap.dto';

type AuthedRequest = { user: { id: number } };

/**
 * Notes in an idea's draft PRD margin (revamp R6): ask the Hub about selected text, or comment for
 * people. Every route needs PRODUCT_HUB; anyone with it may read and write the notes of an idea In
 * interview or an Opportunity.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/ideas/:id/notes')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubDraftNotesController {
  constructor(private readonly notes: DraftNotesService) {}

  @Get()
  @ApiOperation({
    summary: "The draft's margin notes, oldest first, with replies",
  })
  list(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.notes.list(req.user.id, id);
  }

  @Post()
  @ApiOperation({
    summary: 'Ask the Hub about selected text, or comment on it',
  })
  add(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
    @Body() body: ProductHubDraftNoteDto,
  ) {
    return this.notes.add(req.user.id, id, body);
  }

  @Post(':noteId/replies')
  @ApiOperation({ summary: 'Reply to a note' })
  reply(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Req() req: AuthedRequest,
    @Body() body: ProductHubDraftReplyDto,
  ) {
    return this.notes.reply(req.user.id, id, noteId, body.body);
  }

  @Post(':noteId/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resolve a note (its author or the idea’s owner)' })
  resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.notes.resolve(req.user.id, id, noteId);
  }
}
