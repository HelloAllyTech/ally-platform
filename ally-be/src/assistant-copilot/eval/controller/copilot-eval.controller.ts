import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { PlatformAdminOnly } from 'src/auth/decorators/platform-admin-only.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import {
  LoadCopilotEvalHoldoutDto,
  StartCopilotEvalSuiteDto,
  SubmitCopilotPromptCandidateDto,
} from '../dto/copilot-eval.dto';
import { CopilotEvalHoldoutService } from '../service/copilot-eval-holdout.service';
import { CopilotEvalService } from '../service/copilot-eval.service';

const PROMPT_EDITORS = { permissions: [PERMISSIONS.EDIT_PROMPT] };

/**
 * The good bot copilot's evaluation set: its cases, suites (cases run in a sandbox, a few times),
 * and the gate that publishes a change to one of the copilot's prompts only when its suite
 * passes. Prompt editors read; platform admins who edit prompts start suites, submit candidates
 * and load the holdout, because every run spends model calls and the holdout must stay unread.
 */
@ApiTags('Good bot copilot eval')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'assistant-copilot/eval', version: '1' })
export class CopilotEvalController {
  constructor(
    private readonly evals: CopilotEvalService,
    private readonly holdout: CopilotEvalHoldoutService,
  ) {}

  @Get('gated-prompts')
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({
    summary:
      "The copilot's prompt codes whose edits go live only through the eval gate, and its targets",
  })
  gatedPrompts() {
    return this.evals.gatedPrompts();
  }

  @Get('cases')
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({ summary: 'The dev cases; the holdout only as counts' })
  listCases() {
    return this.evals.listCases();
  }

  @Get('holdout')
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({
    summary:
      'Whether a holdout is loaded: counts by kind and language, never a case',
  })
  holdoutStatus() {
    return this.holdout.status();
  }

  @Put('holdout')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({
    summary:
      'Load the holdout, replacing the one before. Refused whole, with each bad case and its problems, if any case fails the case lint',
  })
  loadHoldout(
    @Body() dto: LoadCopilotEvalHoldoutDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.holdout.replace(dto.cases, user.id);
  }

  @Delete('holdout')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({
    summary: 'Archive the loaded holdout: the gate goes back to "no holdout"',
  })
  clearHoldout(@CurrentUser() user: TokenUser) {
    return this.holdout.clear(user.id);
  }

  @Post('suites')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({
    summary: 'Run cases on the live prompts; runs in the background',
  })
  startSuite(
    @Body() dto: StartCopilotEvalSuiteDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.evals.startSuite({
      trigger: 'manual',
      split: dto.split,
      caseIds: dto.caseIds,
      repetitions: dto.repetitions,
      overrides: dto.skills?.length ? { skills: dto.skills } : null,
      judge: dto.judge,
      userId: user.id,
    });
  }

  @Get('suites')
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({ summary: 'Recent suites, newest first' })
  listSuites(@Query('limit') limit?: string) {
    return this.evals.listSuites(limit ? Number(limit) : undefined);
  }

  @Get('suites/:id')
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({
    summary: 'A suite with its runs (holdout runs show only pass and fail)',
  })
  getSuite(@Param('id', ParseUUIDPipe) id: string) {
    return this.evals.getSuite(id);
  }

  @Post('suites/:id/cancel')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({
    summary:
      'Stop a running suite: unstarted runs are cancelled, a run in flight finishes',
  })
  cancelSuite(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.evals.cancelSuite(id, user.id);
  }

  @Get('runs/:id')
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({
    summary:
      'One run: what the copilot did, its scores and transcript (not for holdout runs)',
  })
  getRun(@Param('id', ParseUUIDPipe) id: string) {
    return this.evals.getRun(id);
  }

  @Post('prompt-candidates')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.PROMPTS, PROMPT_EDITORS)
  @ApiOperation({
    summary:
      "Propose a change to one of the copilot's gated prompts; it is published only if its eval suite passes",
  })
  submitPromptCandidate(
    @Body() dto: SubmitCopilotPromptCandidateDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.evals.submitPromptCandidate(
      {
        promptCode: dto.promptCode,
        content: dto.content,
        ...(dto.provider !== undefined
          ? { provider: dto.provider || null }
          : {}),
        ...(dto.model !== undefined ? { model: dto.model || null } : {}),
        ...(dto.temperature !== undefined
          ? { temperature: dto.temperature }
          : {}),
      },
      user.id,
      { repetitions: dto.repetitions },
    );
  }
}
