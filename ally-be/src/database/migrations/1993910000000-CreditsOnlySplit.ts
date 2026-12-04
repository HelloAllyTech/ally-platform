import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * CR4: credits are the only limit. An assistant's budget is split equally among its invited
 * people; everyone else (public page visitors, WhatsApp numbers not on the list, organisation
 * entries, recognised workers) draws from the pool, with an optional per-visitor cap.
 *
 * Additive only. Nothing is dropped: plans, seat types, subscriptions, seats, usage counters,
 * customer activity, spend periods and the token tables stay, unread (`DATA_SCHEMA.md`).
 *
 * - `budget_split_spend`: what each invited person, and the pool, spent and holds from one budget
 *   row (a budget's life: a transfer opens a new row and the split starts again). `bucket` is the
 *   end person's id, or `pool`.
 * - `end_person_identities.kind` gains `visitor`: an anonymous chat-page visitor (the browser's
 *   visitor id), so the per-visitor cap has someone to count against.
 * - `usage_events.splitBucket`: which bucket a budget-funded event was charged to, so the nightly
 *   rebuild (and FX2's drift check) can set `budget_split_spend` from rows like every other counter.
 * - `credit_warnings.subject_type` gains `share`: the creator's one-line note when an invited
 *   person reaches their share, once per person per budget epoch.
 */
export class CreditsOnlySplit1993910000000 implements MigrationInterface {
  name = 'CreditsOnlySplit1993910000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "budget_split_spend" (
        "budget_id" uuid NOT NULL,
        "bucket" character varying(40) NOT NULL,
        "chatbot_id" uuid NOT NULL,
        "spent_micros" numeric(20,3) NOT NULL DEFAULT 0,
        "reserved_micros" numeric(20,3) NOT NULL DEFAULT 0,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_budget_split_spend" PRIMARY KEY ("budget_id", "bucket"),
        CONSTRAINT "FK_budget_split_spend_budget" FOREIGN KEY ("budget_id")
          REFERENCES "chatbot_budgets"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_budget_split_spend_reserved" CHECK ("reserved_micros" >= 0)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_budget_split_spend_chatbot" ON "budget_split_spend" ("chatbot_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "usage_events" ADD COLUMN IF NOT EXISTS "splitBucket" character varying(40)`,
    );
    await queryRunner.query(
      `ALTER TABLE "end_person_identities" DROP CONSTRAINT IF EXISTS "CHK_end_person_identities_kind"`,
    );
    await queryRunner.query(
      `ALTER TABLE "end_person_identities" ADD CONSTRAINT "CHK_end_person_identities_kind" CHECK ("kind" IN ('phone', 'email', 'visitor'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_warnings" DROP CONSTRAINT IF EXISTS "CHK_credit_warnings_subject_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_warnings" ADD CONSTRAINT "CHK_credit_warnings_subject_type" CHECK ("subject_type" IN ('account', 'budget', 'share'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "credit_warnings" WHERE "subject_type" = 'share'`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_warnings" DROP CONSTRAINT IF EXISTS "CHK_credit_warnings_subject_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_warnings" ADD CONSTRAINT "CHK_credit_warnings_subject_type" CHECK ("subject_type" IN ('account', 'budget'))`,
    );
    await queryRunner.query(
      `DELETE FROM "end_person_identities" WHERE "kind" = 'visitor'`,
    );
    await queryRunner.query(
      `ALTER TABLE "end_person_identities" DROP CONSTRAINT IF EXISTS "CHK_end_person_identities_kind"`,
    );
    await queryRunner.query(
      `ALTER TABLE "end_person_identities" ADD CONSTRAINT "CHK_end_person_identities_kind" CHECK ("kind" IN ('phone', 'email'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "usage_events" DROP COLUMN IF EXISTS "splitBucket"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "budget_split_spend"`);
  }
}
