import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roleplay Lab voices (ally-ai-learn/docs/roleplay-lab.md).
 *
 *  - `roleplay_lab_voice_settings`  the voice staff chose for a roleplay instead of its code
 *                                   default: one row per roleplay id, pointing at a
 *                                   `scenario_voices` row. No row = the code default.
 *  - `roleplay_lab_voice_changes`   every change (who, when, old voice, new voice; a null voice is
 *                                   the code default). Append-only. The voice ids carry no foreign
 *                                   key, so a change still reads after its voice row is gone.
 *  - `roleplay_lab_runs.voice`      the voice a run's character spoke with (`{source, id?, name,
 *                                   provider}`), recorded at session start. Null for older runs.
 *
 * Not multi-tenant: the Lab is staff-only and platform-wide.
 */
export class AddRoleplayLabVoices1995714000000 implements MigrationInterface {
  name = 'AddRoleplayLabVoices1995714000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_lab_voice_settings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "roleplay_id" varchar(80) NOT NULL,
        "scenario_voice_id" uuid NOT NULL,
        "updated_by_user_id" integer,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_voice_settings" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_voice_settings_voice" FOREIGN KEY ("scenario_voice_id")
          REFERENCES "scenario_voices" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_roleplay_lab_voice_settings_user" FOREIGN KEY ("updated_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_roleplay_lab_voice_settings_roleplay" ON "roleplay_lab_voice_settings" ("roleplay_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_lab_voice_changes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "roleplay_id" varchar(80) NOT NULL,
        "old_voice_id" uuid,
        "new_voice_id" uuid,
        "changed_by_user_id" integer,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_voice_changes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_voice_changes_user" FOREIGN KEY ("changed_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roleplay_lab_voice_changes_roleplay" ON "roleplay_lab_voice_changes" ("roleplay_id", "created_at")`,
    );

    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" ADD COLUMN IF NOT EXISTS "voice" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_runs" DROP COLUMN IF EXISTS "voice"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "roleplay_lab_voice_changes"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "roleplay_lab_voice_settings"`,
    );
  }
}
