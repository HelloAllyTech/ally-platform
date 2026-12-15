import {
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
  constructor(private readonly notes: NotesService) {}

  @Get('notes')
  @ApiOperation({
    summary:
      '12-15: my notes, newest first (Recent chats); withdrawn ones are left out',
  })
  mine(@Req() req: AuthedRequest) {
    return this.notes.mine(req.user.id);
  }

  @Get('notes/:id')
  @ApiOperation({ summary: '12-15: one of my notes, read-only' })
  note(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.notes.get(req.user.id, id);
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
