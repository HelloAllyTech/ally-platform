import { DataSource } from 'typeorm';
import { limitNewAdmin } from './limit-new-admin';

export interface OwnerMove {
  userId: number;
  email: string;
  tenantId: string | null;
  enabled: string[];
}

export interface OwnersToAdminsReport {
  moved: OwnerMove[];
  /** Owners with no organisation: not moved, because an admin with no allowlist reaches every organisation. */
  skipped: OwnerMove[];
}

/**
 * One admin system: move every Assistant owner (the old "custom login") onto an ordinary Ally
 * admin (PLATFORM_ADMIN) with the same feature toggles. Three things make that safe:
 *  1. an `admin_tenants` row pins them to their own organisation (an admin with none reaches all);
 *  2. every default-on toggle key they have no row for gets an explicit OFF row, so the move
 *     can't switch on features they never had;
 *  3. their ticked toggles are untouched, so what they can open stays the same.
 * An owner with no organisation is skipped and reported, never moved unrestricted.
 * Role caches expire within 30 minutes (or flush `user:*`).
 */
export async function migrateOwnersToAdmins(
  dataSource: DataSource,
  { dryRun }: { dryRun: boolean },
): Promise<OwnersToAdminsReport> {
  const rows: Array<{
    userId: number;
    email: string;
    tenantId: string | null;
    enabled: string[] | null;
  }> = await dataSource.query(
    `SELECT u.id AS "userId", u.email, u.tenant_id::text AS "tenantId",
            COALESCE((SELECT array_agg(t."featureKey" ORDER BY t."featureKey")
                        FROM admin_feature_toggles t
                       WHERE t."userId" = u.id AND t.enabled), '{}') AS enabled
       FROM users u
       JOIN user_groups ug ON ug."userId" = u.id
       JOIN groups g ON g.id = ug."groupId" AND g.name = 'ASSISTANT_OWNER'
      ORDER BY u.id`,
  );

  const report: OwnersToAdminsReport = { moved: [], skipped: [] };
  for (const row of rows) {
    const move: OwnerMove = {
      userId: Number(row.userId),
      email: row.email,
      tenantId: row.tenantId,
      enabled: row.enabled ?? [],
    };
    (move.tenantId ? report.moved : report.skipped).push(move);
  }
  if (dryRun || !report.moved.length) return report;

  await dataSource.transaction(async (manager) => {
    for (const login of report.moved) {
      await manager.query(
        `INSERT INTO user_groups ("userId", "groupId")
         SELECT $1, g.id FROM groups g WHERE g.name = 'PLATFORM_ADMIN'
            AND NOT EXISTS (SELECT 1 FROM user_groups x WHERE x."userId" = $1 AND x."groupId" = g.id)`,
        [login.userId],
      );
      await limitNewAdmin(manager, login.userId, login.tenantId as string);
      await manager.query(
        `DELETE FROM user_groups WHERE "userId" = $1
            AND "groupId" IN (SELECT id FROM groups WHERE name = 'ASSISTANT_OWNER')`,
        [login.userId],
      );
    }
  });
  return report;
}
