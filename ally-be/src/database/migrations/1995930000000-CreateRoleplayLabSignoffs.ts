import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roleplay Lab release checks (ING-037):
 *
 * - `roleplay_lab_signoffs`: staff sign-offs on a Lab roleplay's story
 *   versions, append-only (src/roleplay-lab-release/entity/roleplay-lab-signoff.entity.ts).
 * - An index on `llm_usage."roomId"`: the release gate prices a roleplay's
 *   last 10 Lab calls from their rooms' usage rows, every minute.
 *
 * Plain CREATE INDEX, not CONCURRENTLY: TypeORM runs each migration inside a
 * transaction, and CONCURRENTLY cannot run in one.
 */
export class CreateRoleplayLabSignoffs1995930000000 implements MigrationInterface {
  name = 'CreateRoleplayLabSignoffs1995930000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_lab_signoffs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "roleplay_id" character varying(80) NOT NULL,
        "roleplay_code" character varying(16),
        "version" character varying(32) NOT NULL,
        "story_version" character varying(16) NOT NULL,
        "story_fingerprint" character varying(80) NOT NULL,
        "note" text,
        "signed_by" integer,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_signoffs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_signoffs_user" FOREIGN KEY ("signed_by")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roleplay_lab_signoffs_roleplay" ON "roleplay_lab_signoffs" ("roleplay_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "llm_usage_room_id_idx" ON "llm_usage" ("roomId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."llm_usage_room_id_idx"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "roleplay_lab_signoffs"`);
  }
}
