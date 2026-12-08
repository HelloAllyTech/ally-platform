import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OX1 §3: a good bot's live exact answers, one row per good bot (the list, as jsonb). The
 * unpublished list lives in the working copy (`bot_drafts.draftConfig.exactAnswers`) and reaches
 * this table only through Publish changes (or at once before go-live).
 *
 * Additive: one new table, cascading with its chatbot. Moving existing owner answers in is a
 * separate data migration (`1994680000000-MoveOwnerAnswersToExactAnswers`). `down` drops it.
 */
export class CreateChatbotExactAnswers1994670000000 implements MigrationInterface {
  name = 'CreateChatbotExactAnswers1994670000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chatbot_exact_answers" (
        "chatbot_id" uuid PRIMARY KEY REFERENCES "chatbots"("id") ON DELETE CASCADE,
        "items" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "updated_by" int NULL,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "chk_chatbot_exact_answers_items" CHECK (jsonb_typeof("items") = 'array')
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "chatbot_exact_answers"`);
  }
}
