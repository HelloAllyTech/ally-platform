import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
  GradeOverrideDto,
  ResumeRunDto,
  RunUpdateDto,
  UpdateHandbookSettingsDto,
  VisibilityDto,
} from '../dto/handbook-generation.dto';
import {
  AdminChapterView,
  AdminNodeView,
  HandbookBookService,
  SettingsView,
} from '../service/handbook-book.service';
import {
  HandbookRunService,
  PreviewView,
  RunView,
} from '../service/handbook-run.service';
import {
  HandbookVersionService,
  VersionReviewView,
  VersionRowView,
} from '../service/handbook-version.service';

/**
 * Staff surface for writing the handbook (`/admin/book/ai` → Overview, Handbook, Versions,
 * Settings): preview an update for free, run it under a spending limit, follow it, resume or
 * cancel it, review and restore versions, hide a chapter, override a change size, go live.
 *
 * Dark: every route needs the `handbook` feature toggle. Responses are allow-listed views: no key
 * point text, note id, source id or brief crosses to the browser.
 */
@ApiTags('Handbook')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'handbooks/:slug', version: '1' })
export class HandbookGenerationController {
  constructor(
    private readonly runs: HandbookRunService,
    private readonly versions: HandbookVersionService,
    private readonly book: HandbookBookService,
  ) {}

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('updates/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Free preview of what an update would change, with a cost estimate',
  })
  preview(
    @Param('slug') slug: string,
    @CurrentUser() user: TokenUser,
  ): Promise<PreviewView> {
    return this.runs.preview(slug, Number(user?.id) || null);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('updates/run')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start a previewed update under a spending limit' })
  run(
    @Param('slug') slug: string,
    @Body() dto: RunUpdateDto,
    @CurrentUser() user: TokenUser,
  ): Promise<RunView> {
    return this.runs.start(
      slug,
      dto.runId,
      dto.capUsd,
      Number(user?.id) || null,
    );
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Get('runs/:id')
  @ApiOperation({ summary: 'One update: status, phase, progress, spend' })
  getRun(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RunView> {
    return this.runs.get(slug, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('runs/:id/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Continue after the spending limit, a failure or a quality hold',
  })
  resume(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResumeRunDto,
  ): Promise<RunView> {
    return this.runs.resume(slug, id, dto?.capUsd);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('runs/:id/recheck')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Check a held update again (e.g. after hiding problem chapters): no model calls; publishes or stays held',
  })
  recheck(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RunView> {
    return this.runs.recheck(slug, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('runs/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Cancel an update. Finished chapters are kept; nothing is published.',
  })
  cancel(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RunView> {
    return this.runs.cancel(slug, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Get('versions')
  @ApiOperation({ summary: 'Versions, newest first' })
  async listVersions(
    @Param('slug') slug: string,
  ): Promise<{ versions: VersionRowView[] }> {
    const book = await this.runs.book(slug);
    return { versions: await this.versions.list(book.id) };
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Get('versions/:id')
  @ApiOperation({ summary: 'Review changes in one version' })
  async review(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<VersionReviewView> {
    const book = await this.runs.book(slug);
    return this.versions.review(book.id, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('versions/:id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Show an older version again, as a new version' })
  async restore(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ versionId: string }> {
    const book = await this.runs.book(slug);
    return this.versions.restore(book.id, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('visibility')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Hidden or Live for readers' })
  visibility(
    @Param('slug') slug: string,
    @Body() dto: VisibilityDto,
  ): Promise<{ visibility: string }> {
    return this.book.setVisibility(slug, dto.visibility);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Get('outline')
  @ApiOperation({
    summary: 'The handbook outline with each chapter’s latest change',
  })
  outline(@Param('slug') slug: string): Promise<{ nodes: AdminNodeView[] }> {
    return this.book.outline(slug);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Get('chapters/:nodeId')
  @ApiOperation({ summary: 'One chapter: newest text and its history' })
  chapter(
    @Param('slug') slug: string,
    @Param('nodeId', ParseUUIDPipe) nodeId: string,
  ): Promise<AdminChapterView> {
    return this.book.chapter(slug, nodeId);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('nodes/:id/hide')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Take a chapter down at once (reversible)' })
  hide(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ hidden: boolean }> {
    return this.book.setHidden(slug, id, true);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('nodes/:id/unhide')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Show a hidden chapter again' })
  unhide(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ hidden: boolean }> {
    return this.book.setHidden(slug, id, false);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Post('nodes/:id/grade')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Override how big a change was (no new revision)' })
  grade(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GradeOverrideDto,
  ): Promise<AdminChapterView> {
    return this.book.overrideGrade(slug, id, dto.revision, dto.grade);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Get('settings')
  @ApiOperation({ summary: 'Voice, words and limits' })
  settings(@Param('slug') slug: string): Promise<SettingsView> {
    return this.book.settings(slug);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Patch('settings')
  @ApiOperation({ summary: 'Change settings (partial)' })
  updateSettings(
    @Param('slug') slug: string,
    @Body() dto: UpdateHandbookSettingsDto,
  ): Promise<SettingsView> {
    return this.book.updateSettings(slug, dto);
  }
}
