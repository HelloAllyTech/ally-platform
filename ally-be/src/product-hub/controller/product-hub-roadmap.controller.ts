import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  ProductHubArchiveDto,
  ProductHubChooseLeaderDto,
  ProductHubCommentDto,
  ProductHubHandOverDto,
  ProductHubNotPursuingDto,
  ProductHubOpportunityPatchDto,
  ProductHubOrderDto,
  ProductHubOpportunityStageDto,
  ProductHubPrdSectionEditDto,
  ProductHubPrdSectionReviewDto,
} from '../dto/product-hub-roadmap.dto';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { OpportunityBuilderService } from '../opportunities/opportunity-builder.service';
import { OpportunityLifecycleService } from '../opportunities/opportunity-lifecycle.service';
import { RoadmapOrderService } from '../roadmap-order/roadmap-order.service';
import { PrdDocumentService } from '../prd-document/prd-document.service';

type AuthedRequest = { user: { id: number } };

/**
 * The Hub's Roadmap: Opportunities, their documents and their leader (chunk 08). Every route
 * needs PRODUCT_HUB (class level) and the service checks it again. Nothing here generates an
 * Opportunity: that happens in code when an idea's pieces lock.
 *
 * Chunk 10d: an imported Opportunity reads its old Roadmap item (the one source of truth) and is
 * changed through the old Roadmap's own routes; the lifecycle routes here are for Hub-born ones
 * and refuse an imported one.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/roadmap')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubRoadmapController {
  constructor(
    private readonly opportunities: OpportunitiesService,
    private readonly lifecycle: OpportunityLifecycleService,
    private readonly prdDocument: PrdDocumentService,
    private readonly builder: OpportunityBuilderService,
    private readonly order: RoadmapOrderService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The Roadmap feed: Opportunities, newest first' })
  feed(@Req() req: AuthedRequest) {
    return this.order.feed(req.user.id);
  }

  @Get('goals')
  @ApiOperation({
    summary:
      "The product goals an Opportunity can serve (the old Roadmap's list)",
  })
  goals(@Req() req: AuthedRequest) {
    return this.lifecycle.goals(req.user.id);
  }

  @Get(':code')
  @ApiOperation({
    summary:
      'One Opportunity: its case, evidence numbers, who shaped it, leader and documents',
  })
  detail(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.opportunities.detail(req.user.id, code);
  }

  @Get(':code/prd')
  @ApiOperation({
    summary:
      'Its PRD: every interviewed section with its checks and evidence, and the Markdown',
  })
  prd(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.opportunities.prd(req.user.id, code);
  }

  @Get(':code/prd/document')
  @ApiOperation({
    summary:
      'Its PRD as a written document (chunk 10p): a version (the latest by default), the Version menu and whether a pass is writing. With none yet, the first open starts writing it',
  })
  prdDocumentRead(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Query('version') version?: string,
  ) {
    const n = Number(version);
    return this.prdDocument.read(
      req.user.id,
      code,
      Number.isInteger(n) && n > 0 ? n : null,
    );
  }

  @Post(':code/prd/document/write')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Retry: writes the PRD document again from the locked pieces (capped per pass and per idea a day)',
  })
  prdDocumentWrite(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.prdDocument.retry(req.user.id, code);
  }

  @Patch(':code/prd/document/sections/:key')
  @ApiOperation({
    summary:
      "Edit one PRD section as Markdown (the idea's owner, the leader or the product owner): a new version with its author and a line on what changed",
  })
  prdSectionEdit(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Param('key') key: string,
    @Body() dto: ProductHubPrdSectionEditDto,
  ) {
    return this.prdDocument.editSection(req.user.id, code, key, dto);
  }

  @Post(':code/prd/document/sections/:key/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "For a section a person edited: take the Hub's newer text, or keep the edit (a new version either way)",
  })
  prdSectionReview(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Param('key') key: string,
    @Body() dto: ProductHubPrdSectionReviewDto,
  ) {
    return this.prdDocument.reviewSection(req.user.id, code, key, dto);
  }

  @Get(':code/prd/markdown')
  @Header('Content-Type', 'text/markdown; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'The whole PRD as Markdown, each section under its heading: behind Download and Copy for Claude Code',
  })
  async prdMarkdown(@Req() req: AuthedRequest, @Param('code') code: string) {
    // The written document when it has a version; the check-by-check PRD otherwise.
    const doc = await this.prdDocument
      .markdown(req.user.id, code)
      .catch(() => null);
    if (doc?.markdown) return doc.markdown;
    return (await this.opportunities.prdText(req.user.id, code)).markdown;
  }

  @Get(':code/documents/:pieceKey')
  @ApiOperation({
    summary: 'One of its documents, assembled from its evidence',
  })
  document(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Param('pieceKey') pieceKey: string,
  ) {
    return this.opportunities.document(req.user.id, code, pieceKey);
  }

  @Get(':code/documents/:pieceKey/markdown')
  @Header('Content-Type', 'text/markdown; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'One document as Markdown: the authenticated read behind Download and Open in Claude Code',
  })
  async markdown(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Param('pieceKey') pieceKey: string,
  ) {
    return (await this.opportunities.markdown(req.user.id, code, pieceKey))
      .markdown;
  }

  @Get(':code/leader/options')
  @ApiOperation({
    summary: 'Who can lead it (only for the person who chooses the leader)',
  })
  leaderOptions(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.opportunities.leaderOptions(req.user.id, code);
  }

  @Post(':code/leader')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Choose or change its leader (logged)' })
  chooseLeader(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Body() body: ProductHubChooseLeaderDto,
  ) {
    return this.opportunities.chooseLeader(
      req.user.id,
      code,
      body.leaderUserId,
    );
  }

  // ── Chunk 10d: a Hub-born Opportunity ─────────────────────────────────────────

  @Patch(':code')
  @ApiOperation({ summary: 'Change its title, goal, planned month or size' })
  patch(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Body() body: ProductHubOpportunityPatchDto,
  ) {
    return this.lifecycle.patch(req.user.id, code, body);
  }

  @Post(':code/stage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move it to To build or Building by hand (logged)' })
  setStage(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Body() body: ProductHubOpportunityStageDto,
  ) {
    return this.lifecycle.setStage(req.user.id, code, body.stage);
  }

  @Post(':code/mark-released')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Mark it released (a person's click, never automatic)",
  })
  markReleased(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.lifecycle.markReleased(req.user.id, code);
  }

  @Post(':code/not-pursuing')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Put it aside as Not pursuing, with a reason' })
  notPursuing(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Body() body: ProductHubNotPursuingDto,
  ) {
    return this.lifecycle.notPursuing(
      req.user.id,
      code,
      body.reason,
      body.stopReason,
    );
  }

  @Get(':code/builder')
  @ApiOperation({
    summary:
      "12-15: Send to Builder's choices: Builder's repos, and whether I may send it",
  })
  builderOptions(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.builder.options(req.user.id, code);
  }

  @Post(':code/builder')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "12-15: Send an accepted Opportunity to Builder: a session with its PRD, linked back. Builder's plan picks the repos",
  })
  sendToBuilder(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.builder.send(req.user.id, code);
  }

  @Post(':code/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reopen a Not pursuing Opportunity' })
  reopen(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.lifecycle.reopen(req.user.id, code);
  }

  @Post(':code/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive it, with why when work stopped' })
  archive(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Body() body: ProductHubArchiveDto,
  ) {
    return this.lifecycle.archive(req.user.id, code, body);
  }

  @Post(':code/unarchive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Un-archive it' })
  unarchive(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.lifecycle.unarchive(req.user.id, code);
  }

  @Post(':code/leader/hand-over')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Hand it over to another leader (logged; they are told)',
  })
  handOver(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Body() body: ProductHubHandOverDto,
  ) {
    return this.lifecycle.handOver(req.user.id, code, body.toUserId);
  }

  @Post(':code/order')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Put it at a place in the Roadmap order, where it stays (product owners); null hands it back to the agent',
  })
  setOrder(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Body() body: ProductHubOrderDto,
  ) {
    return body.position == null
      ? this.order.release(req.user.id, code)
      : this.order.move(req.user.id, code, body.position);
  }

  @Post(':code/leader/remove')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove its leader (logged)' })
  removeLeader(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.lifecycle.removeLeader(req.user.id, code);
  }

  @Get(':code/people')
  @ApiOperation({
    summary: 'Who it can be handed to or @mention (Hub holders)',
  })
  people(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.lifecycle.people(req.user.id, code);
  }

  @Get(':code/comments')
  @ApiOperation({ summary: 'Its comments, oldest first' })
  comments(@Req() req: AuthedRequest, @Param('code') code: string) {
    return this.lifecycle.comments(req.user.id, code);
  }

  @Post(':code/comments')
  @ApiOperation({
    summary: 'Comment, and @mention people (only Hub holders are told)',
  })
  comment(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Body() body: ProductHubCommentDto,
  ) {
    return this.lifecycle.comment(
      req.user.id,
      code,
      body.body,
      body.mentionUserIds,
    );
  }
}
