import { ForbiddenException, Injectable } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { RoadmapRoleService } from 'src/product-planning/service/roadmap-role.service';

/**
 * Who may do what (decisions D3, D9):
 *  - read the strategy document, its versions and evidence: any Roadmap role but None;
 *  - everything else (the feed, answers, edits, comments, settings, budget, runs): the owner,
 *    meaning whoever holds the platform-only STRATEGY_AGENT toggle. The routes enforce the toggle
 *    with @RequireFeatureToggle; `isOwner` is for the read-side `me` endpoint and the socket.
 */
@Injectable()
export class StrategyAccessService {
  constructor(
    private readonly roles: RoadmapRoleService,
    private readonly toggles: FeatureToggleService,
  ) {}

  async isOwner(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.STRATEGY_AGENT)
      .catch(() => false);
  }

  async canRead(userId: number): Promise<boolean> {
    if (await this.isOwner(userId)) return true;
    return (await this.roles.roleOf(userId)) !== 'none';
  }

  async assertRead(userId: number): Promise<void> {
    if (!(await this.canRead(userId))) {
      throw new ForbiddenException(
        'Reading the strategy needs access to the Roadmap. Ask a Roadmap Owner for access.',
      );
    }
  }
}
