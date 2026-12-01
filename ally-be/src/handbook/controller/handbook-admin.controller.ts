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
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  PresignHandbookSourceDto,
  UpdateHandbookSourceDto,
} from '../dto/handbook.dto';
import {
  HandbookBookService,
  OverviewView,
} from '../service/handbook-book.service';
import {
  HandbookSourceService,
  HandbookSourceView,
} from '../service/handbook-source.service';

/**
 * Staff surface for a handbook (`/admin/book/ai`): add documents, see them being read, name them,
 * remove them. Gated by the `handbook` feature toggle, which nobody holds until it is switched on
 * for them, so the whole feature is dark by default.
 *
 * No endpoint accepts or returns a filename, an embedded title, a file or its text.
 */
@ApiTags('Handbook')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'handbooks/:slug', version: '1' })
export class HandbookAdminController {
  constructor(
    private readonly sources: HandbookSourceService,
    private readonly book: HandbookBookService,
  ) {}

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Get('overview')
  @ApiOperation({
    summary: 'State, counts and the one next step for the Overview tab',
  })
  overview(@Param('slug') slug: string): Promise<OverviewView> {
    return this.book.overview(slug);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Get('sources')
  @ApiOperation({ summary: 'Documents (numbered labels, never names)' })
  async list(
    @Param('slug') slug: string,
    @Query('includeRemoved') includeRemoved?: string,
  ): Promise<{ sources: HandbookSourceView[] }> {
    return {
      sources: await this.sources.list(slug, includeRemoved === 'true'),
    };
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('sources/presign')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Reserve a document label and get a presigned PUT to a random temp key',
  })
  presign(
    @Param('slug') slug: string,
    @Body() dto: PresignHandbookSourceDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.sources.presign(slug, dto, Number(user.id));
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('sources/:id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'The upload finished: verify it and queue reading' })
  confirm(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<HandbookSourceView> {
    return this.sources.confirm(slug, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Patch('sources/:id')
  @ApiOperation({ summary: 'Set or clear the optional private alias' })
  update(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHandbookSourceDto,
  ): Promise<HandbookSourceView> {
    return this.sources.setAlias(slug, id, dto.alias);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('sources/:id/retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retry a document whose file is still waiting' })
  retry(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<HandbookSourceView> {
    return this.sources.retry(slug, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Delete('sources/:id')
  @ApiOperation({
    summary:
      'Remove a document and delete its key points. Irreversible: no file is kept.',
  })
  remove(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ removedKeyPoints: number }> {
    return this.sources.remove(slug, id);
  }
}
