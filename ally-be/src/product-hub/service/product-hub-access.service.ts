import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { UserRole } from 'src/common/constants/user.constants';
import { UserStatus } from 'src/user/constants/user-status.constants';
import { DataSource } from 'typeorm';
import { loadHubJobs } from '../roles/hub-roles.store';

/**
 * Who may do what with Hub Settings.
 *  - Its tabs, People, Opportunities and Agent (12-25): whoever Settings › People says looks after
 *    Settings, and who holds the platform-only PRODUCT_HUB toggle. They see and change all three;
 *    nobody else sees any.
 *  - PRODUCT_HUB_SETTINGS no longer opens them, with one exception: if nobody who can open the Hub
 *    has the job, its holders do, so Settings can't be locked for good. It still gates what it did
 *    outside the tabs (`canEdit`): the old Roadmap import, the Roadmap's order.
 */
@Injectable()
export class ProductHubAccessService {
  constructor(
    private readonly toggles: FeatureToggleService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async canEdit(userId: number): Promise<boolean> {
    const [hub, settings] = await Promise.all([
      this.toggles.hasToggle(userId, FeatureToggleKey.PRODUCT_HUB),
      this.toggles.hasToggle(userId, FeatureToggleKey.PRODUCT_HUB_SETTINGS),
    ]).catch(() => [false, false]);
    return hub && settings;
  }

  /** Whether this person sees and changes Settings' tabs. */
  async looksAfterSettings(userId: number): Promise<boolean> {
    const holders = await this.toggles
      .listEnabledHolderIds(FeatureToggleKey.PRODUCT_HUB)
      .catch(() => [] as number[]);
    const hub = new Set(holders.map(Number));
    if (!hub.has(Number(userId))) return false;
    const jobs = await loadHubJobs(this.dataSource);
    const keepers = jobs.ids('look_after_settings').filter((id) => hub.has(id));
    return keepers.length
      ? keepers.includes(Number(userId))
      : this.canEdit(userId);
  }

  async assertSettings(userId: number): Promise<void> {
    if (!(await this.looksAfterSettings(userId)))
      throw new ForbiddenException(
        "You don't look after Settings. Ask someone who does to add you under People.",
      );
  }

  async assertEdit(userId: number): Promise<void> {
    if (!(await this.canEdit(userId))) {
      throw new ForbiddenException(
        "You can read the Hub's Settings but not change them. Ask the product owner to give you Settings access.",
      );
    }
  }

  /**
   * 12-25: the one list behind every Hub person picker, and the check behind every pick. The core
   * team: active accounts with the Platform Admin role that hold Roadmap Manage. The role alone
   * brings in partner organisations; the toggle alone brings in second accounts. Whether the Hub
   * is on for someone does not matter here: they can be named before it is.
   */
  async people(): Promise<{ id: number; name: string | null }[]> {
    const rows: Array<{ id: number | string; name: string | null }> =
      await this.dataSource.query(
        `SELECT u."id", u."name"
           FROM "users" u
          WHERE u."status" = $1
            AND EXISTS (SELECT 1
                  FROM "user_groups" ug
                  JOIN "groups" g ON g."id" = ug."groupId"
                 WHERE ug."userId" = u."id" AND g."name" = $2)
            AND EXISTS (SELECT 1
                  FROM "admin_feature_toggles" t
                 WHERE t."userId" = u."id" AND t."featureKey" = $3 AND t."enabled")`,
        [
          UserStatus.ACTIVE,
          UserRole.PLATFORM_ADMIN,
          FeatureToggleKey.PRODUCT_ROADMAP_MANAGE,
        ],
      );
    return rows.map((r) => ({ id: Number(r.id), name: r.name ?? null }));
  }

  /** The same people, as ids. */
  async peopleIds(): Promise<Set<number>> {
    return new Set((await this.people()).map((p) => p.id));
  }

  /** Whether the pickers offer this person. */
  async isEligiblePerson(userId: number): Promise<boolean> {
    return (await this.peopleIds()).has(userId);
  }
}
