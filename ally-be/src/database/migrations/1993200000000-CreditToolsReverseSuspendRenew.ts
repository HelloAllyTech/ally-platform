import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Back on 1993200000000, the name be-v1.302.0 shipped it under (#477 had moved it to 1993500000000,
 * which then collided with another migration that release shipped). A shipped migration's name
 * is its identity in `migrations`, so this is the one production already knows.
 *
 * FX2 D3 (Stop 3, approved 3 Dec): Ally admins' credit tools.
 * - Reverse a grant: kind `reversal` (negative), pointing at the grant it reverses.
 * - Monthly renewal: kind `renewal` (positive), and `credit_renewals`, one per account.
 * - Suspend an account: who and when, with a note (the status column already allows it).
 * - FX2 M8: `owner_note`, the reason the builder may see (Ally's own `note` stays internal).
 * Nothing is dropped; existing rows are unchanged.
 */
export class CreditToolsReverseSuspendRenew1993200000000 implements MigrationInterface {
  name = 'CreditToolsReverseSuspendRenew1993200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "credit_grants"
        ADD COLUMN IF NOT EXISTS "owner_note" varchar(500),
        ADD COLUMN IF NOT EXISTS "reverses_grant_id" uuid
          REFERENCES "credit_grants"("id") ON DELETE RESTRICT
    `);
    await queryRunner.query(
      `ALTER TABLE "credit_grants" DROP CONSTRAINT IF EXISTS "CHK_credit_grants_kind"`,
    );
    await queryRunner.query(`
      DO $$ DECLARE c record; BEGIN
        FOR c IN SELECT conname FROM pg_constraint
                  WHERE conrelid = 'credit_grants'::regclass AND contype = 'c'
                    AND pg_get_constraintdef(oid) LIKE '%''adjustment''%'
                    AND pg_get_constraintdef(oid) LIKE '%ANY%'
        LOOP EXECUTE format('ALTER TABLE credit_grants DROP CONSTRAINT %I', c.conname); END LOOP;
      END $$
    `);
    // Written out in full: `check-constraints-cover-enums.spec.ts` reads this SQL as text.
    await queryRunner.query(`
      ALTER TABLE "credit_grants" ADD CONSTRAINT "CHK_credit_grants_kind" CHECK ("kind" IN ('grant','adjustment','reversal','renewal'))
    `);
    // Safe to run again (a dev database may also have run it as 1993500000000, by #477).
    await queryRunner.query(
      `ALTER TABLE "credit_grants" DROP CONSTRAINT IF EXISTS "CHK_credit_grants_reversal"`,
    );
    await queryRunner.query(`
      ALTER TABLE "credit_grants" ADD CONSTRAINT "CHK_credit_grants_reversal" CHECK (
        ("kind" = 'reversal') = ("reverses_grant_id" IS NOT NULL)
        AND ("kind" <> 'reversal' OR "amount_micros" < 0)
        AND ("kind" <> 'renewal' OR "amount_micros" > 0)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_credit_grants_reverses" ON "credit_grants" ("reverses_grant_id")
        WHERE "reverses_grant_id" IS NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "billing_accounts"
        ADD COLUMN IF NOT EXISTS "suspended_at" TIMESTAMP,
        ADD COLUMN IF NOT EXISTS "suspended_by" integer,
        ADD COLUMN IF NOT EXISTS "suspend_note" text
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "credit_renewals" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "account_id" uuid NOT NULL REFERENCES "billing_accounts"("id") ON DELETE CASCADE,
        "top_up_to_micros" numeric(20,3) NOT NULL,
        "day_of_month" integer NOT NULL,
        "next_run_on" date NOT NULL,
        "last_run_on" date,
        "active" boolean NOT NULL DEFAULT true,
        "note" text NOT NULL,
        "created_by" integer,
        "stopped_at" TIMESTAMP,
        "stopped_by" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_credit_renewals" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_credit_renewals_account" UNIQUE ("account_id"),
        CONSTRAINT "CHK_credit_renewals_amount" CHECK ("top_up_to_micros" > 0),
        CONSTRAINT "CHK_credit_renewals_day" CHECK ("day_of_month" BETWEEN 1 AND 31)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_credit_renewals_due" ON "credit_renewals" ("next_run_on")
        WHERE "active"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "credit_renewals"`);
    await queryRunner.query(`
      ALTER TABLE "billing_accounts"
        DROP COLUMN IF EXISTS "suspend_note",
        DROP COLUMN IF EXISTS "suspended_by",
        DROP COLUMN IF EXISTS "suspended_at"
    `);
    // Reversals and renewals can't survive the old constraint: they stay as adjustments and grants.
    await queryRunner.query(
      `ALTER TABLE "credit_grants" DROP CONSTRAINT IF EXISTS "CHK_credit_grants_reversal"`,
    );
    await queryRunner.query(
      `UPDATE "credit_grants" SET "kind" = 'adjustment' WHERE "kind" = 'reversal'`,
    );
    await queryRunner.query(
      `UPDATE "credit_grants" SET "kind" = 'grant' WHERE "kind" = 'renewal'`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_grants" DROP CONSTRAINT IF EXISTS "CHK_credit_grants_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "credit_grants" ADD CONSTRAINT "CHK_credit_grants_kind" CHECK ("kind" IN ('grant','adjustment'))
    `);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_credit_grants_reverses"`,
    );
    await queryRunner.query(`
      ALTER TABLE "credit_grants"
        DROP COLUMN IF EXISTS "reverses_grant_id",
        DROP COLUMN IF EXISTS "owner_note"
    `);
  }
}
