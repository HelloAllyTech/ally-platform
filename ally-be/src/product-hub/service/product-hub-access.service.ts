import { ForbiddenException, Injectable } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';

/**
 * Who may do what with Hub Settings (chunk 01):
 *  - read: whoever holds the platform-only PRODUCT_HUB toggle. The routes enforce it with
 *    @RequireFeatureToggle;
 *  - edit: PRODUCT_HUB plus PRODUCT_HUB_SETTINGS, granted person by person. The owner names the
 *    first editors (PRD O-5).
 */
@Injectable()
export class ProductHubAccessService {
  constructor(private readonly toggles: FeatureToggleService) {}

  async canEdit(userId: number): Promise<boolean> {
    const [hub, settings] = await Promise.all([
      this.toggles.hasToggle(userId, FeatureToggleKey.PRODUCT_HUB),
      this.toggles.hasToggle(userId, FeatureToggleKey.PRODUCT_HUB_SETTINGS),
    ]).catch(() => [false, false]);
    return hub && settings;
  }

  async assertEdit(userId: number): Promise<void> {
    if (!(await this.canEdit(userId))) {
      throw new ForbiddenException(
        "You can read the Hub's Settings but not change them. Ask the product owner to give you Settings access.",
      );
    }
  }

  /** People named in Settings must be platform admins: only they can reach the Hub. */
  async isEligiblePerson(userId: number): Promise<boolean> {
    return this.toggles.isPlatformTierAdmin(userId).catch(() => false);
  }
}
