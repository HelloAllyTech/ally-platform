import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * RO1 H: the recipe part each model call belongs to, so cost can be split by part (MESH4's "What it
 * cost by part"). `whatsapp-agent-step` calls carry the part that led the turn; memory and
 * translation calls carry their own part; every other call (building jobs, crisis checks, ally-be's
 * own calls) stays null. Additive and nullable: no existing row or reader changes, and older rows
 * read as "not split" (MESH4 shows the grouped card for them).
 */
export class ModelCallPart1996200000000 implements MigrationInterface {
  name = 'ModelCallPart1996200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "model_calls" ADD COLUMN IF NOT EXISTS "part" character varying(90) NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_model_calls_chatbot_part_occurred" ON "model_calls" ("chatbot_id", "part", "occurred_at") WHERE "part" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_model_calls_chatbot_part_occurred"`,
    );
    await queryRunner.query(
      `ALTER TABLE "model_calls" DROP COLUMN IF EXISTS "part"`,
    );
  }
}
