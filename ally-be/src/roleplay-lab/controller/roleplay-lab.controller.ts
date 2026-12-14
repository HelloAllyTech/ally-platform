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
  AddRoleplayLabCommentDto,
  AddRoleplayLabFeedbackDto,
  CreateRoleplayLabAgentKeyDto,
  ListRoleplayLabRunsDto,
  StartRoleplayLabPracticeRunsDto,
  StartRoleplayLabSessionDto,
} from '../dto/roleplay-lab.dto';
import { RoleplayLabAgentKeyService } from '../service/roleplay-lab-agent-key.service';
import { RoleplayLabRunService } from '../service/roleplay-lab-run.service';
import { RoleplayLabService } from '../service/roleplay-lab.service';
import {
  RoleplayLabAgentKeyRow,
  RoleplayLabCatalog,
  RoleplayLabCommentItem,
  RoleplayLabFeedbackItem,
  RoleplayLabIngredientCatalog,
  RoleplayLabPracticeRunsStarted,
  RoleplayLabRunDetail,
  RoleplayLabRunPage,
  RoleplayLabSession,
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
  ) {}

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('roleplays')
  @ApiOperation({
    summary:
      'The roleplays the Lab can play, with their run counts, and the practice players',
  })
  roleplays(): Promise<RoleplayLabCatalog> {
    return this.lab.catalogWithStats();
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
  @Post('practice-runs')
  @ApiOperation({
    summary:
      'Practice runs: AI counselors play a roleplay by text, in the background. 429 past the daily limit, 503 when the worker refuses',
  })
  startPracticeRuns(
    @Body() dto: StartRoleplayLabPracticeRunsDto,
    @CurrentUser() user: TokenUser,
  ): Promise<RoleplayLabPracticeRunsStarted> {
    return this.lab.startPracticeRuns(user, dto);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('runs')
  @ApiOperation({
    summary:
      'Recorded runs, newest first; people, practice or all (the default)',
  })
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
      'Create a read-only key. The key (rlk_…) is in this response only.',
  })
  createKey(
    @Body() dto: CreateRoleplayLabAgentKeyDto,
    @CurrentUser() user: TokenUser,
  ): Promise<{ id: string; key: string }> {
    return this.keys.create(user.id, dto.label);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Delete('agent-keys/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a key' })
  async revokeKey(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.keys.revoke(id);
  }
}
