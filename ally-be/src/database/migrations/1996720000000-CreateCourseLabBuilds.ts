import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Course Lab's Build tab: one row per build — the brief, the agent's
 * conversation, the course file it is writing, its last check report and the
 * draft it loaded. Staff-only, so no tenant column.
 */
export class CreateCourseLabBuilds1996720000000 implements MigrationInterface {
  name = 'CreateCourseLabBuilds1996720000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "course_lab_builds" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "createdBy" integer,
        "brief" text NOT NULL,
        "status" varchar(16) NOT NULL DEFAULT 'working',
        "messages" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "file" jsonb,
        "report" jsonb,
        "trackId" uuid,
        "draftFingerprint" varchar(64),
        "error" text,
        "model" varchar(80),
        "inputTokens" integer NOT NULL DEFAULT 0,
        "outputTokens" integer NOT NULL DEFAULT 0,
        "passes" integer NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_course_lab_builds" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_course_lab_builds_status"
          CHECK ("status" IN ('working', 'waiting', 'loaded', 'failed', 'stopped'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_course_lab_builds_created_at" ON "course_lab_builds" ("createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "course_lab_builds"`);
  }
}
