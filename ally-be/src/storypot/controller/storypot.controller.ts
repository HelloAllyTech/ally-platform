import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import type { TokenUser } from 'src/auth/type/auth.types';
import { RateLimit } from 'src/rate-limit/decorator/rate-limit.decorator';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { User } from 'src/user/entity/user.entity';
import {
  AddPretendAccountDto,
  ChangeRoleDto,
  ChatChangeDto,
  CompleteConnectDto,
  ConfirmShareDto,
  PlatformDto,
  ResolvePostDto,
  SuggestCaptionsDto,
  CreateIngredientDto,
  AskForChangesDto,
  InviteMemberDto,
  MakeFinalVideoDto,
  ReadWebsiteDto,
  SaveStoryboardDto,
  StartVideoDto,
  UpdateIngredientDto,
  UploadIngredientDto,
  WriteVideoDto,
} from '../dto/storypot.dto';
import {
  Caller,
  StorypotAccess,
  StorypotCaller,
} from '../guard/storypot-access.guard';
import { StorypotAccessService } from '../service/storypot-access.service';
import { StorypotAccountsService } from '../service/storypot-accounts.service';
import { StorypotShareService } from '../service/storypot-share.service';
import { StorypotApprovalService } from '../service/storypot-approval.service';
import { StorypotCreditsService } from '../service/storypot-credits.service';
import { StorypotIngredientsService } from '../service/storypot-ingredients.service';
import { StorypotRenderService } from '../service/storypot-render.service';
import { StorypotSettingsService } from '../service/storypot-settings.service';
import { StorypotStorageService } from '../service/storypot-storage.service';
import { StorypotTeamService } from '../service/storypot-team.service';
import { StorypotVideosService } from '../service/storypot-videos.service';
import { StorypotWriterService } from '../service/storypot-writer.service';
import { StorypotWebsiteService } from '../service/storypot-website.service';
import { storypotConfig } from '../storypot.config';
import { STORYPOT_LIMITS } from '../storypot.constants';

/**
 * The organisation's own Storypot routes. Every route but `access` runs StorypotAccessGuard:
 * signed in, on the team of the organisation in the sign-in token, Storypot switched on, and a
 * role that holds the route's ability.
 */
@ApiTags('Storypot')
@Controller('v1/storypot')
export class StorypotController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: StorypotAccessService,
    private readonly team: StorypotTeamService,
    private readonly credits: StorypotCreditsService,
    private readonly ingredients: StorypotIngredientsService,
    private readonly website: StorypotWebsiteService,
    private readonly settings: StorypotSettingsService,
    private readonly storage: StorypotStorageService,
    private readonly videos: StorypotVideosService,
    private readonly render: StorypotRenderService,
    private readonly approval: StorypotApprovalService,
    private readonly writer: StorypotWriterService,
    private readonly accounts: StorypotAccountsService,
    private readonly sharing: StorypotShareService,
  ) {}

  /** Whether the signed-in person belongs in Storypot at all. Never 403: the web app uses it to decide where to send them. */
  @Get('access')
  @UseGuards(JwtAuthGuard)
  getAccess(@CurrentUser() user: TokenUser) {
    return this.access.peek(Number(user.id), user.tenantId);
  }

  @Get('me')
  @StorypotAccess()
  async me(@Caller() caller: StorypotCaller) {
    const [user, tenant, summary, team, switches, connected] =
      await Promise.all([
        this.dataSource.getRepository(User).findOne({
          where: { id: caller.userId, tenantId: caller.tenantId },
          select: ['id', 'name', 'email'],
        }),
        this.dataSource.getRepository(Tenant).findOne({
          where: { id: caller.tenantId },
          select: ['id', 'name'],
        }),
        this.ingredients.summary(caller.tenantId),
        this.team.list(caller.tenantId, caller.userId),
        this.settings.get('switches'),
        this.accounts.list(caller.tenantId),
      ]);
    const ingredientCount = Object.values(summary).reduce(
      (n, s) => n + s.ready + s.held,
      0,
    );
    return {
      user: { name: user?.name ?? '', email: user?.email ?? '' },
      organisation: { id: caller.tenantId, name: tenant?.name ?? '' },
      role: caller.role,
      can: this.access.abilities(caller.role),
      setup: {
        ingredients: ingredientCount > 0,
        team: team.length > 1,
        accounts: connected.accounts.length > 0,
      },
      stopped: switches.stopAll,
      // Sample mode: what is pretend on this machine. Voice and AI are filled in by later stages.
      sample: {
        files: this.storage.usesLocalDisk(),
        ai: this.writer.mode() === 'sample',
        voice: storypotConfig.voiceMode() === 'sample',
      },
    };
  }

  // ---- Ingredients ----

  @Get('ingredients')
  @StorypotAccess('watch')
  async listIngredients(@Caller() caller: StorypotCaller) {
    const [items, summary, theme, website] = await Promise.all([
      this.ingredients.list(caller.tenantId),
      this.ingredients.summary(caller.tenantId),
      this.ingredients.getTheme(caller.tenantId),
      this.website.latest(caller.tenantId),
    ]);
    return { items, summary, theme, website };
  }

  @Put('ingredients/theme')
  @StorypotAccess('editIngredients')
  saveTheme(
    @Caller() caller: StorypotCaller,
    @Body() body: Record<string, unknown>,
  ) {
    return this.ingredients.saveTheme(caller.tenantId, body, caller.userId);
  }

  @Post('ingredients')
  @StorypotAccess('editIngredients')
  createIngredient(
    @Caller() caller: StorypotCaller,
    @Body() body: CreateIngredientDto,
  ) {
    return this.ingredients.createText(caller.tenantId, body, caller.userId);
  }

  @Post('ingredients/upload')
  @RateLimit({
    key: 'userId',
    limit: 60,
    ttl: 60 * 60 * 1000,
    errorMessage:
      'That is a lot of files in one hour. Please try again a little later.',
  })
  @StorypotAccess('editIngredients')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: STORYPOT_LIMITS.documentBytes, files: 1 },
    }),
  )
  uploadIngredient(
    @Caller() caller: StorypotCaller,
    @Body() body: UploadIngredientDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file?.buffer?.length)
      throw new BadRequestException('Choose a file first.');
    return this.ingredients.upload(
      caller.tenantId,
      {
        ...body,
        buffer: file.buffer,
        originalName: file.originalname || 'file',
      },
      caller.userId,
    );
  }

  @Patch('ingredients/:id')
  @StorypotAccess('editIngredients')
  updateIngredient(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateIngredientDto,
  ) {
    return this.ingredients.update(caller.tenantId, id, body);
  }

  /** Only an Owner can say a held item holds no private details. */
  @Post('ingredients/:id/release')
  @StorypotAccess('manageTeam')
  releaseIngredient(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ingredients.release(caller.tenantId, id, caller.userId);
  }

  @Delete('ingredients/:id')
  @HttpCode(204)
  @StorypotAccess('editIngredients')
  async deleteIngredient(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.ingredients.remove(caller.tenantId, id);
  }

  @Get('ingredients/:id/file')
  @Header('Cache-Control', 'private, max-age=300')
  @Header('X-Content-Type-Options', 'nosniff')
  @StorypotAccess('watch')
  async ingredientFile(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.ingredients.file(caller.tenantId, id);
    res.setHeader('Content-Type', file.mime);
    // Documents download; they are never opened inside Ally's own page.
    res.setHeader(
      'Content-Disposition',
      file.mime.startsWith('image/') ? 'inline' : 'attachment',
    );
    return new StreamableFile(file.body);
  }

  // ---- Website ----

  @Post('website/read')
  @RateLimit({
    key: 'userId',
    limit: 10,
    ttl: 60 * 60 * 1000,
    errorMessage:
      'You have read a website 10 times this hour. Please try again a little later.',
  })
  @StorypotAccess('editIngredients')
  readWebsite(@Caller() caller: StorypotCaller, @Body() body: ReadWebsiteDto) {
    return this.website.start(caller.tenantId, body.url, caller.userId);
  }

  @Get('website/read/:id')
  @StorypotAccess('watch')
  websiteRead(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.website.get(caller.tenantId, id);
  }

  // ---- Team ----

  @Get('team')
  @StorypotAccess('watch')
  listTeam(@Caller() caller: StorypotCaller) {
    return this.team.list(caller.tenantId, caller.userId);
  }

  @Post('team/invite')
  @RateLimit({
    key: 'userId',
    limit: 30,
    ttl: 60 * 60 * 1000,
    errorMessage:
      'That is a lot of invitations in one hour. Please try again a little later.',
  })
  @StorypotAccess('manageTeam')
  async invite(
    @Caller() caller: StorypotCaller,
    @Body() body: InviteMemberDto,
  ) {
    const result = await this.team.invite({
      tenantId: caller.tenantId,
      email: body.email,
      role: body.role,
      invitedBy: caller.userId,
      byStaff: false,
    });
    return { id: result.member.id, emailSent: result.emailSent };
  }

  @Post('team/:id/resend')
  @RateLimit({
    key: 'userId',
    limit: 30,
    ttl: 60 * 60 * 1000,
    errorMessage:
      'That is a lot of invitations in one hour. Please try again a little later.',
  })
  @StorypotAccess('manageTeam')
  resend(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.team.resend(caller.tenantId, id);
  }

  @Patch('team/:id')
  @StorypotAccess('manageTeam')
  async changeRole(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ChangeRoleDto,
  ) {
    await this.team.changeRole(caller.tenantId, id, body.role);
    return this.team.list(caller.tenantId, caller.userId);
  }

  @Delete('team/:id')
  @HttpCode(204)
  @StorypotAccess('manageTeam')
  async removeMember(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.team.remove(caller.tenantId, id);
  }

  // ---- Credits ----

  @Get('credits')
  @StorypotAccess('watch')
  async getCredits(@Caller() caller: StorypotCaller) {
    const [summary, prices] = await Promise.all([
      this.credits.summary(caller.tenantId),
      this.settings.get('prices'),
    ]);
    return {
      ...summary,
      prices: {
        finalVideo: prices.finalVideo,
        extraLanguage: prices.extraLanguage,
      },
    };
  }

  // ------------------------------------------------------------------ videos

  @Get('videos')
  @StorypotAccess('watch')
  listVideos(@Caller() caller: StorypotCaller) {
    return this.videos.list(caller.tenantId);
  }

  /** The words out of a Word, PDF or text file, shown in the script box. Nothing is kept. */
  @Post('videos/script-file')
  @HttpCode(200)
  @RateLimit({
    key: 'userId',
    limit: 60,
    ttl: 60 * 60 * 1000,
    errorMessage:
      'That is a lot of files in one hour. Please try again a little later.',
  })
  @StorypotAccess('editVideos')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: STORYPOT_LIMITS.documentBytes, files: 1 },
    }),
  )
  readScriptFile(@UploadedFile() file?: Express.Multer.File) {
    if (!file?.buffer?.length)
      throw new BadRequestException('Choose a file first.');
    return this.videos.readScriptFile(file.buffer);
  }

  @Post('videos')
  @RateLimit({
    key: 'userId',
    limit: 40,
    ttl: 60 * 60 * 1000,
    errorMessage:
      'That is a lot of new videos in one hour. Please try again a little later.',
  })
  @StorypotAccess('editVideos')
  startVideo(@Caller() caller: StorypotCaller, @Body() body: StartVideoDto) {
    return this.videos.startFromScript(caller.tenantId, caller.userId, body);
  }

  /** The templates and styles staff have switched on. */
  @Get('videos/start-options')
  @StorypotAccess('watch')
  startOptions() {
    return this.videos.startOptions();
  }

  /** Ways B and C. Answers `{ questions }` when something is missing, else `{ video }`. */
  @Post('videos/write')
  @HttpCode(200)
  @RateLimit({
    key: 'userId',
    limit: 40,
    ttl: 60 * 60 * 1000,
    errorMessage:
      'That is a lot of new videos in one hour. Please try again a little later.',
  })
  @StorypotAccess('editVideos')
  writeVideo(@Caller() caller: StorypotCaller, @Body() body: WriteVideoDto) {
    return this.videos.startFromBrief(caller.tenantId, caller.userId, body);
  }

  @Get('videos/:id')
  @StorypotAccess('watch')
  getVideo(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.videos.get(caller.tenantId, id);
  }

  /** The one way a storyboard is saved. Always a new numbered version. */
  @Put('videos/:id/storyboard')
  @StorypotAccess('editVideos')
  saveStoryboard(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SaveStoryboardDto,
  ) {
    return this.videos.save(caller.tenantId, id, caller.userId, body);
  }

  /** Asks the agent for a change. It only proposes: nothing is saved by this route. */
  @Post('videos/:id/chat')
  @HttpCode(200)
  @RateLimit({
    key: 'userId',
    limit: 120,
    ttl: 60 * 60 * 1000,
    errorMessage:
      'That is a lot of chat requests in one hour. Please try again a little later.',
  })
  @StorypotAccess('editVideos')
  chatChange(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ChatChangeDto,
  ) {
    return this.videos.proposeChange(caller.tenantId, id, body);
  }

  @Post('videos/:id/undo')
  @HttpCode(200)
  @StorypotAccess('editVideos')
  undoVideo(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.videos.undo(caller.tenantId, id, caller.userId);
  }

  /** Speaks every scene that has no voice yet; scene lengths then follow the voice. */
  @Post('videos/:id/voice')
  @HttpCode(200)
  @RateLimit({
    key: 'userId',
    limit: 60,
    ttl: 3600,
    errorMessage: 'Too many voice requests. Try again in an hour.',
  })
  @StorypotAccess('editVideos')
  addVoice(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.videos.addVoice(caller.tenantId, id, caller.userId);
  }

  @Get('videos/:id/voice/:clipId/file')
  @Header('Cache-Control', 'private, max-age=3600')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Type', 'audio/wav')
  @StorypotAccess('watch')
  async voiceFile(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clipId', ParseUUIDPipe) clipId: string,
  ) {
    return new StreamableFile(
      await this.videos.voiceFile(caller.tenantId, id, clipId),
    );
  }

  // ---- Checks and approval ----

  /** The checks for the version on screen. Never calls the AI: see `runChecks`. */
  @Get('videos/:id/checks')
  @StorypotAccess('watch')
  getChecks(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.approval.report(caller.tenantId, id, caller.userId);
  }

  /** Runs the fact and safety check on this version, once. */
  @Post('videos/:id/checks')
  @HttpCode(200)
  @RateLimit({
    key: 'userId',
    limit: 60,
    ttl: 3600,
    errorMessage: 'Too many checks. Try again in an hour.',
  })
  @StorypotAccess('runChecks')
  runChecks(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.approval.report(caller.tenantId, id, caller.userId, true);
  }

  @Post('videos/:id/claims/:claimId/confirm')
  @HttpCode(200)
  @StorypotAccess('approve')
  confirmClaim(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('claimId', ParseUUIDPipe) claimId: string,
  ) {
    return this.approval.confirmClaim(
      caller.tenantId,
      id,
      caller.userId,
      claimId,
    );
  }

  @Post('videos/:id/ask-changes')
  @HttpCode(200)
  @StorypotAccess('askForChanges')
  askForChanges(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AskForChangesDto,
  ) {
    return this.approval.askForChanges(
      caller.tenantId,
      id,
      caller.userId,
      body.note,
    );
  }

  /** Approves the version on screen and asks for the final video. */
  @Post('videos/:id/approve')
  @HttpCode(200)
  @RateLimit({
    key: 'userId',
    limit: 30,
    ttl: 3600,
    errorMessage: 'Too many approvals. Try again in an hour.',
  })
  @StorypotAccess('approve')
  approveVideo(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: MakeFinalVideoDto,
  ) {
    return this.approval.approve(
      caller.tenantId,
      id,
      caller.userId,
      body.baseVersion,
    );
  }

  /** Puts the final video in the queue. Holds the credits; they come back if it fails. */
  @Post('videos/:id/final')
  @HttpCode(202)
  @RateLimit({
    key: 'userId',
    limit: 30,
    ttl: 3600,
    errorMessage: 'Too many videos asked for. Try again in an hour.',
  })
  @StorypotAccess('approve')
  makeFinal(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: MakeFinalVideoDto,
  ) {
    return this.render.request(
      caller.tenantId,
      caller.userId,
      id,
      body.baseVersion,
    );
  }

  /** The finished video. Anyone on the team can watch and download it. */
  @Get('videos/:id/final/file')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Type', 'video/mp4')
  @StorypotAccess('watch')
  async finalFile(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.render.finalFile(caller.tenantId, id);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="storypot-video-v${file.version}.mp4"`,
    );
    return new StreamableFile(file.body);
  }

  @Get('videos/:id/versions/:version')
  @StorypotAccess('watch')
  getVideoVersion(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    return this.videos.version(caller.tenantId, id, version);
  }

  @Post('videos/:id/versions/:version/restore')
  @HttpCode(200)
  @StorypotAccess('editVideos')
  restoreVideoVersion(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    return this.videos.restore(caller.tenantId, id, caller.userId, version);
  }

  @Post('videos/:id/suggestions/:suggestionId/accept')
  @HttpCode(200)
  @StorypotAccess('editVideos')
  acceptSuggestion(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('suggestionId', ParseUUIDPipe) suggestionId: string,
  ) {
    return this.videos.decideSuggestion(
      caller.tenantId,
      id,
      caller.userId,
      suggestionId,
      true,
    );
  }

  @Post('videos/:id/suggestions/:suggestionId/decline')
  @HttpCode(200)
  @StorypotAccess('editVideos')
  declineSuggestion(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('suggestionId', ParseUUIDPipe) suggestionId: string,
  ) {
    return this.videos.decideSuggestion(
      caller.tenantId,
      id,
      caller.userId,
      suggestionId,
      false,
    );
  }

  // ------------------------------------------------------ connected accounts

  /** Everyone on the team sees which accounts are connected. Never a token. */
  @Get('accounts')
  @StorypotAccess('watch')
  listAccounts(@Caller() caller: StorypotCaller) {
    return this.accounts.list(caller.tenantId);
  }

  /** Owner only: the platform's own sign-in address, with a one-time state value. */
  @Post('accounts/connect')
  @HttpCode(200)
  @RateLimit({
    key: 'userId',
    limit: 20,
    ttl: 3600,
    errorMessage: 'Too many tries to connect. Try again in an hour.',
  })
  @StorypotAccess('manageAccounts')
  startConnect(@Caller() caller: StorypotCaller, @Body() body: PlatformDto) {
    return this.accounts.start(caller.tenantId, caller.userId, body.platform);
  }

  /** Owner only: back from the platform. The state must be this person's, this organisation's, unused. */
  @Post('accounts/complete')
  @HttpCode(200)
  @RateLimit({
    key: 'userId',
    limit: 20,
    ttl: 3600,
    errorMessage: 'Too many tries to connect. Try again in an hour.',
  })
  @StorypotAccess('manageAccounts')
  completeConnect(
    @Caller() caller: StorypotCaller,
    @Body() body: CompleteConnectDto,
  ) {
    return this.accounts.complete(
      caller.tenantId,
      caller.userId,
      body.platform,
      body.code,
      body.state,
    );
  }

  /** Owner only, sample mode: a made-up account that can post nowhere. */
  @Post('accounts/pretend')
  @HttpCode(200)
  @StorypotAccess('manageAccounts')
  addPretendAccount(
    @Caller() caller: StorypotCaller,
    @Body() body: AddPretendAccountDto,
  ) {
    return this.accounts.addPretend(
      caller.tenantId,
      caller.userId,
      body.platform,
      body.failsOnce === true,
    );
  }

  /** Owner only: removes the account and deletes its tokens. */
  @Delete('accounts/:accountId')
  @StorypotAccess('manageAccounts')
  disconnectAccount(
    @Caller() caller: StorypotCaller,
    @Param('accountId', ParseUUIDPipe) accountId: string,
  ) {
    return this.accounts.disconnect(caller.tenantId, caller.userId, accountId);
  }

  // ------------------------------------------------------------------ sharing

  /** The sharing record of a video: who shared what, where and when. */
  @Get('videos/:id/shares')
  @StorypotAccess('watch')
  getShares(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sharing.view(caller.tenantId, id);
  }

  /** Suggested captions. Suggestions only: nothing is saved or posted. */
  @Post('videos/:id/share-captions')
  @HttpCode(200)
  @RateLimit({
    key: 'userId',
    limit: 30,
    ttl: 3600,
    errorMessage: 'Too many caption suggestions. Try again in an hour.',
  })
  @StorypotAccess('share')
  suggestCaptions(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SuggestCaptionsDto,
  ) {
    return this.sharing.suggest(caller.tenantId, id, body.platforms);
  }

  /** An Owner or Approver confirms the exact video, captions and accounts. */
  @Post('videos/:id/shares')
  @HttpCode(200)
  @RateLimit({
    key: 'userId',
    limit: 30,
    ttl: 3600,
    errorMessage: 'Too many shares. Try again in an hour.',
  })
  @StorypotAccess('share')
  confirmShare(
    @Caller() caller: StorypotCaller,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ConfirmShareDto,
  ) {
    return this.sharing.confirm(caller.tenantId, caller.userId, id, body);
  }

  @Post('shares/:shareId/cancel')
  @HttpCode(200)
  @StorypotAccess('share')
  cancelShare(
    @Caller() caller: StorypotCaller,
    @Param('shareId', ParseUUIDPipe) shareId: string,
  ) {
    return this.sharing.cancel(caller.tenantId, caller.userId, shareId);
  }

  @Post('share-posts/:postId/retry')
  @HttpCode(200)
  @StorypotAccess('share')
  retryPost(
    @Caller() caller: StorypotCaller,
    @Param('postId', ParseUUIDPipe) postId: string,
  ) {
    return this.sharing.retry(caller.tenantId, postId);
  }

  /** A person looked at the account and says whether a post we could not confirm went out. */
  @Post('share-posts/:postId/resolve')
  @HttpCode(200)
  @StorypotAccess('share')
  resolvePost(
    @Caller() caller: StorypotCaller,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() body: ResolvePostDto,
  ) {
    return this.sharing.resolve(caller.tenantId, postId, body.wasPosted);
  }
}
