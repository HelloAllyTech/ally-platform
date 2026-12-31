import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ally Storypot, stage 4: the spoken voice for each scene, and the queue of final videos.
 *
 * A render job is claimed by the Storypot worker with FOR UPDATE SKIP LOCKED, keeps a
 * heartbeat while it works and gets two attempts. ally-be never draws a video itself.
 */
export class CreateStorypotStage41996780000000 implements MigrationInterface {
  name = 'CreateStorypotStage41996780000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_voice_clips" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "hash" character varying(64) NOT NULL,
        "language" character varying(8) NOT NULL,
        "voice" character varying(60) NOT NULL,
        "mode" character varying(8) NOT NULL,
        "provider" character varying(40) NOT NULL,
        "model" character varying(80) NOT NULL,
        "characters" integer NOT NULL,
        "duration_ms" integer NOT NULL,
        "storage_key" character varying(300) NOT NULL,
        "created_by" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_voice_clips" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_storypot_voice_clips_tenant_hash" UNIQUE ("tenant_id", "hash"),
        CONSTRAINT "CHK_storypot_voice_clips_mode" CHECK ("mode" IN ('sample', 'live')),
        CONSTRAINT "FK_storypot_voice_clips_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_render_jobs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "video_id" uuid NOT NULL,
        "version" integer NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'waiting',
        "attempts" integer NOT NULL DEFAULT 0,
        "worker_id" character varying(80),
        "claimed_at" TIMESTAMP,
        "heartbeat_at" TIMESTAMP,
        "progress" integer NOT NULL DEFAULT 0,
        "error" text,
        "payload" jsonb NOT NULL,
        "output_key" character varying(300),
        "output_bytes" integer,
        "duration_ms" integer,
        "credits_held" integer NOT NULL DEFAULT 0,
        "sample_voice" boolean NOT NULL DEFAULT false,
        "requested_by" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "finished_at" TIMESTAMP,
        CONSTRAINT "PK_storypot_render_jobs" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_storypot_render_jobs_status"
          CHECK ("status" IN ('waiting', 'working', 'done', 'failed')),
        CONSTRAINT "FK_storypot_render_jobs_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_storypot_render_jobs_video" FOREIGN KEY ("video_id")
          REFERENCES "storypot_videos"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_render_jobs_tenant_video" ON "storypot_render_jobs" ("tenant_id", "video_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_render_jobs_queue" ON "storypot_render_jobs" ("status", "created_at")`,
    );
    // One video is never being made twice at once, so its credits are never held twice.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_storypot_render_jobs_one_active" ON "storypot_render_jobs" ("video_id") WHERE "status" IN ('waiting', 'working')`,
    );

    // A version made because the scene lengths now follow the voice.
    await queryRunner.query(
      `ALTER TABLE "storypot_video_versions" DROP CONSTRAINT IF EXISTS "CHK_storypot_video_versions_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "storypot_video_versions" ADD CONSTRAINT "CHK_storypot_video_versions_source" CHECK ("source" IN ('start', 'form', 'suggestion', 'chat', 'undo', 'restore', 'voice'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "storypot_video_versions" WHERE "source" = 'voice'`,
    );
    await queryRunner.query(
      `ALTER TABLE "storypot_video_versions" DROP CONSTRAINT IF EXISTS "CHK_storypot_video_versions_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "storypot_video_versions" ADD CONSTRAINT "CHK_storypot_video_versions_source" CHECK ("source" IN ('start', 'form', 'suggestion', 'chat', 'undo', 'restore'))`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "storypot_render_jobs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "storypot_voice_clips"`);
  }
}
