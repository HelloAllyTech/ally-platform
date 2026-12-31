import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ally Storypot, stage 3: videos, their numbered versions, and suggested wording changes.
 *
 * A version row is written once and never changed: every edit, undo and roll-back adds a new
 * row, so an approved version always stays exactly as it was approved.
 */
export class CreateStorypotStage31996821000000 implements MigrationInterface {
  name = 'CreateStorypotStage31996821000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_videos" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "title" character varying(120) NOT NULL,
        "start_kind" character varying(16) NOT NULL,
        "template_id" character varying(40),
        "language" character varying(8) NOT NULL DEFAULT 'en',
        "style" character varying(16) NOT NULL DEFAULT 'paper',
        "original_script" text,
        "status" character varying(16) NOT NULL DEFAULT 'draft',
        "current_version" integer NOT NULL DEFAULT 1,
        "approved_version" integer,
        "approved_by" integer,
        "approved_at" TIMESTAMP,
        "ai_mode" character varying(8) NOT NULL DEFAULT 'sample',
        "created_by" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_videos" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_storypot_videos_start_kind"
          CHECK ("start_kind" IN ('script', 'idea', 'template')),
        CONSTRAINT "CHK_storypot_videos_status" CHECK ("status" IN ('draft', 'approved')),
        CONSTRAINT "CHK_storypot_videos_ai_mode" CHECK ("ai_mode" IN ('sample', 'live')),
        CONSTRAINT "FK_storypot_videos_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_videos_tenant_updated"
       ON "storypot_videos" ("tenant_id", "updated_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_video_versions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "video_id" uuid NOT NULL,
        "version" integer NOT NULL,
        "storyboard" jsonb NOT NULL,
        "note" character varying(300) NOT NULL DEFAULT '',
        "source" character varying(16) NOT NULL,
        "same_as_version" integer NOT NULL,
        "created_by" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_video_versions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_storypot_video_versions_video_version" UNIQUE ("video_id", "version"),
        CONSTRAINT "CHK_storypot_video_versions_source"
          CHECK ("source" IN ('start', 'form', 'suggestion', 'chat', 'undo', 'restore')),
        CONSTRAINT "FK_storypot_video_versions_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_storypot_video_versions_video" FOREIGN KEY ("video_id")
          REFERENCES "storypot_videos"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_video_versions_tenant_video"
       ON "storypot_video_versions" ("tenant_id", "video_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_suggestions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "video_id" uuid NOT NULL,
        "scene_id" character varying(40) NOT NULL,
        "before" text NOT NULL,
        "after" text NOT NULL,
        "reason" character varying(300) NOT NULL DEFAULT '',
        "status" character varying(16) NOT NULL DEFAULT 'waiting',
        "decided_by" integer,
        "decided_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_suggestions" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_storypot_suggestions_status"
          CHECK ("status" IN ('waiting', 'accepted', 'declined', 'outdated')),
        CONSTRAINT "FK_storypot_suggestions_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_storypot_suggestions_video" FOREIGN KEY ("video_id")
          REFERENCES "storypot_videos"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_suggestions_tenant_video"
       ON "storypot_suggestions" ("tenant_id", "video_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'storypot_suggestions',
      'storypot_video_versions',
      'storypot_videos',
    ]) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    }
  }
}
