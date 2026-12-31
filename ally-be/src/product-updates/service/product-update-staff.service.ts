import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { UserStatus } from 'src/user/constants/user-status.constants';

/** Someone on staff who gets the product-updates email. */
export interface DigestStaffMember {
  userId: number;
  email: string;
  name: string;
}

/** The staff half of who gets the product-updates email. */
@Injectable()
export class ProductUpdateStaffService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Active staff with an email who hold the roadmap vote permission AND Roadmap access. Access is
   * the `product_roadmap` toggle, given per person (no default, no org exception), so it is an
   * enabled row.
   */
  async eligibleStaff(): Promise<DigestStaffMember[]> {
    const rows = await this.dataSource.query<
      { userId: number; email: string | null; name: string | null }[]
    >(
      `SELECT DISTINCT u.id AS "userId", u.email, u.name
         FROM user_groups ug
         JOIN group_permissions gp ON gp."groupId" = ug."groupId"
         JOIN permissions p ON p.id = gp."permissionId"
         JOIN users u ON u.id = ug."userId"
        WHERE p.name = $1
          AND u.status = $2
          AND EXISTS (
                SELECT 1 FROM admin_feature_toggles t
                 WHERE t."userId" = u.id AND t."featureKey" = $3 AND t.enabled = true
              )
        ORDER BY u.id`,
      [
        PERMISSIONS.VOTE_PRODUCT_ROADMAP,
        UserStatus.ACTIVE,
        FeatureToggleKey.PRODUCT_ROADMAP,
      ],
    );
    return rows
      .filter((row) => !!row.email)
      .map((row) => ({
        userId: Number(row.userId),
        email: String(row.email).trim().toLowerCase(),
        name: (row.name ?? '').trim(),
      }));
  }
}
