import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pieces 8-10 of the Hub agent (12-18), additive only:
 * - a generated draft can be a one-card `candidate` the product owner reacts to (👍 / 👎 with a
 *   reason / later): its card, its bucket and lane (stored for learning, never shown), the
 *   reaction, and the run that drafted it after a 👍. New states `candidate`, `declined`,
 *   `later` and `lapsed` (an unreacted candidate when the next weekly run starts);
 * - a run can be a `candidate` run: one that drafts the 👍 candidates;
 * - a draft's signal keeps who wrote it, so a 👍 candidate's draft can ask its authors;
 * - `product_hub_agent_proposals`: what the monthly learning job proposes (the evidence bar,
 *   a source's weight, moving a theme between buckets) and the "Could this be a strategy?"
 *   cards, each confirmed or dismissed by a product owner. The job never changes anything alone.
 */
export class AddProductHubCandidates1996230000000 implements MigrationInterface {
  name = 'AddProductHubCandidates1996230000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_generated_drafts"
        ADD COLUMN IF NOT EXISTS "bucket" varchar(12),
        ADD COLUMN IF NOT EXISTS "laneId" varchar(64),
        ADD COLUMN IF NOT EXISTS "card" jsonb,
        ADD COLUMN IF NOT EXISTS "reaction" varchar(8),
        ADD COLUMN IF NOT EXISTS "reactionReason" varchar(32),
        ADD COLUMN IF NOT EXISTS "reactionNote" varchar(1000),
        ADD COLUMN IF NOT EXISTS "reactedBy" integer,
        ADD COLUMN IF NOT EXISTS "reactedAt" timestamptz,
        ADD COLUMN IF NOT EXISTS "draftRunId" uuid`);
    await queryRunner.query(
      `ALTER TABLE "product_hub_generated_drafts" DROP CONSTRAINT IF EXISTS "CHK_product_hub_generated_drafts_state"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_generated_drafts" ADD CONSTRAINT "CHK_product_hub_generated_drafts_state"
        CHECK ("state" IN ('candidate', 'declined', 'later', 'lapsed', 'asking', 'with_owner',
                           'accepted', 'rejected', 'dropped'))`);
    await queryRunner.query(`
      ALTER TABLE "product_hub_generated_drafts" ADD CONSTRAINT "CHK_product_hub_generated_drafts_bucket"
        CHECK ("bucket" IS NULL OR "bucket" IN ('lane', 'emerging', 'wildcard'))`);
    await queryRunner.query(`
      ALTER TABLE "product_hub_generated_drafts" ADD CONSTRAINT "CHK_product_hub_generated_drafts_reaction"
        CHECK ("reaction" IS NULL OR "reaction" IN ('up', 'down', 'later'))`);
    await queryRunner.query(
      `ALTER TABLE "product_hub_generation_runs" DROP CONSTRAINT IF EXISTS "CHK_product_hub_generation_runs_trigger"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_generation_runs" ADD CONSTRAINT "CHK_product_hub_generation_runs_trigger"
        CHECK ("trigger" IN ('schedule', 'manual', 'candidate'))`);
    await queryRunner.query(
      `ALTER TABLE "product_hub_draft_signals" ADD COLUMN IF NOT EXISTS "authorUserId" integer`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_agent_proposals" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "kind" varchar(16) NOT NULL,
        "subject" varchar(120) NOT NULL,
        "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "status" varchar(16) NOT NULL DEFAULT 'proposed',
        "askAgainAt" timestamptz,
        "strategyCardId" varchar(64),
        "decidedBy" integer,
        "decidedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_agent_proposals" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_agent_proposals_kind"
          CHECK ("kind" IN ('bar', 'source_weight', 'theme_bucket', 'strategy')),
        CONSTRAINT "CHK_product_hub_agent_proposals_status"
          CHECK ("status" IN ('proposed', 'applied', 'dismissed', 'not_yet', 'made_bet',
                              'not_strategy'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_agent_proposals_status" ON "product_hub_agent_proposals" ("status", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_agent_proposals"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_draft_signals" DROP COLUMN IF EXISTS "authorUserId"`,
    );
    for (const c of ['bucket', 'reaction'])
      await queryRunner.query(
        `ALTER TABLE "product_hub_generated_drafts" DROP CONSTRAINT IF EXISTS "CHK_product_hub_generated_drafts_${c}"`,
      );
    await queryRunner.query(`
      ALTER TABLE "product_hub_generated_drafts"
        DROP COLUMN IF EXISTS "bucket", DROP COLUMN IF EXISTS "laneId", DROP COLUMN IF EXISTS "card",
        DROP COLUMN IF EXISTS "reaction", DROP COLUMN IF EXISTS "reactionReason",
        DROP COLUMN IF EXISTS "reactionNote", DROP COLUMN IF EXISTS "reactedBy",
        DROP COLUMN IF EXISTS "reactedAt", DROP COLUMN IF EXISTS "draftRunId"`);
    // The widened state and trigger checks stay: narrowing would fail on rows that use them.
  }
}
