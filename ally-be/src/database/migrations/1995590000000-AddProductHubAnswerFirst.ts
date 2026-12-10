import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 10q, "answer first, ask least".
 *
 *  - `product_hub_interview_questions` gains five nullable or defaulted columns: `multi` (several
 *    options may be picked), `sources` (a confirm card's source chips), `noOptionsReason` (why a
 *    free-text card proposes nothing), and the measure: `answerVia` (option, confirm, own_words,
 *    mixed) and `answerMs` (time spent answering, client-measured).
 *  - New table `product_hub_check_reopens`: "Not quite" on a check the interview settled. The
 *    agent may not settle that check again from research alone until a newer answer exists.
 *  - Drops the partial unique index `uq_product_hub_interview_questions_one_asked` so one round can
 *    hold up to three questions plus confirms (the cap is enforced in code, `batchRefusal`).
 *    Nothing is lost: `down` recreates it after withdrawing every waiting card but the oldest.
 *
 * No existing column, constraint, grant or seed changes otherwise.
 */
export class AddProductHubAnswerFirst1995590000000 implements MigrationInterface {
  name = 'AddProductHubAnswerFirst1995590000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_interview_questions"
        ADD COLUMN IF NOT EXISTS "multi" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "sources" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS "noOptionsReason" varchar(300) NULL,
        ADD COLUMN IF NOT EXISTS "answerVia" varchar(12) NULL,
        ADD COLUMN IF NOT EXISTS "answerMs" int NULL`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_check_reopens" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "ideaPieceId" uuid NOT NULL REFERENCES "product_hub_idea_pieces"("id") ON DELETE CASCADE,
        "criterionKey" varchar(80) NOT NULL,
        "userId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_check_reopens_idea"
         ON "product_hub_check_reopens" ("ideaId", "createdAt")`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "uq_product_hub_interview_questions_one_asked"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "product_hub_interview_questions" q SET "status" = 'withdrawn'
       WHERE q."status" = 'asked'
         AND EXISTS (SELECT 1 FROM "product_hub_interview_questions" o
                      WHERE o."ideaId" = q."ideaId" AND o."status" = 'asked'
                        AND (o."createdAt", o."id") < (q."createdAt", q."id"))`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_interview_questions_one_asked"
         ON "product_hub_interview_questions" ("ideaId") WHERE "status" = 'asked'`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_check_reopens"`);
    await queryRunner.query(`
      ALTER TABLE "product_hub_interview_questions"
        DROP COLUMN IF EXISTS "answerMs",
        DROP COLUMN IF EXISTS "answerVia",
        DROP COLUMN IF EXISTS "noOptionsReason",
        DROP COLUMN IF EXISTS "sources",
        DROP COLUMN IF EXISTS "multi"`);
  }
}
