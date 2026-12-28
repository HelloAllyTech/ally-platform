import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  ParseEnumPipe,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { AuthPermissions } from 'src/auth/decorators/auth-permissions.decorator';
import { TenantScopedPermissions } from 'src/auth/decorators/own-tenant-scope.decorator';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { AssignmentStatus, SuccessResponse } from 'src/common/type/common.type';
import { TrackService } from '../service/track.service';
import { TrackTenantService } from '../service/track-tenant.service';
import { TrackMediaService } from '../service/track-media.service';
import {
  CreateTrackDto,
  TrackSummaryResponseDto,
} from '../dto/create-track.dto';
import { UpdateTrackDto } from '../dto/update-track.dto';
import {
  UpdateAttemptLimitDto,
  UpdateAttemptLimitResponseDto,
} from '../dto/update-attempt-limit.dto';
import { UpsertTrackStructureDto } from '../dto/upsert-track-structure.dto';
import {
  CreateTrackTenantDto,
  DeleteTrackTenantDto,
} from '../dto/track-tenant.dto';
import {
  DeleteTrackMediaDto,
  TrackMediaUploadRequestDto,
  TrackMediaUploadResponseDto,
} from '../dto/track-media-upload.dto';
import {
  MarkTrackTranslationReviewedDto,
  SetTrackLanguagesDto,
  SetTrackTranslationMediaDto,
  TranslateTrackDto,
  UpdateTrackTranslationFieldsDto,
} from '../dto/track-translation.dto';
import { TrackTranslationService } from '../service/track-translation.service';
import { TrackCoverImageService } from '../service/track-cover-image.service';
import { GenerateTrackCoverImageRequestDto } from '../dto/generate-track-cover-image.dto';
import { ImageGenerationJobService } from 'src/image-generation/service/image-generation-job.service';
import { ImageGenerationJobDto } from 'src/image-generation/dto/image-generation-job.dto';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { TrackSortBy, TrackSortOrder } from '../type/track.type';
import { BranchingResetDto } from '../dto/branching-reset.dto';
import { TrackBranchingService } from '../service/track-branching.service';
import { TrackProgressService } from '../service/track-progress.service';
import { TrackEnrollmentService } from '../service/track-enrollment.service';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { TrackGuideNotesService } from '../service/track-guide-notes.service';
import { UpdateTrackGuideNotesDto } from '../dto/track-guide-notes.dto';
import { TrackCourseFileService } from '../service/track-course-file.service';
import {
  CourseCheckReport,
  CourseFile,
  CourseLabListEntry,
} from '../type/course-file.type';

@ApiTags('Learn Tracks (Admin)')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/learn/admin')
export class TrackAdminController {
  constructor(
    private readonly trackService: TrackService,
    private readonly trackTenantService: TrackTenantService,
    private readonly trackMediaService: TrackMediaService,
    private readonly trackTranslationService: TrackTranslationService,
    private readonly trackCoverImageService: TrackCoverImageService,
    private readonly imageGenerationJobService: ImageGenerationJobService,
    private readonly trackBranchingService: TrackBranchingService,
    private readonly trackGuideNotesService: TrackGuideNotesService,
    private readonly trackProgressService: TrackProgressService,
    private readonly trackEnrollmentService: TrackEnrollmentService,
    private readonly trackCourseFileService: TrackCourseFileService,
  ) {}

  @ApiOperation({ summary: 'List tracks' })
  @ApiQuery({
    name: 'assignmentStatus',
    required: false,
    enum: AssignmentStatus,
    description:
      'Filter by tenant assignment status (requires tenantId; ignored without it)',
  })
  @AuthPermissions([PERMISSIONS.VIEW_ADMIN_TRACKS])
  @Get('tracks')
  async getTracks(
    @Query('status') status?: string,
    @Query('offset') offset?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
    @Query('tenantId', new ParseUUIDPipe({ optional: true })) tenantId?: string,
    @Query(
      'assignmentStatus',
      new ParseEnumPipe(AssignmentStatus, { optional: true }),
    )
    assignmentStatus?: AssignmentStatus,
    @Query('sortBy') sortBy: TrackSortBy = TrackSortBy.UPDATED_AT,
    @Query('order') order: TrackSortOrder = TrackSortOrder.DESC,
  ) {
    return this.trackService.getTracks({
      status: status?.split(',').map((s) => s.trim()),
      offset,
      limit,
      search,
      tenantId,
      assignmentStatus,
      sortBy,
      order,
    });
  }

  @ApiOperation({ summary: 'Presigned upload URL for track media' })
  @ApiResponse({ status: 201, type: TrackMediaUploadResponseDto })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Post('tracks/media/upload-url')
  async getMediaUploadUrl(
    @Body() dto: TrackMediaUploadRequestDto,
  ): Promise<TrackMediaUploadResponseDto> {
    return this.trackMediaService.getPresignedUploadUrl(dto);
  }

  @ApiOperation({
    summary: 'Start generating a course cover image with AI',
    description:
      'Returns 202 with a job id at once — generation can outlast the load ' +
      "balancer's 60 s idle timeout. Poll GET tracks/cover-image/generate/:jobId. " +
      'The trainer-edited prompt is sent to the image provider verbatim; the ' +
      'PNG is stored under track-media/image/. Nothing is saved on the track — ' +
      'the editor applies an accepted image to the form and the normal track ' +
      'save persists it.',
  })
  @ApiResponse({ status: 202, type: ImageGenerationJobDto })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Post('tracks/cover-image/generate')
  @HttpCode(HttpStatus.ACCEPTED)
  async startCoverImageGeneration(
    @Body() dto: GenerateTrackCoverImageRequestDto,
    @CurrentUser() user: TokenUser,
  ): Promise<ImageGenerationJobDto> {
    return this.imageGenerationJobService.start('course-cover', user.id, () =>
      this.trackCoverImageService.generate(dto),
    );
  }

  @ApiOperation({
    summary: 'Poll a course cover image generation',
    description:
      "status is 'running', 'succeeded' (with imageUrl) or 'failed' (with an " +
      'error to show the trainer). Only the user who started it can read it; ' +
      'records expire after an hour.',
  })
  @ApiResponse({ status: 200, type: ImageGenerationJobDto })
  @ApiResponse({ status: 404, description: 'Unknown, expired or not yours' })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Get('tracks/cover-image/generate/:jobId')
  async getCoverImageGeneration(
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @CurrentUser() user: TokenUser,
  ): Promise<ImageGenerationJobDto> {
    return this.imageGenerationJobService.get('course-cover', user.id, jobId);
  }

  // Declared before the `tracks/:id` routes so "media" isn't captured as :id.
  @ApiOperation({ summary: 'Delete uploaded track media' })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Delete('tracks/media')
  async deleteMedia(
    @Body() dto: DeleteTrackMediaDto,
  ): Promise<SuccessResponse> {
    await this.trackService.assertCallerMayDeleteMedia(dto.url);
    return this.trackMediaService.deleteMedia(dto);
  }

  @ApiOperation({
    summary: 'Get track by id with full section/component tree',
  })
  @AuthPermissions([PERMISSIONS.VIEW_ADMIN_TRACK])
  @Get('tracks/:id')
  async getTrackById(@Param('id', ParseUUIDPipe) id: string) {
    return this.trackService.getTrackById(id);
  }

  @ApiOperation({
    summary:
      'Preview the course as a learner before it is published (OPP-0818): enrols the caller with a preview enrolment that does not lock the structure and is cleared when the structure changes or the course is published.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Post('tracks/:id/preview')
  async startPreview(@Param('id', ParseUUIDPipe) id: string) {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackEnrollmentService.enrollForPreview(id);
  }

  @ApiOperation({
    summary: "Start the caller's preview of this course over (OPP-0818)",
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Delete('tracks/:id/preview')
  async resetPreview(@Param('id', ParseUUIDPipe) id: string) {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackEnrollmentService.resetOwnPreview(id);
  }

  @ApiOperation({ summary: 'Create track (draft)' })
  @ApiResponse({ status: 201, type: TrackSummaryResponseDto })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Post('tracks')
  async createTrack(
    @Body() createTrackDto: CreateTrackDto,
  ): Promise<TrackSummaryResponseDto> {
    await this.trackService.assertCallerMayMakeGlobal(createTrackDto.isGlobal);
    return this.trackService.createTrack(createTrackDto);
  }

  @ApiOperation({ summary: 'Update track metadata / status' })
  @ApiResponse({ status: 200, type: TrackSummaryResponseDto })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Put('tracks/:id')
  async updateTrack(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateTrackDto: UpdateTrackDto,
  ): Promise<TrackSummaryResponseDto> {
    await this.trackService.assertCallerMayEdit(id);
    await this.trackService.assertCallerMayMakeGlobal(updateTrackDto.isGlobal);
    return this.trackService.updateTrack(id, updateTrackDto);
  }

  @ApiOperation({
    summary:
      'Upsert the whole section/component tree. Structural edits are rejected with 409 once learners are enrolled.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Put('tracks/:id/structure')
  async upsertTrackStructure(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertTrackStructureDto,
  ): Promise<SuccessResponse> {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackService.upsertStructure(id, dto);
  }

  @ApiOperation({
    summary: "Raise a live component's attempt limit",
    description:
      'Quizzes and annotations. Works on a published course with learners ' +
      'enrolled, where the structure is locked. The limit can only go up (or ' +
      'to null for unlimited); learners who used every attempt can retry at once.',
  })
  @ApiResponse({ status: 200, type: UpdateAttemptLimitResponseDto })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Patch('tracks/items/:trackItemId/attempt-limit')
  async updateAttemptLimit(
    @Param('trackItemId', ParseUUIDPipe) trackItemId: string,
    @Body() dto: UpdateAttemptLimitDto,
  ): Promise<UpdateAttemptLimitResponseDto> {
    return this.trackService.updateAttemptLimit(trackItemId, dto);
  }

  @ApiOperation({
    summary: "Raise a live quiz's attempt limit (legacy path)",
    description:
      'The same as PATCH tracks/items/:trackItemId/attempt-limit. Kept for ' +
      'admin dashboards released before the annotation component gained ' +
      'the feature; remove once admin-v1.117 is no longer in use.',
    deprecated: true,
  })
  @ApiResponse({ status: 200, type: UpdateAttemptLimitResponseDto })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Patch('tracks/items/:trackItemId/quiz/settings')
  async updateQuizSettings(
    @Param('trackItemId', ParseUUIDPipe) trackItemId: string,
    @Body() dto: UpdateAttemptLimitDto,
  ): Promise<UpdateAttemptLimitResponseDto> {
    return this.trackService.updateAttemptLimit(trackItemId, dto);
  }

  /* ---------------------------------------------------------------- *
   * Ally notes (the guided course's course layer)
   * ---------------------------------------------------------------- */

  @ApiOperation({
    summary:
      "The course's notes for Ally and every item's pacing tension (default and override)",
  })
  @AuthPermissions([PERMISSIONS.VIEW_ADMIN_TRACK])
  @Get('tracks/:id/guide-notes')
  async getGuideNotes(@Param('id', ParseUUIDPipe) id: string) {
    return this.trackGuideNotesService.get(id);
  }

  @ApiOperation({
    summary: "Replace the course's notes for Ally and per-item tension",
    description:
      'Refused with 422 GUIDE_NOTES_ANSWER_LEAK when the notes contain the text of a ' +
      'quiz answer (a correct option or accepted answer anywhere in the course): Ally ' +
      'reads these notes and must never hold an answer it could pass on.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Put('tracks/:id/guide-notes')
  async saveGuideNotes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTrackGuideNotesDto,
  ) {
    return this.trackGuideNotesService.save(id, dto);
  }

  /* ---------------------------------------------------------------- *
   * Translations
   *
   * All of these sit on EDIT_ADMIN_TRACK: whoever owns a course's content owns
   * its translations, including publishing them.
   * ---------------------------------------------------------------- */

  @ApiOperation({
    summary:
      "The course's languages with per-language review state, plus every language available to add",
  })
  @AuthPermissions([PERMISSIONS.VIEW_ADMIN_TRACK])
  @Get('tracks/:id/translations')
  async listTrackTranslations(@Param('id', ParseUUIDPipe) id: string) {
    return this.trackTranslationService.listForTrack(id);
  }

  @ApiOperation({
    summary:
      'Set the languages this course should be available in. Newly added languages start translating immediately.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Put('tracks/:id/translations')
  async setTrackLanguages(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetTrackLanguagesDto,
  ) {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackTranslationService.setLanguages(id, dto.languageIds);
  }

  @ApiOperation({
    summary:
      'Run translation. Returns immediately — progress arrives on the /tracks/translations socket.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Post('tracks/:id/translations/translate')
  async translateTrack(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TranslateTrackDto,
  ) {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackTranslationService.translate(id, dto.languageIds);
  }

  @ApiOperation({
    summary:
      'The course in one language: every translatable string beside its English source',
  })
  @AuthPermissions([PERMISSIONS.VIEW_ADMIN_TRACK])
  @Get('tracks/:id/translations/:languageId')
  async getTrackTranslation(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('languageId', ParseIntPipe) languageId: number,
  ) {
    return this.trackTranslationService.getEditorView(id, languageId);
  }

  @ApiOperation({
    summary:
      'Save trainer edits. An edit counts as reviewed and is never overwritten by a later translation run.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Put('tracks/:id/translations/:languageId/fields')
  async updateTrackTranslationFields(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('languageId', ParseIntPipe) languageId: number,
    @Body() dto: UpdateTrackTranslationFieldsDto,
  ) {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackTranslationService.updateFields(id, languageId, dto.edits);
  }

  @ApiOperation({
    summary:
      'Confirm machine output as-is. With no fields named, confirms everything awaiting review.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Post('tracks/:id/translations/:languageId/review')
  async reviewTrackTranslation(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('languageId', ParseIntPipe) languageId: number,
    @Body() dto: MarkTrackTranslationReviewedDto,
  ) {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackTranslationService.markReviewed(
      id,
      languageId,
      dto.fields,
    );
  }

  @ApiOperation({
    summary:
      "Set or clear a localised media URL for a video component, or for one question's media",
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Put('tracks/:id/translations/:languageId/media')
  async setTrackTranslationMedia(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('languageId', ParseIntPipe) languageId: number,
    @Body() dto: SetTrackTranslationMediaDto,
  ): Promise<SuccessResponse> {
    await this.trackService.assertCallerMayEdit(id);
    await this.trackTranslationService.setMediaUrl(
      id,
      languageId,
      dto.trackItemId,
      dto.url ?? null,
      dto.questionId ?? null,
    );
    return { success: true };
  }

  @ApiOperation({
    summary:
      'Make this language available to learners. Rejected while any scoring field is unconfirmed.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Post('tracks/:id/translations/:languageId/publish')
  async publishTrackTranslation(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('languageId', ParseIntPipe) languageId: number,
  ) {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackTranslationService.publish(id, languageId);
  }

  @ApiOperation({
    summary:
      'Take this language off the shelf. Learners mid-course fall back to English.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Post('tracks/:id/translations/:languageId/unpublish')
  async unpublishTrackTranslation(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('languageId', ParseIntPipe) languageId: number,
  ): Promise<SuccessResponse> {
    await this.trackService.assertCallerMayEdit(id);
    await this.trackTranslationService.unpublish(id, languageId);
    return { success: true };
  }

  @ApiOperation({ summary: 'Delete track' })
  @AuthPermissions([PERMISSIONS.DELETE_ADMIN_TRACK])
  @Delete('tracks/:id')
  async deleteTrack(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SuccessResponse> {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackService.deleteTrack(id);
  }

  @ApiOperation({
    summary: 'A course as one file (Course Lab)',
    description:
      'Everything an author writes, nothing the database assigns: sections and ' +
      'items carry keys, roleplays are named by Roleplay Lab code or title, ' +
      'competencies by name. English source only.',
  })
  // Course Lab, like Roleplay Lab: only people the `roleplay_lab` toggle is on for.
  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.EDIT_ADMIN_TRACK],
  })
  @Get('tracks/:id/course-file')
  async exportCourseFile(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CourseFile> {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackCourseFileService.exportCourse(id);
  }

  @ApiOperation({
    summary: 'Course Lab: courses loaded from a course file, with their checks',
    description:
      'Every course loaded from a course file that the caller may see, newest ' +
      'first, each with its check report run on the course as it is now.',
  })
  // Course Lab, like Roleplay Lab: only people the `roleplay_lab` toggle is on for.
  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.EDIT_ADMIN_TRACK],
  })
  @Get('course-lab')
  async listCourseLab(): Promise<CourseLabListEntry[]> {
    return this.trackCourseFileService.listCourseLab();
  }

  @ApiOperation({
    summary: 'A new draft course from a course file (Course Lab)',
    description:
      'Always a new DRAFT. Cleaned and checked exactly like a save in the ' +
      'course builder; every reference this environment lacks is listed in one 400.',
  })
  @ApiResponse({ status: 201, type: TrackSummaryResponseDto })
  // Course Lab, like Roleplay Lab: only people the `roleplay_lab` toggle is on for.
  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.EDIT_ADMIN_TRACK],
  })
  @Post('tracks/course-file')
  async importCourseFile(
    @Body() file: CourseFile,
  ): Promise<TrackSummaryResponseDto> {
    await this.trackService.assertCallerMayMakeGlobal(file?.isGlobal);
    return this.trackCourseFileService.importCourse(file);
  }

  @ApiOperation({
    summary: "A course file's check report, without loading it (Course Lab)",
    description:
      "Runs the import's own checks and Course Lab's code checks (skill " +
      'coverage, length, pass marks, safety) and writes nothing. `ready` is ' +
      'false while any blocking check fails.',
  })
  // Course Lab, like Roleplay Lab: only people the `roleplay_lab` toggle is on for.
  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.EDIT_ADMIN_TRACK],
  })
  @Post('tracks/course-file/check')
  @HttpCode(200)
  async checkCourseFile(@Body() file: CourseFile): Promise<CourseCheckReport> {
    return this.trackCourseFileService.checkCourse(file);
  }

  @ApiOperation({ summary: 'Duplicate track (deep copy → draft)' })
  @AuthPermissions([PERMISSIONS.EDIT_ADMIN_TRACK])
  @Post('tracks/:id/duplicate')
  async duplicateTrack(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TrackSummaryResponseDto> {
    await this.trackService.assertCallerMayEdit(id);
    return this.trackService.duplicateTrack(id);
  }

  @ApiOperation({
    summary: "A learner's open scenario quiz attempts",
    description:
      "The scenario quizzes a learner in the caller's own organisation has " +
      'started but not passed, with attempts used and when a paused round ' +
      'reopens. What the "reopen attempts" action acts on.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_LEARNER_PROGRESS])
  @Get('learners/:userId/scenario-attempts')
  async listLearnerScenarioAttempts(
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.trackBranchingService.listLearnerAttempts(userId);
  }

  @ApiOperation({
    summary: "Reopen a learner's attempts on a scenario quiz now",
    description:
      'A learner who uses every attempt without passing waits for a fresh ' +
      'round to open by itself. This opens it immediately. Only learners in ' +
      "the caller's own organisation can be reset.",
  })
  @AuthPermissions([PERMISSIONS.EDIT_LEARNER_PROGRESS])
  @Post('tracks/items/:trackItemId/branching-reset')
  async resetBranchingAttempts(
    @Param('trackItemId', ParseUUIDPipe) trackItemId: string,
    @Body() dto: BranchingResetDto,
  ) {
    return this.trackBranchingService.resetAttempts(trackItemId, dto.userId);
  }

  @ApiOperation({
    summary: 'Give a learner back their attempt at an assessment roleplay',
    description:
      'An assessment roleplay allows one attempt. This lets the learner take ' +
      'it again; the earlier session and its report are kept. Only learners ' +
      "in the caller's own organisation can be reopened.",
  })
  @AuthPermissions([PERMISSIONS.EDIT_LEARNER_PROGRESS])
  @Post('tracks/items/:trackItemId/assessment-reopen')
  async reopenRoleplayAssessment(
    @Param('trackItemId', ParseUUIDPipe) trackItemId: string,
    @Body() dto: BranchingResetDto,
  ) {
    const tenantId = ExecutionManager.getTenantId();
    if (!tenantId) {
      throw new NotFoundException('Learner progress not found');
    }
    return this.trackProgressService.reopenRoleplayAssessment(
      trackItemId,
      dto.userId,
      tenantId,
    );
  }

  @ApiOperation({
    summary: "A learner's course enrolments",
    description:
      "The courses a learner in the caller's own organisation is enrolled in, " +
      'with progress and, as `accessDenial`, what would keep each course from ' +
      'them if they were not enrolled (null when it is still open to them). ' +
      'What the "remove from course" action acts on.',
  })
  @AuthPermissions([PERMISSIONS.EDIT_LEARNER_PROGRESS])
  @Get('learners/:userId/enrollments')
  async listLearnerEnrollments(@Param('userId', ParseIntPipe) userId: number) {
    return this.trackEnrollmentService.listLearnerEnrollmentsForAdmin(userId);
  }

  @ApiOperation({
    summary: 'Remove a learner from a course',
    description:
      'Ends the enrolment and clears its progress. The course leaves the ' +
      "learner's list unless it is still open to their group, in which case " +
      'they can start it again from the beginning. Only learners in the ' +
      "caller's own organisation can be removed.",
  })
  @AuthPermissions([PERMISSIONS.EDIT_LEARNER_PROGRESS])
  @Delete('learners/:userId/enrollments/:trackEnrollmentId')
  async removeLearnerEnrollment(
    @Param('userId', ParseIntPipe) userId: number,
    @Param('trackEnrollmentId', ParseUUIDPipe) trackEnrollmentId: string,
  ) {
    return this.trackEnrollmentService.removeLearnerEnrollmentForAdmin(
      userId,
      trackEnrollmentId,
    );
  }

  @ApiOperation({ summary: 'Assign tracks to a tenant' })
  @TenantScopedPermissions([PERMISSIONS.EDIT_TRACK_TENANT])
  @Post('tracks/tenant/:tenantId')
  async assignTracksToTenant(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: CreateTrackTenantDto,
  ): Promise<SuccessResponse> {
    return this.trackTenantService.assignTracksToTenant(tenantId, dto);
  }

  @ApiOperation({ summary: 'Remove tracks from a tenant' })
  @TenantScopedPermissions([PERMISSIONS.DELETE_TRACK_TENANT])
  @Delete('tracks/tenant/:tenantId')
  async removeTracksFromTenant(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: DeleteTrackTenantDto,
  ): Promise<SuccessResponse> {
    return this.trackTenantService.removeTracksFromTenant(tenantId, dto);
  }
}
