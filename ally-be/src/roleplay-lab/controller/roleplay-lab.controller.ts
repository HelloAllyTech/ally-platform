import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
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
  CreateRoleplayLabAgentKeyDto,
  ListRoleplayLabRunsDto,
  PreviewRoleplayLabVoiceDto,
  SetRoleplayLabVoiceDto,
  StartRoleplayLabSessionDto,
} from '../dto/roleplay-lab.dto';
import { RoleplayLabAgentKeyService } from '../service/roleplay-lab-agent-key.service';
import { RoleplayLabRunService } from '../service/roleplay-lab-run.service';
import { RoleplayLabVoiceService } from '../service/roleplay-lab-voice.service';
import { RoleplayLabService } from '../service/roleplay-lab.service';
import {
  RoleplayLabAgentKeyRow,
  RoleplayLabCatalog,
  RoleplayLabCommentItem,
  RoleplayLabFeedbackItem,
  RoleplayLabIngredientCatalog,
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
    private readonly keys: RoleplayLabAgentKeyService,
    private readonly voices: RoleplayLabVoiceService,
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
  run(@Param('ref') ref: string): Promise<RoleplayLabRunDetail> {
    return this.runs.detail(ref, { names: true });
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

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('agent-keys')
  @ApiOperation({ summary: "Claude Code keys for the Lab's MCP" })
  async listKeys(): Promise<{ keys: RoleplayLabAgentKeyRow[] }> {
    return { keys: await this.keys.list() };
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('agent-keys')
  @ApiOperation({
    summary:
      'Create a key: read-only, or with write scope for the wisdom store. The key (rlk_…) is in this response only.',
  })
  createKey(
    @Body() dto: CreateRoleplayLabAgentKeyDto,
    @CurrentUser() user: TokenUser,
  ): Promise<{ id: string; key: string; scope: 'read' | 'write' }> {
    return this.keys.create(user.id, dto.label, dto.scope);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Delete('agent-keys/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a key' })
  async revokeKey(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.keys.revoke(id);
  }
}
