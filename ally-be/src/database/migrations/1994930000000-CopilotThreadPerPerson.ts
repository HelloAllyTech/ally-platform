import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OX1 D7: a copilot thread per person. The session row stays one per good bot (it holds the cost
 * lock, the first-time interview and "Catch me up"); each message gains the person whose thread it
 * is (`threadUserId`), so a thread is "this person's messages, with the good bot as context" (the
 * shape MG1 extends across good bots).
 *
 * Existing rows join their writer's thread (`createdBy`, which an assistant row carries as the
 * person whose message started it). Rows without a writer stay NULL and are shown in every thread.
 *
 * Additive: one nullable column and one index. `down` drops both.
 */
export class CopilotThreadPerPerson1994930000000 implements MigrationInterface {
  name = 'CopilotThreadPerPerson1994930000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "assistant_copilot_messages" ADD COLUMN IF NOT EXISTS "threadUserId" int NULL`,
    );
    await queryRunner.query(
      `UPDATE "assistant_copilot_messages" SET "threadUserId" = "createdBy"
        WHERE "threadUserId" IS NULL AND "createdBy" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_assistant_copilot_messages_thread"
         ON "assistant_copilot_messages" ("sessionId", "threadUserId", "seq")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_assistant_copilot_messages_thread"`,
    );
    await queryRunner.query(
      `ALTER TABLE "assistant_copilot_messages" DROP COLUMN IF EXISTS "threadUserId"`,
    );
  }
}
