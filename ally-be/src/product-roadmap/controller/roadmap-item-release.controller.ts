import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';

import { PlanSettingsService } from 'src/product-planning/service/plan-settings.service';
import {
  LinkPullRequestsDto,
  LinkedPrsResponseDto,
  UnlinkPullRequestDto,
} from '../dto/item-release.dto';
import { ItemReleaseService } from '../service/item-release.service';
import { RoadmapItemReadService } from '../item/roadmap-item-read.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_PRODUCT_ROADMAP] };

/**
 * Release tracking for roadmap items (Roadmap v2, P1): link a pull request to an idea by hand
 * ("Built elsewhere"), or unlink one that is not its work. Who may is the idea's `can.linkPr`
 * (US-35): its assigned builder, or an Owner. 404 while `roadmap_v2` is off.
 */
@ApiTags('Product Roadmap')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'roadmap/items', version: '1' })
export class RoadmapItemReleaseController {
  constructor(
    private readonly itemReleaseService: ItemReleaseService,
    private readonly settings: PlanSettingsService,
    private readonly reader: RoadmapItemReadService,
  ) {}

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post(':code/linked-prs')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Built elsewhere: link pull requests to an idea',
    description:
      'Links GitHub pull requests (links, or numbers in the monorepo) to the idea with this code. ' +
      'The assigned builder or an Owner. Release tracking then follows them to production and ' +
      'tells the builder once every service they touched is live. Linking never releases the ' +
      'idea: Released is only ever a person marking it (Mark released).',
  })
  @ApiResponse({ status: 200, type: LinkedPrsResponseDto })
  async linkPullRequests(
    @CurrentUser() user: TokenUser,
    @Param('code') code: string,
    @Body() dto: LinkPullRequestsDto,
  ): Promise<LinkedPrsResponseDto> {
    const item = await this.assertCanLink(user.id, code);
    return this.itemReleaseService.linkPullRequests(
      user.id,
      item.code,
      dto.prs,
    );
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post(':code/linked-prs/unlink')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Not this idea's work: unlink a pull request from an idea",
    description:
      'The assigned builder or an Owner. Removes the link and its release rows; a pull request ' +
      'linked by its code is not linked to this idea again unless someone links it by hand.',
  })
  @ApiResponse({ status: 200, type: LinkedPrsResponseDto })
  async unlinkPullRequest(
    @CurrentUser() user: TokenUser,
    @Param('code') code: string,
    @Body() dto: UnlinkPullRequestDto,
  ): Promise<LinkedPrsResponseDto> {
    const item = await this.assertCanLink(user.id, code);
    return this.itemReleaseService.unlinkPullRequest(
      user.id,
      item.code,
      dto.pr,
    );
  }

  private async assertCanLink(userId: number, code: string) {
    await this.settings.assertRoadmapV2();
    const item = await this.reader.detail(userId, code);
    if (!item.can.linkPr) {
      throw new ForbiddenException(
        'Only the builder assigned to this idea, or an Owner, links its pull requests.',
      );
    }
    return item;
  }
}
