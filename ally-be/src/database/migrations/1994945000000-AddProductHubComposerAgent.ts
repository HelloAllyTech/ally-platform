import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 10f, the composer agent:
 *
 *  - `product_hub_settings.composerAgent`: the Hub setting that sends every composer message
 *    through the agent. Off by default; while off the composer keeps the simple rule.
 *  - `product_hub_composer_turns`: one row per composer message the agent read: the words, what
 *    it decided (a list of actions, each with what it changed and whether it was undone), its
 *    reply and the model. It backs Undo and the agent's evals.
 *
 * Additive only: one column with a default on a Hub table and one new table whose FKs point at
 * `users` and Hub tables. No existing row changes. `down` drops both.
 */
export class AddProductHubComposerAgent1994945000000 implements MigrationInterface {
  name = 'AddProductHubComposerAgent1994945000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_settings" ADD COLUMN IF NOT EXISTS "composerAgent" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_composer_turns" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "askerUserId" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "ideaId" uuid REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "questionId" uuid REFERENCES "product_hub_interview_questions"("id") ON DELETE SET NULL,
        "words" text NOT NULL,
        "source" varchar(10) NOT NULL DEFAULT 'typed',
        "mode" varchar(10) NOT NULL,
        "actions" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "reply" text,
        "model" varchar(80),
        "error" varchar(500),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_composer_turns" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_composer_turns_mode" CHECK ("mode" IN ('agent', 'rule'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_product_hub_composer_turns_idea" ON "product_hub_composer_turns" ("ideaId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_product_hub_composer_turns_asker" ON "product_hub_composer_turns" ("askerUserId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_composer_turns"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_settings" DROP COLUMN IF EXISTS "composerAgent"`,
    );
  }
}
