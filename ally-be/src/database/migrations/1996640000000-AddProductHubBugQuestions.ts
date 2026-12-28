import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * "Looks like a bug" (12-25, owner), additive only: one question per problem the Hub agent held as
 * a bug, the notes it is about, who it waits on, and what they said. A note is in one question.
 */
export class AddProductHubBugQuestions1996640000000 implements MigrationInterface {
  name = 'AddProductHubBugQuestions1996640000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_bug_questions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "title" varchar(300) NOT NULL,
        "status" varchar(12) NOT NULL DEFAULT 'open',
        "askedUserId" int REFERENCES "users" ("id") ON DELETE SET NULL,
        "askedAt" timestamptz NOT NULL DEFAULT now(),
        "answeredBy" int REFERENCES "users" ("id") ON DELETE SET NULL,
        "answeredAt" timestamptz,
        "reportId" uuid,
        "reportCode" varchar(40),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_product_hub_bug_questions_status"
          CHECK ("status" IN ('open', 'reported', 'not_bug', 'withdrawn'))
      )`);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_bug_questions_status"
        ON "product_hub_bug_questions" ("status", "createdAt")`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_bug_question_notes" (
        "noteId" uuid PRIMARY KEY REFERENCES "product_hub_notes" ("id") ON DELETE CASCADE,
        "questionId" uuid NOT NULL
          REFERENCES "product_hub_bug_questions" ("id") ON DELETE CASCADE
      )`);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_bug_question_notes_question"
        ON "product_hub_bug_question_notes" ("questionId")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "product_hub_bug_question_notes"`);
    await q.query(`DROP TABLE IF EXISTS "product_hub_bug_questions"`);
  }
}
