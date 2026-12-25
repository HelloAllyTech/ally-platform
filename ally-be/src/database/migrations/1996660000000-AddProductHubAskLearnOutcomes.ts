import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 12-25 (owner), additive only. An idea can wait for a person's answer before it is written up or
 * dropped (`waiting`) and carries the doubts it reached the product owner with; what the Hub agent
 * learned about writing (`product_hub_agent_lessons`); and what became of accepted proposals: why
 * work stopped, the figure before it, and the question after release.
 */
const STATES = [
  'candidate',
  'declined',
  'later',
  'lapsed',
  'asking',
  'with_owner',
  'accepted',
  'rejected',
  'dropped',
];

const list = (xs: string[]) => xs.map((x) => `'${x}'`).join(', ');
const stateCheck = (states: string[]) => `
  ALTER TABLE "product_hub_generated_drafts"
    DROP CONSTRAINT IF EXISTS "CHK_product_hub_generated_drafts_state",
    ADD CONSTRAINT "CHK_product_hub_generated_drafts_state"
      CHECK ("state" IN (${list(states)}))`;

export class AddProductHubAskLearnOutcomes1996660000000 implements MigrationInterface {
  name = 'AddProductHubAskLearnOutcomes1996660000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(stateCheck([...STATES, 'waiting']));
    await q.query(`
      ALTER TABLE "product_hub_generated_drafts"
        ADD COLUMN IF NOT EXISTS "waiting" jsonb NULL,
        ADD COLUMN IF NOT EXISTS "doubts" jsonb NOT NULL DEFAULT '[]'::jsonb`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_agent_lessons" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "text" varchar(240) NOT NULL,
        "source" varchar(12) NOT NULL,
        "draftId" uuid REFERENCES "product_hub_generated_drafts" ("id") ON DELETE SET NULL,
        "status" varchar(12) NOT NULL DEFAULT 'active',
        "removedBy" int REFERENCES "users" ("id") ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_product_hub_agent_lessons_source"
          CHECK ("source" IN ('rejected', 'declined', 'edited', 'answered', 'check')),
        CONSTRAINT "CHK_product_hub_agent_lessons_status"
          CHECK ("status" IN ('active', 'replaced', 'removed'))
      )`);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_agent_lessons_status"
        ON "product_hub_agent_lessons" ("status", "updatedAt")`);
    // Only proposals accepted from now on are followed.
    await q.query(`
      ALTER TABLE "product_hub_settings"
        ADD COLUMN IF NOT EXISTS "outcomesSince" timestamptz NOT NULL DEFAULT now()`);
    await q.query(`
      ALTER TABLE "product_hub_opportunities"
        ADD COLUMN IF NOT EXISTS "stopReason" varchar(20) NULL,
        ADD COLUMN IF NOT EXISTS "stopNote" varchar(1000) NULL,
        ADD COLUMN IF NOT EXISTS "figureBefore" jsonb NULL`);
    await q.query(`
      ALTER TABLE "product_hub_opportunities"
        DROP CONSTRAINT IF EXISTS "CHK_product_hub_opportunities_stop_reason",
        ADD CONSTRAINT "CHK_product_hub_opportunities_stop_reason"
          CHECK ("stopReason" IN ('no_time', 'priorities_changed', 'solved_another_way', 'not_right_idea'))`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_outcome_checks" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "opportunityId" uuid NOT NULL
          REFERENCES "product_hub_opportunities" ("id") ON DELETE CASCADE,
        "round" int NOT NULL DEFAULT 1,
        "status" varchar(12) NOT NULL DEFAULT 'open',
        "askedUserIds" int[] NOT NULL DEFAULT '{}',
        "movedAt" timestamptz NOT NULL DEFAULT now(),
        "figureAfter" jsonb,
        "answer" varchar(12),
        "note" varchar(1000),
        "answeredBy" int REFERENCES "users" ("id") ON DELETE SET NULL,
        "answeredAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_product_hub_outcome_checks_round" UNIQUE ("opportunityId", "round"),
        CONSTRAINT "CHK_product_hub_outcome_checks_status"
          CHECK ("status" IN ('open', 'answered', 'closed')),
        CONSTRAINT "CHK_product_hub_outcome_checks_answer"
          CHECK ("answer" IN ('yes', 'partly', 'no', 'too_early'))
      )`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "product_hub_outcome_checks"`);
    await q.query(`
      ALTER TABLE "product_hub_opportunities"
        DROP CONSTRAINT IF EXISTS "CHK_product_hub_opportunities_stop_reason",
        DROP COLUMN IF EXISTS "figureBefore",
        DROP COLUMN IF EXISTS "stopNote",
        DROP COLUMN IF EXISTS "stopReason"`);
    await q.query(
      `ALTER TABLE "product_hub_settings" DROP COLUMN IF EXISTS "outcomesSince"`,
    );
    await q.query(`DROP TABLE IF EXISTS "product_hub_agent_lessons"`);
    // An idea still waiting has no older state to go back to.
    await q.query(
      `UPDATE "product_hub_generated_drafts"
          SET "state" = 'lapsed' WHERE "state" = 'waiting'`,
    );
    await q.query(`
      ALTER TABLE "product_hub_generated_drafts"
        DROP COLUMN IF EXISTS "doubts", DROP COLUMN IF EXISTS "waiting"`);
    await q.query(stateCheck(STATES));
  }
}
