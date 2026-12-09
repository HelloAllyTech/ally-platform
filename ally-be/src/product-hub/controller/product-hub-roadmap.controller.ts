import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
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
import { ProductHubChooseLeaderDto } from '../dto/product-hub-roadmap.dto';
import { OpportunitiesService } from '../opportunities/opportunities.service';

type AuthedRequest = { user: { id: number } };

/**
 * The Hub's Roadmap: Opportunities, their documents and their leader (chunk 08). Every route
 * needs PRODUCT_HUB (class level) and the service checks it again. Nothing here generates an
 * Opportunity: that happens in code when an idea's pieces lock. The old Roadmap is not read or
 * written.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/roadmap')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubRoadmapController {
  constructor(private readonly opportunities: OpportunitiesService) {}

  @Get()
  @ApiOperation({ summary: 'The Roadmap feed: Opportunities, newest first' })
  feed(@Req() req: AuthedRequest) {
    return this.opportunities.feed(req.user.id);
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

  @Get(':code/prd/markdown')
  @Header('Content-Type', 'text/markdown; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'The whole PRD as Markdown, each section under its heading: behind Download and Copy for Claude Code',
  })
  async prdMarkdown(@Req() req: AuthedRequest, @Param('code') code: string) {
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
}
