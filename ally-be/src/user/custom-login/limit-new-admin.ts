import { EntityManager } from 'typeorm';
import { DEFAULT_ENABLED_FEATURE_TOGGLE_KEYS } from '../../authorization/constants/admin-feature-toggle.constants';

/**
 * What makes a new, limited Ally admin safe from the moment the role exists. Run in the same
 * transaction that grants PLATFORM_ADMIN, so there is no window where the account is an admin
 * who reaches every organisation or holds a default-on feature nobody chose:
 *  1. an `admin_tenants` row pins them to their own organisation (an admin with none reaches all);
 *  2. every default-on toggle key without a row gets an explicit OFF row (a missing row means ON
 *     for those keys), so only what Ally ticks afterwards is on.
 * Idempotent.
 */
export async function limitNewAdmin(
  manager: EntityManager,
  userId: number,
  tenantId: string,
): Promise<void> {
  await manager.query(
    `INSERT INTO admin_tenants ("userId", "tenantId")
     SELECT $1, $2::uuid
      WHERE NOT EXISTS (SELECT 1 FROM admin_tenants a
                         WHERE a."userId" = $1 AND a."tenantId" = $2::uuid AND a."deletedAt" IS NULL)`,
    [userId, tenantId],
  );
  for (const key of DEFAULT_ENABLED_FEATURE_TOGGLE_KEYS) {
    await manager.query(
      `INSERT INTO admin_feature_toggles ("userId", "featureKey", enabled)
       SELECT $1, $2::varchar, false
        WHERE NOT EXISTS (SELECT 1 FROM admin_feature_toggles t
                           WHERE t."userId" = $1 AND t."featureKey" = $2::varchar)`,
      [userId, key],
    );
  }
}
