import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub: "outside the strategy bets" is decided by the product owner.
 *
 * `product_hub_bet_decisions`: one row each time a Strategy fit check that needs an answer and a
 * source (`names_bet`) has the idea owner's met answer but no source, because the owner said the
 * idea is worth doing outside the strategy bets. Code holds the check and puts a card on the Hub
 * product owner's Needs you. Accepting records a code-check source (the check is met and the piece
 * can lock through the normal lock rule); declining withdraws the owner's answer evidence
 * (`answerEvidenceIds`) and the interview asks them to name a bet. One open or accepted row per
 * (idea piece, check); a decline lets a later answer raise it again.
 *
 * Additive only: one new Hub table. No existing table or column is altered. `down` drops it.
 */
export class CreateProductHubBetDecisions1994830000000 implements MigrationInterface {
  name = 'CreateProductHubBetDecisions1994830000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_bet_decisions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "ideaPieceId" uuid NOT NULL REFERENCES "product_hub_idea_pieces"("id") ON DELETE CASCADE,
        "runId" uuid NULL REFERENCES "product_hub_interview_runs"("id") ON DELETE SET NULL,
        "criterionKey" varchar(60) NOT NULL,
        "status" varchar(12) NOT NULL DEFAULT 'open',
        "deciderUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "reason" text NOT NULL,
        "answerEvidenceIds" uuid[] NOT NULL DEFAULT '{}',
        "decidedByUserId" int NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "note" text NULL,
        "decidedAt" timestamptz NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_product_hub_bet_decisions_status"
          CHECK ("status" IN ('open', 'accepted', 'declined', 'withdrawn'))
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_product_hub_bet_decisions_live"
         ON "product_hub_bet_decisions" ("ideaPieceId", "criterionKey")
         WHERE "status" IN ('open', 'accepted')`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_bet_decisions_idea"
         ON "product_hub_bet_decisions" ("ideaId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_bet_decisions_decider_open"
         ON "product_hub_bet_decisions" ("deciderUserId") WHERE "status" = 'open'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_bet_decisions"`);
  }
}
