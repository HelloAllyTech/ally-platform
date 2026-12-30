import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import {
  StrategyAnswerDto,
  StrategyCommentDto,
  StrategyEditDto,
  StrategyRunsQueryDto,
  StrategySeenDto,
  StrategySettingsDto,
} from '../dto/strategy-agent.dto';
import {
  StrategyAnswerKind,
  StrategyRunKind,
  StrategyRunTrigger,
} from '../enum/strategy-agent.enum';
import { StrategyAccessService } from '../service/strategy-access.service';
import { StrategyAgentSettingsService } from '../service/strategy-agent-settings.service';
import { StrategyDocumentService } from '../service/strategy-document.service';
import { StrategyEditService } from '../service/strategy-edit.service';
import { StrategyEvidenceService } from '../service/strategy-evidence.service';
import { StrategyFeedService } from '../service/strategy-feed.service';
import { StrategyRunService } from '../service/strategy-run.service';
import { StrategySchedulerService } from '../service/strategy-scheduler.service';
import { StrategyViewService } from '../service/strategy-view.service';
import { StrategyAgentBudgetService } from '../service/strategy-agent-budget.service';

type AuthedRequest = { user: { id: number } };

/**
 * Reader routes open like the Roadmap's own read routes, or to the owner through the
 * `strategy_agent` toggle. StrategyAccessService checks the Roadmap role again in the handler.
 */
const READER = {
  permissions: [PERMISSIONS.VIEW_PRODUCT_ROADMAP],
  alsoAllowedBy: FeatureToggleKey.STRATEGY_AGENT,
};

/**
 * The Strategy Agent's HTTP surface. docs/strategy-agent/api.md is the contract the admin tab
 * codes against: keep routes and shapes in step with it. Reader routes need a Roadmap role (or
 * the toggle); owner routes need the platform-only `strategy_agent` toggle.
 */
@ApiTags('Strategy Agent')
@Controller('v1/strategy-agent')
@ApiBearerAuth()
@ApiSecurity('access-token')
export class StrategyAgentController {
  constructor(
    private readonly access: StrategyAccessService,
    private readonly view: StrategyViewService,
    private readonly documents: StrategyDocumentService,
    private readonly evidence: StrategyEvidenceService,
    private readonly feed: StrategyFeedService,
    private readonly edits: StrategyEditService,
    private readonly settings: StrategyAgentSettingsService,
    private readonly runs: StrategyRunService,
    private readonly scheduler: StrategySchedulerService,
    private readonly budget: StrategyAgentBudgetService,
  ) {}

  // ----------------------------------------------------------------------------- reader routes

  @Get('me')
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, READER)
  @ApiOperation({ summary: 'What this user may do here' })
  async me(
    @Req() req: AuthedRequest,
  ): Promise<{ canRead: boolean; isOwner: boolean }> {
    const [canRead, isOwner] = await Promise.all([
      this.access.canRead(req.user.id),
      this.access.isOwner(req.user.id),
    ]);
    return { canRead, isOwner };
  }

  @Get('document')
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, READER)
  @ApiOperation({
    summary: 'The latest strategy document, score trend and open issues',
  })
  async document(@Req() req: AuthedRequest) {
    await this.access.assertRead(req.user.id);
    return this.view.document(await this.access.isOwner(req.user.id));
  }

  @Get('document/versions')
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, READER)
  @ApiOperation({ summary: 'Every version, newest first' })
  async versions(@Req() req: AuthedRequest) {
    await this.access.assertRead(req.user.id);
    return this.view.versions();
  }

  @Get('document/versions/:version')
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, READER)
  @ApiOperation({ summary: 'One version of the document' })
  async version(
    @Param('version', ParseIntPipe) version: number,
    @Req() req: AuthedRequest,
  ) {
    await this.access.assertRead(req.user.id);
    const row = await this.documents.get(version);
    if (!row) throw new NotFoundException('That version does not exist.');
    return { document: this.view.documentShape(row) };
  }

  @Get('removed')
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, READER)
  @ApiOperation({
    summary: 'Statements taken out of the strategy, latest first',
  })
  async removed(@Req() req: AuthedRequest) {
    await this.access.assertRead(req.user.id);
    return this.edits.removed();
  }

  @Get('evidence/:id')
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, READER)
  @ApiOperation({ summary: 'One piece of evidence (scrubbed)' })
  async evidenceItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    await this.access.assertRead(req.user.id);
    const row = await this.evidence.get(id);
    if (!row) throw new NotFoundException('That evidence no longer exists.');
    return {
      id: row.id,
      sourceType: row.sourceType,
      sourceRef: row.sourceRef,
      claim: row.claim,
      excerpt: row.excerpt,
      confidence: Number(row.confidence),
      observedAt: row.observedAt.toISOString(),
    };
  }

  // ------------------------------------------------------------------------------ owner routes

  @Get('state')
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({
    summary: 'The feed, budget, badge, discovery and run status',
  })
  async state(@Req() req: AuthedRequest) {
    await this.settings.touchOwner(req.user.id);
    await this.scheduler.ensureDiscovery(StrategyRunTrigger.TOGGLE);
    return this.view.state();
  }

  @Post('questions/:id/answer')
  @HttpCode(200)
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({
    summary: 'Answer, mark not sure, or skip a card; the slot refills at once',
  })
  @ApiResponse({
    status: 409,
    description: 'The card was already answered or replaced',
  })
  @ApiResponse({ status: 400, description: "The choice doesn't fit the card" })
  async answer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StrategyAnswerDto,
    @Req() req: AuthedRequest,
  ) {
    await this.feed.answer(id, body, req.user.id);
    // The fast pass applies it (a skip only marks it read); every N answers a deep pass follows.
    await this.runs.request(StrategyRunKind.FAST, StrategyRunTrigger.ANSWER);
    if (body.kind !== StrategyAnswerKind.SKIP) {
      const count = await this.settings.countAnswer();
      const settings = await this.settings.get();
      if (count >= settings.answersPerDeepPass) {
        await this.runs.request(
          StrategyRunKind.DEEP,
          StrategyRunTrigger.ANSWER,
        );
      }
    }
    return { feed: await this.view.feedView() };
  }

  @Post('refresh')
  @HttpCode(200)
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'Queue a deep pass now' })
  async refresh(@Req() req: AuthedRequest) {
    await this.settings.touchOwner(req.user.id);
    const settings = await this.settings.get();
    if (!settings.discoveryCompletedAt) {
      return this.runs.request(
        StrategyRunKind.DISCOVERY,
        StrategyRunTrigger.MANUAL,
      );
    }
    return this.runs.request(StrategyRunKind.DEEP, StrategyRunTrigger.MANUAL);
  }

  @Post('sections/:key/edit')
  @HttpCode(200)
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'Edit or add a statement (an owner decision)' })
  async edit(
    @Param('key') key: string,
    @Body() body: StrategyEditDto,
    @Req() req: AuthedRequest,
  ) {
    const { editId } = await this.edits.edit(key, body, req.user.id);
    return { editId };
  }

  @Post('elements/:id/remove')
  @HttpCode(200)
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({
    summary: 'Take a statement out of the strategy (kept, and can come back)',
  })
  async removeElement(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    const { editId } = await this.edits.remove(id, req.user.id);
    return { editId };
  }

  @Post('elements/:id/restore')
  @HttpCode(200)
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'Put a removed statement back as it was' })
  async restoreElement(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    const { editId } = await this.edits.restore(id, req.user.id);
    return { editId };
  }

  @Post('sections/:key/comment')
  @HttpCode(200)
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({
    summary: 'Leave a comment for the agent (read by the next deep pass)',
  })
  async comment(
    @Param('key') key: string,
    @Body() body: StrategyCommentDto,
    @Req() req: AuthedRequest,
  ) {
    const result = await this.edits.comment(key, body.text, req.user.id);
    await this.runs.request(StrategyRunKind.DEEP, StrategyRunTrigger.COMMENT);
    return result;
  }

  @Post('document/seen')
  @HttpCode(200)
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'Record the version the owner has now seen' })
  async seen(@Body() body: StrategySeenDto): Promise<{ ok: true }> {
    await this.settings.patchInternal({ ownerSeenVersion: body.version });
    return { ok: true };
  }

  @Get('settings')
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'Budget, models per role, cadence' })
  async getSettings() {
    return this.view.settingsView();
  }

  @Patch('settings')
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'Change any subset of the settings' })
  async updateSettings(
    @Body() body: StrategySettingsDto,
    @Req() req: AuthedRequest,
  ) {
    const { models, ...rest } = body;
    await this.settings.update(
      {
        ...rest,
        // A null or empty role clears the owner's pick (back to the prompt row, else the tier).
        ...(models
          ? {
              models: Object.fromEntries(
                Object.entries(models).filter(([, v]) => v && v.model),
              ) as Record<string, { provider?: string; model: string }>,
            }
          : {}),
      },
      req.user.id,
    );
    return this.view.settingsView();
  }

  @Get('budget')
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: "This month's spend, level and forecast" })
  async getBudget() {
    return this.view.budgetView(await this.budget.state());
  }

  @Get('runs')
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'Recent runs' })
  async listRuns(@Query() query: StrategyRunsQueryDto) {
    return this.view.runsView(query.limit ?? 20);
  }
}
