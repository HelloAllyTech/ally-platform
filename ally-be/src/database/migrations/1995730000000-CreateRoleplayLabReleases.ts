import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Releasing Roleplay Lab roleplays to organizations and counselors
 * (src/roleplay-lab-release/, docs: ally-ai-learn/docs/roleplay-lab.md → Released to counselors).
 *
 *  - `roleplay_lab_releases`           one row per Lab roleplay Ally staff have released: the
 *                                      `scenarios` shell (engine ROLEPLAY_LAB) it shows as in the
 *                                      Simulations list, whether it goes to every organization
 *                                      (including ones created later) and whether it is withdrawn.
 *  - `roleplay_lab_release_audiences`  per organization, "everyone in it may see it". A Lab
 *                                      roleplay offered to an organization (a `scenario_tenants`
 *                                      row) is seen by nobody until staff pick groups
 *                                      (`scenario_cohort_restrictions` rows) or set this row:
 *                                      the opposite of the usual "no restriction = whole tenant".
 *  - `roleplay_lab_release_events`     the history of every release, withdrawal and change of
 *                                      organizations or groups: who, when, what. Append-only.
 *  - `roleplay_lab_runs`               gains the organization, the counselor's scenario session
 *                                      and who played it (`staff` from the Lab tab, `counselor`
 *                                      from Learn → Simulations). Existing runs are staff runs.
 */
export class CreateRoleplayLabReleases1995730000000 implements MigrationInterface {
  name = 'CreateRoleplayLabReleases1995730000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_lab_releases" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "scenario_id" integer NOT NULL,
        "roleplay_id" varchar(80) NOT NULL,
        "roleplay_code" varchar(16),
        "all_tenants" boolean NOT NULL DEFAULT false,
        "status" varchar(16) NOT NULL DEFAULT 'released',
        "released_by" integer,
        "released_at" timestamptz NOT NULL DEFAULT now(),
        "withdrawn_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_releases" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_roleplay_lab_releases_scenario" UNIQUE ("scenario_id"),
        CONSTRAINT "UQ_roleplay_lab_releases_roleplay" UNIQUE ("roleplay_id"),
        CONSTRAINT "FK_roleplay_lab_releases_scenario" FOREIGN KEY ("scenario_id")
          REFERENCES "scenarios" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_roleplay_lab_releases_user" FOREIGN KEY ("released_by")
          REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_roleplay_lab_releases_status"
          CHECK ("status" IN ('released', 'withdrawn'))
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_lab_release_audiences" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "scenario_id" integer NOT NULL,
        "tenant_id" uuid NOT NULL,
        "audience" varchar(16) NOT NULL DEFAULT 'everyone',
        "set_by" integer,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_release_audiences" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_roleplay_lab_release_audiences" UNIQUE ("scenario_id", "tenant_id"),
        CONSTRAINT "FK_roleplay_lab_release_audiences_scenario" FOREIGN KEY ("scenario_id")
          REFERENCES "scenarios" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_roleplay_lab_release_audiences_user" FOREIGN KEY ("set_by")
          REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_roleplay_lab_release_audiences_audience"
          CHECK ("audience" IN ('everyone'))
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_lab_release_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "scenario_id" integer NOT NULL,
        "roleplay_id" varchar(80) NOT NULL,
        "action" varchar(32) NOT NULL,
        "tenant_id" uuid,
        "detail" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "actor_id" integer,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_release_events" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_release_events_user" FOREIGN KEY ("actor_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roleplay_lab_release_events_scenario" ON "roleplay_lab_release_events" ("scenario_id", "created_at")`,
    );

    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" ADD COLUMN IF NOT EXISTS "audience" varchar(16) NOT NULL DEFAULT 'staff'`,
    );
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" ADD COLUMN IF NOT EXISTS "tenant_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" ADD COLUMN IF NOT EXISTS "scenario_session_id" uuid`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roleplay_lab_runs_audience" ON "roleplay_lab_runs" ("audience", "run_number")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roleplay_lab_runs_tenant" ON "roleplay_lab_runs" ("tenant_id", "run_number")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_roleplay_lab_runs_scenario_session" ON "roleplay_lab_runs" ("scenario_session_id") WHERE "scenario_session_id" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "uq_roleplay_lab_runs_scenario_session"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_roleplay_lab_runs_tenant"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_roleplay_lab_runs_audience"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" DROP COLUMN IF EXISTS "scenario_session_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" DROP COLUMN IF EXISTS "tenant_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" DROP COLUMN IF EXISTS "audience"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "roleplay_lab_release_events"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "roleplay_lab_release_audiences"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "roleplay_lab_releases"`);
  }
}
