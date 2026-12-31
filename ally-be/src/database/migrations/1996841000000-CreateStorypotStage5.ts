import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ally Storypot, stage 5: claims a person must confirm, the checks run on a version, and a
 * record of who approved, who asked for changes and who confirmed what.
 */
export class CreateStorypotStage51996841000000 implements MigrationInterface {
  name = 'CreateStorypotStage51996841000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_claims" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "video_id" uuid NOT NULL,
        "hash" character varying(64) NOT NULL,
        "text" character varying(700) NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'waiting',
        "ingredient_id" uuid,
        "confirmed_by" integer,
        "confirmed_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_claims" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_storypot_claims_video_hash" UNIQUE ("video_id", "hash"),
        CONSTRAINT "CHK_storypot_claims_status"
          CHECK ("status" IN ('waiting', 'supported', 'confirmed')),
        CONSTRAINT "FK_storypot_claims_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_storypot_claims_video" FOREIGN KEY ("video_id")
          REFERENCES "storypot_videos"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_claims_tenant_video" ON "storypot_claims" ("tenant_id", "video_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_check_runs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "video_id" uuid NOT NULL,
        "version" integer NOT NULL,
        "mode" character varying(8) NOT NULL,
        "result" jsonb NOT NULL,
        "created_by" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_check_runs" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_storypot_check_runs_video_version_mode" UNIQUE ("video_id", "version", "mode"),
        CONSTRAINT "CHK_storypot_check_runs_mode" CHECK ("mode" IN ('sample', 'live')),
        CONSTRAINT "FK_storypot_check_runs_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_storypot_check_runs_video" FOREIGN KEY ("video_id")
          REFERENCES "storypot_videos"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_video_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "video_id" uuid NOT NULL,
        "version" integer NOT NULL,
        "kind" character varying(24) NOT NULL,
        "note" character varying(700) NOT NULL DEFAULT '',
        "actor_user_id" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_video_events" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_storypot_video_events_kind"
          CHECK ("kind" IN ('approved', 'changes_asked', 'claim_confirmed')),
        CONSTRAINT "FK_storypot_video_events_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_storypot_video_events_video" FOREIGN KEY ("video_id")
          REFERENCES "storypot_videos"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_video_events_tenant_video" ON "storypot_video_events" ("tenant_id", "video_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "storypot_video_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "storypot_check_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "storypot_claims"`);
  }
}
