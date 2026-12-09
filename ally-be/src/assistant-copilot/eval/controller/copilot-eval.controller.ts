import {
  Body,
  Controller,
  Get,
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
import { PlatformAdminOnly } from 'src/auth/decorators/platform-admin-only.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import {
  StartCopilotEvalSuiteDto,
  SubmitCopilotPromptCandidateDto,
} from '../dto/copilot-eval.dto';
import { CopilotEvalService } from '../service/copilot-eval.service';

const PROMPT_EDITORS = { permissions: [PERMISSIONS.EDIT_PROMPT] };

/**
 * The good bot copilot's evaluation set: its cases, suites (cases run in a sandbox, a few times),
 * and the gate that publishes a change to one of the copilot's prompts only when its suite
 * passes. Prompt editors read; platform admins who edit prompts start suites and submit
 * candidates, because every run spends model calls.
 */
@ApiTags('Good bot copilot eval')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'assistant-copilot/eval', version: '1' })
export class CopilotEvalController {
  constructor(private readonly evals: CopilotEvalService) {}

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
  @ApiOperation({ summary: 'The dev cases; the holdout only as a count' })
  listCases() {
    return this.evals.listCases();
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
