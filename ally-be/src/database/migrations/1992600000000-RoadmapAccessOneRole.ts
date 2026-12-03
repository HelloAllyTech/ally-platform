import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * One Roadmap role (product decision 2026-12-02): everyone given Roadmap / Builder access has full
 * access, and access is something a person is given — the `product_roadmap` toggle is no longer
 * on by default for every admin (`defaultEnabled` removed in admin-feature-toggle.constants.ts).
 *
 * Access is the three toggles together (`product_roadmap`, `builder`, `product_roadmap_manage`),
 * which is what the admin page's one "Roadmap access" switch writes. This makes every person who
 * was deliberately given ANY of the three (an enabled row) hold all three, so today's Owners and
 * Builders keep working everywhere — including the board's routes, which check `product_roadmap`,
 * a toggle many of them only had by default. People who had only the default (no row) lose access
 * until someone switches it on for them. Org-restricted admins follow the same rule.
 *
 * Idempotent. `down` cannot tell which rows this added from ones a person set since, so it leaves
 * the rows in place (restoring `defaultEnabled` in code gives everyone default access back).
 */
export class RoadmapAccessOneRole1992600000000 implements MigrationInterface {
  name = 'RoadmapAccessOneRole1992600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `WITH holders AS (
         SELECT DISTINCT "userId" FROM "admin_feature_toggles"
          WHERE "featureKey" = ANY($1::text[]) AND "enabled" = true
       )
       INSERT INTO "admin_feature_toggles" ("userId", "featureKey", "enabled")
       SELECT holders."userId", keys.key, true
         FROM holders
         CROSS JOIN unnest($1::text[]) AS keys(key)
       ON CONFLICT ("userId", "featureKey") DO UPDATE SET "enabled" = true, "updatedAt" = now()`,
      [['product_roadmap', 'builder', 'product_roadmap_manage']],
    );
  }

  public async down(): Promise<void> {
    // Deliberately a no-op: see the class comment.
  }
}
