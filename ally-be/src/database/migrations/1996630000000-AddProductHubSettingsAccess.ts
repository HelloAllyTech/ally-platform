import { MigrationInterface, QueryRunner } from 'typeorm';

const JOB = 'look_after_settings';

/**
 * Who looks after Settings (12-25, owner), additive only.
 *
 * Seeing and changing Settings' tabs is a job like any other: the "Product owner" role, plus anyone who can
 * edit Settings today and isn't in it, so nobody who can edit loses it. The PRODUCT_HUB_SETTINGS
 * toggle rows stay as they are.
 *
 * A check may name who answers it: a role or a person, for that check only.
 */
export class AddProductHubSettingsAccess1996630000000 implements MigrationInterface {
  name = 'AddProductHubSettingsAccess1996630000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "product_hub_criteria"
        ADD COLUMN IF NOT EXISTS "askRoleId" uuid
          REFERENCES "product_hub_roles" ("id") ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "askUserId" int
          REFERENCES "users" ("id") ON DELETE SET NULL`);

    // The role(s) that accept opportunities, then today's editors who aren't in one of them.
    const owners: { roleId: string | null; userId: number | null }[] =
      await q.query(
        `SELECT "roleId", "userId" FROM "product_hub_job_holders"
          WHERE "job" = 'decide_opportunity' AND "auto" IS NULL ORDER BY "position"`,
      );
    const editors: { userId: number }[] = await q.query(
      `SELECT DISTINCT s."userId" FROM "admin_feature_toggles" s
         JOIN "admin_feature_toggles" h ON h."userId" = s."userId"
          AND h."featureKey" = 'product_hub' AND h."enabled"
         JOIN "users" u ON u."id" = s."userId"
        WHERE s."featureKey" = 'product_hub_settings' AND s."enabled"
          AND s."userId" NOT IN (
            SELECT p."userId" FROM "product_hub_role_people" p
              JOIN "product_hub_job_holders" j ON j."roleId" = p."roleId"
             WHERE j."job" = 'decide_opportunity'
            UNION
            SELECT j."userId" FROM "product_hub_job_holders" j
             WHERE j."job" = 'decide_opportunity' AND j."userId" IS NOT NULL)
        ORDER BY s."userId"`,
    );
    const holders = [
      ...owners,
      ...editors.map((e) => ({ roleId: null, userId: e.userId })),
    ];
    const [{ n }] = await q.query(
      `SELECT COUNT(*)::int AS "n" FROM "product_hub_job_holders" WHERE "job" = $1`,
      [JOB],
    );
    if (n) return;
    for (const [position, h] of holders.entries())
      await q.query(
        `INSERT INTO "product_hub_job_holders" ("job", "position", "roleId", "userId")
         VALUES ($1, $2, $3, $4)`,
        [JOB, position, h.roleId, h.userId],
      );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DELETE FROM "product_hub_job_holders" WHERE "job" = $1`, [
      JOB,
    ]);
    await q.query(
      `ALTER TABLE "product_hub_criteria" DROP COLUMN IF EXISTS "askRoleId", DROP COLUMN IF EXISTS "askUserId"`,
    );
  }
}
