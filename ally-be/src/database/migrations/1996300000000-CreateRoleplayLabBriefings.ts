import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Roleplay Lab's briefing packs (ally-ai-learn/docs/roleplay-lab-wisdom.md): each time a
 * builder asks for a pack, the lessons it was given are recorded, and when the build is scored
 * its outcome is added. Lesson impact (with the lesson versus without) is computed from these
 * rows. Not multi-tenant: the Lab is staff-only. Holds ids and numbers, never lesson prose.
 */
export class CreateRoleplayLabBriefings1996300000000 implements MigrationInterface {
  name = 'CreateRoleplayLabBriefings1996300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_briefings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "number" integer GENERATED ALWAYS AS IDENTITY,
        "subject" varchar(40),
        "query" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "lesson_refs" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "key_id" varchar(64),
        "user_id" integer,
        "passed" integer,
        "total" integer,
        "outcome_note" text,
        "outcome_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_briefings" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_roleplay_lab_briefings_outcome"
          CHECK (("passed" IS NULL AND "total" IS NULL)
            OR ("passed" >= 0 AND "total" > 0 AND "passed" <= "total"))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_roleplay_lab_briefings_number" ON "roleplay_lab_briefings" ("number")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_roleplay_lab_briefings_created" ON "roleplay_lab_briefings" ("created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "roleplay_lab_briefings"`);
  }
}
