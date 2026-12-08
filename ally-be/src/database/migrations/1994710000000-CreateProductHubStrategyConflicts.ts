import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 09: Strategy fit conflicts.
 *
 * `product_hub_strategy_conflicts`: one row per (idea piece, strategy statement) where the Strategy
 * fit interview found the idea contradicts a *decided* statement of the Strategy Agent's model.
 * The interview doesn't argue it: ally-be files a question card on the Strategy Agent owner's feed
 * (`strategyQuestionId`, through the feed's own bench) and the criterion waits. When the owner
 * answers, the answer is copied here and becomes evidence. `statement` and `sectionTitle` are the
 * statement as it read when the conflict was found (the model may change later).
 *
 * Additive only: one new Hub table. No Strategy Agent table is altered or referenced by a foreign
 * key (the element and card ids are kept as plain uuids). `down` drops the table.
 */
export class CreateProductHubStrategyConflicts1994710000000 implements MigrationInterface {
  name = 'CreateProductHubStrategyConflicts1994710000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_strategy_conflicts" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "ideaPieceId" uuid NOT NULL REFERENCES "product_hub_idea_pieces"("id") ON DELETE CASCADE,
        "runId" uuid NULL REFERENCES "product_hub_interview_runs"("id") ON DELETE SET NULL,
        "criterionKey" varchar(60) NOT NULL,
        "elementId" uuid NOT NULL,
        "sectionTitle" varchar(120) NOT NULL DEFAULT '',
        "statement" text NOT NULL,
        "reason" text NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'open',
        "strategyQuestionId" uuid NULL,
        "strategyOwnerUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "answer" text NULL,
        "answerId" uuid NULL,
        "answeredAt" timestamptz NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_product_hub_strategy_conflicts_piece_element" UNIQUE ("ideaPieceId", "elementId"),
        CONSTRAINT "CHK_product_hub_strategy_conflicts_status"
          CHECK ("status" IN ('open', 'not_filed', 'answered', 'not_sure', 'skipped', 'withdrawn'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_strategy_conflicts_idea"
         ON "product_hub_strategy_conflicts" ("ideaId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_strategy_conflicts_open"
         ON "product_hub_strategy_conflicts" ("status") WHERE "status" = 'open'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_strategy_conflicts"`,
    );
  }
}
