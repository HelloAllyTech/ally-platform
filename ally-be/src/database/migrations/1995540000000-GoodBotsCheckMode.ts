import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Good Bots phase 3, Check mode: what the copilot may read of a live bot's conversations.
 *
 * ## chatbots.copilot_reads_chats
 *
 * Whether the copilot may read the bot's conversations, with personal details removed. On by
 * default for every bot; the owner can switch it off, and the copilot then reads only counts and
 * unanswered questions.
 *
 * ## chatbots.review_notice_at
 *
 * When the start notice began telling people their conversations may be reviewed, with personal
 * details removed, to improve the bot. The copilot reads only conversations that began after it.
 * Existing bots stay NULL (their people were never told), so reading starts once the owner adds
 * the line; new bots get it from the column default.
 *
 * ## copilot_quotes
 *
 * The quotes the copilot showed a builder from a conversation, after personal details were
 * removed. The copilot thread is shared by the team and kept far longer than a bot keeps its
 * chats, so a quote lives here, not in the thread, and goes when its chat does: the FK removes it
 * with the message, and retention deletes it once the message's text is erased. The thread keeps
 * only the quote's id.
 */
export class GoodBotsCheckMode1995540000000 implements MigrationInterface {
  name = 'GoodBotsCheckMode1995540000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbots" ADD COLUMN IF NOT EXISTS "copilot_reads_chats" boolean NOT NULL DEFAULT true`,
    );
    // Added without a default so existing bots stay NULL, then defaulted for new bots only.
    await queryRunner.query(
      `ALTER TABLE "chatbots" ADD COLUMN IF NOT EXISTS "review_notice_at" TIMESTAMP NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" ALTER COLUMN "review_notice_at" SET DEFAULT now()`,
    );
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "copilot_quotes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "chatbot_id" uuid NOT NULL,
        "message_id" uuid NOT NULL,
        "conversation_id" uuid NOT NULL,
        "text" text NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_copilot_quotes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_copilot_quotes_chatbot" FOREIGN KEY ("chatbot_id")
          REFERENCES "chatbots"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_copilot_quotes_message" FOREIGN KEY ("message_id")
          REFERENCES "chatbot_messages"("id") ON DELETE CASCADE
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_copilot_quotes_chatbot" ON "copilot_quotes" ("chatbot_id", "createdAt" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_copilot_quotes_message" ON "copilot_quotes" ("message_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "copilot_quotes"`);
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP COLUMN IF EXISTS "review_notice_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP COLUMN IF EXISTS "copilot_reads_chats"`,
    );
  }
}
