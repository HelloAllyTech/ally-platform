import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub, question chats (12-15, owner): a question asked on Home is a chat of its own, in
 * Recent chats, tagged Question; asking again in it carries on the same chat, and once a message
 * in it is an idea the chat becomes that idea.
 *
 *  - `product_hub_agent_runs` gains `chatId` (the chat's first run, on every later run in it; null
 *    on the first run itself) and `ideaId` (on a chat's first run: the idea the chat became).
 *
 * Additive only: two nullable columns and an index on a Hub table. Every existing run reads as
 * the first run of its own chat, so earlier questions show as chats with no backfill. No
 * `roadmap_*` table is touched. `down` drops the index and the columns.
 */
export class AddProductHubQuestionChats1995800000000 implements MigrationInterface {
  name = 'AddProductHubQuestionChats1995800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_agent_runs"
        ADD COLUMN IF NOT EXISTS "chatId" uuid NULL
          REFERENCES "product_hub_agent_runs" ("id") ON DELETE CASCADE,
        ADD COLUMN IF NOT EXISTS "ideaId" uuid NULL
          REFERENCES "product_hub_ideas" ("id") ON DELETE SET NULL`);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_product_hub_agent_runs_chat"
        ON "product_hub_agent_runs" ("chatId", "createdAt")
        WHERE "chatId" IS NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_product_hub_agent_runs_chat"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_agent_runs"
        DROP COLUMN IF EXISTS "ideaId",
        DROP COLUMN IF EXISTS "chatId"`);
  }
}
