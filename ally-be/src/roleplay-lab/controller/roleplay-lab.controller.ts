import { RoleplayLabReadAuditService } from '../wisdom/service/roleplay-lab-read-audit.service';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProduces,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ROLEPLAY_LAB_PORTRAIT_CACHE_CONTROL } from '../constants/roleplay-lab.constants';
import {
  AddRoleplayLabCommentDto,
  AddRoleplayLabFeedbackDto,
  CreateRoleplayLabBuildDto,
  ListRoleplayLabRunsDto,
  PreviewRoleplayLabVoiceDto,
  RejectRoleplayLabReviewDto,
  SendRoleplayLabBuildMessageDto,
  WriteRoleplayLabBriefDto,
  SetRoleplayLabVoiceDto,
  StartRoleplayLabSessionDto,
} from '../dto/roleplay-lab.dto';
import {
  RoleplayLabBrief,
  RoleplayLabBriefService,
} from '../service/roleplay-lab-brief.service';
import { RoleplayLabBuildService } from '../service/roleplay-lab-build.service';
import {
  RoleplayLabReplySuggestions,
  RoleplayLabSuggestionsService,
} from '../service/roleplay-lab-suggestions.service';
import { RoleplayLabReviewService } from '../service/roleplay-lab-review.service';
import { RoleplayLabRunService } from '../service/roleplay-lab-run.service';
import { RoleplayLabVoiceService } from '../service/roleplay-lab-voice.service';
import { RoleplayLabService } from '../service/roleplay-lab.service';
import {
  RoleplayLabCatalog,
  RoleplayLabCommentItem,
  RoleplayLabFeedbackItem,
  RoleplayLabIngredientCatalog,
  RoleplayLabPracticeCalls,
  RoleplayLabRoleplayVoice,
  RoleplayLabRunDetail,
  RoleplayLabRunPage,
  RoleplayLabSession,
  RoleplayLabVoiceOption,
} from '../type/roleplay-lab.types';

/**
 * The admin Roleplay Lab tab. Every route is gated by the `roleplay_lab`
 * toggle, which nobody holds until an owner switches it on for them.
 */
@ApiTags('Roleplay Lab')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'roleplay-lab', version: '1' })
export class RoleplayLabController {
  constructor(
    private readonly lab: RoleplayLabService,
    private readonly runs: RoleplayLabRunService,
    private readonly voices: RoleplayLabVoiceService,
    private readonly builds: RoleplayLabBuildService,
    private readonly reviews: RoleplayLabReviewService,
    private readonly briefs: RoleplayLabBriefService,
    private readonly suggestions: RoleplayLabSuggestionsService,
    private readonly readAudit: RoleplayLabReadAuditService,
  ) {}

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('roleplays')
  @ApiOperation({
    summary: 'The roleplays the Lab can play, with their run counts',
  })
  async roleplays(): Promise<RoleplayLabCatalog> {
    return { roleplays: await this.lab.catalogWithStats() };
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('roleplays/:id/portrait')
  @ApiProduces('image/webp')
  @ApiOperation({
    summary:
      "A roleplay's portrait (image/webp), relayed from the roleplay worker; 404 when it has none",
  })
  async portrait(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const image = await this.lab.portrait(id);
    res.set({
      'Content-Type': image.contentType,
      'Cache-Control': ROLEPLAY_LAB_PORTRAIT_CACHE_CONTROL,
    });
    res.send(image.bytes);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('roleplays/:id/practice-calls')
  @ApiOperation({
    summary:
      "One whole call per practice player from a roleplay's release scorecard; 404 before it has been run",
  })
  practiceCalls(@Param('id') id: string): Promise<RoleplayLabPracticeCalls> {
    return this.lab.practiceCalls(id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('roleplays/:id/voice')
  @ApiOperation({
    summary:
      "A roleplay's chosen voice (null: its code default) and the last changes, newest first",
  })
  voice(@Param('id') id: string): Promise<RoleplayLabRoleplayVoice> {
    return this.voices.forRoleplay(id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Put('roleplays/:id/voice')
  @ApiOperation({
    summary:
      'Give a roleplay a voice from the catalog, or null for its code default. Used from the next call; every change is recorded.',
  })
  setVoice(
    @Param('id') id: string,
    @Body() dto: SetRoleplayLabVoiceDto,
    @CurrentUser() user: TokenUser,
  ): Promise<RoleplayLabRoleplayVoice> {
    return this.lab.setVoice(id, dto.voiceId, user.id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('voices')
  @ApiOperation({
    summary:
      'The English voices a Lab roleplay can be given (active voice catalog rows), Indian English first',
  })
  async listVoices(): Promise<{ voices: RoleplayLabVoiceOption[] }> {
    return { voices: await this.voices.list() };
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('voices/:voiceId/preview')
  @ApiProduces('audio/mpeg')
  @ApiOperation({
    summary: 'Hear a voice the Lab can use say a short line (audio/mpeg)',
  })
  async previewVoice(
    @Param('voiceId', ParseUUIDPipe) voiceId: string,
    @Query() query: PreviewRoleplayLabVoiceDto,
    @Res() res: Response,
  ): Promise<void> {
    const audio = await this.voices.previewAudio(voiceId, query.text);
    res.set({
      'Content-Type': 'audio/mpeg',
      'Content-Disposition': 'inline; filename=preview.mp3',
    });
    res.send(audio);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('ingredients')
  @ApiOperation({
    summary:
      'The shared ingredients Lab roleplays are built from, with their docs and who uses them',
  })
  ingredients(): Promise<RoleplayLabIngredientCatalog> {
    return this.lab.ingredients();
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('sessions')
  @ApiOperation({
    summary:
      'Play a roleplay: a run, and a LiveKit room with the roleplay worker dispatched into it',
  })
  startSession(
    @Body() dto: StartRoleplayLabSessionDto,
    @CurrentUser() user: TokenUser,
  ): Promise<RoleplayLabSession> {
    return this.lab.startSession(user, dto);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('runs')
  @ApiOperation({ summary: 'Recorded runs, newest first' })
  listRuns(
    @Query() query: ListRoleplayLabRunsDto,
    @CurrentUser() user: TokenUser,
  ): Promise<RoleplayLabRunPage> {
    return this.runs.list(query, { userId: user.id }, { names: true });
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('runs/:ref')
  @ApiOperation({
    summary: 'One run (LAB-001-R12, R12 or its id) with its log and feedback',
  })
  async run(
    @Param('ref') ref: string,
    @CurrentUser() user: TokenUser,
  ): Promise<RoleplayLabRunDetail> {
    const run = await this.runs.detail(ref, { names: true });
    // Raw play: nothing is returned without a record of who read which run.
    await this.readAudit.log({
      via: 'admin',
      userId: user.id,
      tool: 'run',
      runRefs: [run.ref],
    });
    return run;
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('runs/:ref/feedback')
  @ApiOperation({ summary: 'Add feedback to a run (it is never overwritten)' })
  addFeedback(
    @Param('ref') ref: string,
    @Body() dto: AddRoleplayLabFeedbackDto,
    @CurrentUser() user: TokenUser,
  ): Promise<RoleplayLabFeedbackItem> {
    return this.runs.addFeedback(ref, user.id, dto);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('runs/:ref/comments')
  @ApiOperation({
    summary:
      "Comment on words selected in a run's conversation (it is never overwritten)",
  })
  addComment(
    @Param('ref') ref: string,
    @Body() dto: AddRoleplayLabCommentDto,
    @CurrentUser() user: TokenUser,
  ): Promise<RoleplayLabCommentItem> {
    return this.runs.addComment(ref, user.id, dto);
  }

  // -- Build: a person chats, a coding agent writes the roleplay -------------
  // ally-ai-learn answers 404 on all of these until its builder is switched on.

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('builds')
  @ApiOperation({ summary: 'The builds, newest first' })
  listBuilds(): Promise<unknown> {
    return this.builds.list();
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('builds')
  @ApiOperation({
    summary:
      'Start a build: its own copy of the service, and a coding agent to chat with',
  })
  createBuild(
    @Body() dto: CreateRoleplayLabBuildDto,
    @CurrentUser() user: TokenUser,
  ): Promise<unknown> {
    return this.builds.create(user, dto.title);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('builds/brief')
  @ApiOperation({
    summary:
      "Write a brief for the builder from a trainer's rough idea (nothing is built)",
  })
  writeBrief(@Body() dto: WriteRoleplayLabBriefDto): Promise<RoleplayLabBrief> {
    return this.briefs.write(dto.idea);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('builds/:id')
  @ApiOperation({
    summary: 'A build: its conversation, the files it changed and its check',
  })
  readBuild(@Param('id') id: string): Promise<unknown> {
    return this.builds.read(id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('builds/:id/preview')
  @ApiOperation({
    summary:
      'The roleplay a build has written so far: who the character is, what they keep back, the twists, the agents and the test situations',
  })
  previewBuild(@Param('id') id: string): Promise<unknown> {
    return this.builds.preview(id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('builds/:id/suggestions')
  @ApiOperation({
    summary:
      "One-click replies to the builder's last message, while it waits for the trainer",
  })
  suggestReplies(
    @Param('id') id: string,
  ): Promise<RoleplayLabReplySuggestions> {
    return this.suggestions.forBuild(id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('builds/:id/messages')
  @ApiOperation({ summary: 'Say something to the build’s agent' })
  sayToBuild(
    @Param('id') id: string,
    @Body() dto: SendRoleplayLabBuildMessageDto,
    @CurrentUser() user: TokenUser,
  ): Promise<unknown> {
    return this.builds.say(user, id, dto.text);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('builds/:id/abort')
  @ApiOperation({ summary: 'Stop what the build’s agent is doing' })
  abortBuild(@Param('id') id: string): Promise<unknown> {
    return this.builds.abort(id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('builds/:id/discard')
  @ApiOperation({
    summary:
      'Throw away an open build that will not be finished (not one in review or published)',
  })
  discardBuild(@Param('id') id: string): Promise<unknown> {
    return this.builds.discard(id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('builds/:id/verify')
  @ApiOperation({
    summary:
      'Check the build without trusting its agent (runs in the background)',
  })
  verifyBuild(@Param('id') id: string): Promise<unknown> {
    return this.builds.verify(id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('builds/:id/review')
  @ApiOperation({
    summary:
      "Send the build's roleplay for review: its files are frozen as they passed the check, and its chat closes until a reviewer decides",
  })
  submitBuild(
    @Param('id') id: string,
    @CurrentUser() user: TokenUser,
  ): Promise<{ reviewId: string; code: string; roleplayId: string }> {
    return this.builds.submit(user, id);
  }

  // -- Review: roleplays waiting for a person's yes, before they go live -------

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('reviews')
  @ApiOperation({
    summary: 'Roleplays waiting for review, oldest first, and recent decisions',
  })
  listReviews(): Promise<unknown> {
    return this.reviews.list();
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('reviews/:id')
  @ApiOperation({
    summary:
      'A roleplay waiting for review: its test results, practice calls, persona and check',
  })
  readReview(@Param('id', ParseUUIDPipe) id: string): Promise<unknown> {
    return this.reviews.get(id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('reviews/:id/approve')
  @ApiOperation({
    summary:
      'Approve: publish the roleplay exactly as it was tested, and sign off its story version',
  })
  approveReview(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ): Promise<{ roleplayId: string; code: string; version: number }> {
    return this.reviews.approve(user, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('reviews/:id/reject')
  @ApiOperation({
    summary:
      'Send it back to its build with a reason, which its agent gets and the wisdom store keeps',
  })
  rejectReview(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectRoleplayLabReviewDto,
    @CurrentUser() user: TokenUser,
  ): Promise<{ messageSent: boolean; failure: string | null }> {
    return this.reviews.reject(user, id, dto);
  }
}
