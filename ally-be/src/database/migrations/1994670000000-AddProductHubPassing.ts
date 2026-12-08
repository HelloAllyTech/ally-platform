import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 07: passing questions and Needs you.
 *
 *  - `product_hub_interview_questions` gains who holds a passed card (`holderUserId`, `heldSince`)
 *    and when its one reminder went (`remindedAt`), all nullable; the status CHECK gains `passed`
 *    (a card out with someone, so the owner's interview carries on with its next card).
 *  - `product_hub_interview_runs`' trigger CHECK gains `pass` (the quick pass after a card leaves).
 *  - `product_hub_question_moves`: every pass, pass-on, send-back and settle of a card.
 *  - `product_hub_notifications`: the Hub's own updates (passed to you, sent back, answered).
 *  - `product_hub_daily_emails`: one row per person per IST day the Needs you email went out.
 *
 * Additive only: the two CHECKs are widened on Hub-owned tables (every existing value stays
 * valid), the new columns are nullable, and no existing table outside the Hub is touched. `down`
 * narrows the CHECKs back after putting `passed` cards back to `asked` or `withdrawn`.
 */
export class AddProductHubPassing1994670000000 implements MigrationInterface {
  name = 'AddProductHubPassing1994670000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_interview_questions"
        ADD COLUMN IF NOT EXISTS "holderUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "heldSince" timestamptz NULL,
        ADD COLUMN IF NOT EXISTS "remindedAt" timestamptz NULL`);
    await queryRunner.query(
      `ALTER TABLE "product_hub_interview_questions" DROP CONSTRAINT IF EXISTS "CHK_product_hub_interview_questions_status"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_interview_questions" ADD CONSTRAINT "CHK_product_hub_interview_questions_status"
        CHECK ("status" IN ('asked', 'passed', 'answered', 'not_sure', 'skipped', 'withdrawn'))`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_interview_questions_holder"
         ON "product_hub_interview_questions" ("holderUserId", "heldSince") WHERE "status" = 'passed'`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_interview_runs" DROP CONSTRAINT IF EXISTS "CHK_product_hub_interview_runs_trigger"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_interview_runs" ADD CONSTRAINT "CHK_product_hub_interview_runs_trigger"
        CHECK ("trigger" IN ('start', 'answer', 'not_sure', 'skip', 'retry', 'pass'))`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_question_moves" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "questionId" uuid NOT NULL REFERENCES "product_hub_interview_questions"("id") ON DELETE CASCADE,
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "kind" varchar(12) NOT NULL,
        "fromUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "toUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "note" varchar(1000) NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_product_hub_question_moves_kind"
          CHECK ("kind" IN ('pass', 'pass_on', 'send_back', 'answered', 'not_sure', 'skipped', 'withdrawn'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_question_moves_question"
         ON "product_hub_question_moves" ("questionId", "createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_notifications" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" int NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "kind" varchar(20) NOT NULL,
        "ideaId" uuid NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "questionId" uuid NULL REFERENCES "product_hub_interview_questions"("id") ON DELETE CASCADE,
        "actorUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "text" varchar(300) NOT NULL,
        "readAt" timestamptz NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_product_hub_notifications_kind"
          CHECK ("kind" IN ('passed_to_you', 'sent_back', 'answered', 'reminder', 'withdrawn'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_notifications_user"
         ON "product_hub_notifications" ("userId", "createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_daily_emails" (
        "userId" int NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "day" date NOT NULL,
        "items" int NOT NULL DEFAULT 0,
        "sentAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_daily_emails" PRIMARY KEY ("userId", "day")
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_daily_emails"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_notifications"`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_question_moves"`,
    );
    await queryRunner.query(
      `UPDATE "product_hub_interview_runs" SET "trigger" = 'answer' WHERE "trigger" = 'pass'`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_interview_runs" DROP CONSTRAINT IF EXISTS "CHK_product_hub_interview_runs_trigger"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_interview_runs" ADD CONSTRAINT "CHK_product_hub_interview_runs_trigger"
        CHECK ("trigger" IN ('start', 'answer', 'not_sure', 'skip', 'retry'))`);
    // A passed card goes back to the owner when no other card waits on the idea; else it is put away.
    await queryRunner.query(`
      UPDATE "product_hub_interview_questions" q SET "status" = 'asked'
       WHERE q."status" = 'passed'
         AND q."id" = (SELECT p."id" FROM "product_hub_interview_questions" p
                        WHERE p."ideaId" = q."ideaId" AND p."status" = 'passed'
                        ORDER BY p."createdAt" LIMIT 1)
         AND NOT EXISTS (SELECT 1 FROM "product_hub_interview_questions" a
                          WHERE a."ideaId" = q."ideaId" AND a."status" = 'asked')`);
    await queryRunner.query(
      `UPDATE "product_hub_interview_questions" SET "status" = 'withdrawn' WHERE "status" = 'passed'`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_product_hub_interview_questions_holder"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_interview_questions" DROP CONSTRAINT IF EXISTS "CHK_product_hub_interview_questions_status"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_interview_questions" ADD CONSTRAINT "CHK_product_hub_interview_questions_status"
        CHECK ("status" IN ('asked', 'answered', 'not_sure', 'skipped', 'withdrawn'))`);
    await queryRunner.query(`
      ALTER TABLE "product_hub_interview_questions"
        DROP COLUMN IF EXISTS "remindedAt",
        DROP COLUMN IF EXISTS "heldSince",
        DROP COLUMN IF EXISTS "holderUserId"`);
  }
}
