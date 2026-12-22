import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Roleplay Lab's Build tab, kept in the database:
 *
 * - `roleplay_lab_builds`: each build, the roleplay code kept for it (unique,
 *   so builds side by side never take the same one), its chat and its draft
 *   files (src/roleplay-lab/entity/roleplay-lab-build.entity.ts);
 * - `roleplay_lab_bundles`: each published version of a roleplay written there,
 *   all its files; the voice worker loads the published one, so it goes live
 *   with no pull request or release
 *   (src/roleplay-lab/entity/roleplay-lab-bundle.entity.ts).
 */
export class CreateRoleplayLabBuildsAndBundles1996100000000 implements MigrationInterface {
  name = 'CreateRoleplayLabBuildsAndBundles1996100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_lab_builds" (
        "id" character varying(16) NOT NULL,
        "title" character varying(120) NOT NULL,
        "code" character varying(16) NOT NULL,
        "model" character varying(120) NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'open',
        "created_by_user_id" integer,
        "created_by" character varying(255) NOT NULL,
        "roleplay_id" character varying(80),
        "turns" jsonb NOT NULL DEFAULT '[]',
        "cost_usd" numeric(10,4) NOT NULL DEFAULT 0,
        "draft_files" jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_builds" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_builds_user" FOREIGN KEY ("created_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_roleplay_lab_builds_code" ON "roleplay_lab_builds" ("code")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_lab_bundles" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "roleplay_id" character varying(80) NOT NULL,
        "code" character varying(16) NOT NULL,
        "package" character varying(80) NOT NULL,
        "version" integer NOT NULL,
        "status" character varying(16) NOT NULL,
        "files" jsonb NOT NULL,
        "sha256" character varying(64) NOT NULL,
        "size_bytes" integer NOT NULL,
        "check_report" text,
        "build_id" character varying(16),
        "published_by_user_id" integer,
        "published_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_bundles" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_bundles_user" FOREIGN KEY ("published_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_roleplay_lab_bundles_version" ON "roleplay_lab_bundles" ("roleplay_id", "version")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_roleplay_lab_bundles_published" ON "roleplay_lab_bundles" ("roleplay_id") WHERE "status" = 'published'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "roleplay_lab_bundles"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "roleplay_lab_builds"`);
  }
}
