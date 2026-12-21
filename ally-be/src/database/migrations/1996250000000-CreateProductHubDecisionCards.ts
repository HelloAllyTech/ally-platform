import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub: Decisions as the one inbox (docs/product-hub/decisions-inbox-plan.md, slice 1).
 *
 * `product_hub_decision_cards`: one row each time an agent needs a decision from a person. The card
 * carries its recommendation, a consequence per option and a source link, so it can be decided in
 * seconds. `(source, externalRef)` is unique so an agent can post the same ask twice safely. Cards
 * never expire. `skippedAt` puts a card at the back of the queue; `history` keeps earlier answers
 * after a reopen.
 *
 * Additive only: one new Hub table. No existing table or column is altered. `down` drops it.
 */
export class CreateProductHubDecisionCards1996250000000 implements MigrationInterface {
  name = 'CreateProductHubDecisionCards1996250000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_decision_cards" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "source" varchar(40) NOT NULL,
        "externalRef" varchar(200) NOT NULL,
        "recipientUserId" int NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "title" varchar(200) NOT NULL,
        "context" text NOT NULL DEFAULT '',
        "options" jsonb NOT NULL,
        "recommendedKey" varchar(60) NOT NULL,
        "recommendedReason" varchar(300) NOT NULL,
        "sources" jsonb NOT NULL,
        "allowFreeText" boolean NOT NULL DEFAULT false,
        "priority" varchar(10) NOT NULL DEFAULT 'normal',
        "status" varchar(10) NOT NULL DEFAULT 'open',
        "answer" jsonb NULL,
        "answeredBy" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "answeredAt" timestamptz NULL,
        "skippedAt" timestamptz NULL,
        "resumedAt" timestamptz NULL,
        "resumeError" text NULL,
        "history" jsonb NOT NULL DEFAULT '[]',
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_product_hub_decision_cards_status"
          CHECK ("status" IN ('open', 'answered', 'withdrawn')),
        CONSTRAINT "CHK_product_hub_decision_cards_priority"
          CHECK ("priority" IN ('blocking', 'normal', 'low'))
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_product_hub_decision_cards_ref"
         ON "product_hub_decision_cards" ("source", "externalRef")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_decision_cards_queue"
         ON "product_hub_decision_cards" ("recipientUserId", "status", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_decision_cards"`,
    );
  }
}
