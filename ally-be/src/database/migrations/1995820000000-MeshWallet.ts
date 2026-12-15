import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH2: caps on top of CR4's ledger, the builder's own OpenRouter key, and a call id shared by the
 * call log and the ledger. Additive only. Existing accounts change in nothing: no cap exists until a
 * builder sets one, every account stays on Ally credits, budgets stay pots (dry run:
 * `docs/agents-v2/mesh2/dry-run-migration.sql`).
 *
 * - `billing_accounts.funding_mode`: `ally_credits` (today) or `own_key` (model calls on the
 *   builder's own OpenRouter key; voice, search and WhatsApp fees still from credits).
 * - `spend_caps`: one optional cap per row. Account month and quarter; bot month and the most one
 *   conversation may cost.
 * - `cap_spend`: spend per cap period, shaped like `end_person_spend` (a new period is a new row).
 *   It counts the COST of every call on the account, whoever pays it, so caps hold on an own key.
 * - `account_model_keys`: the builder's own key, encrypted (as MESH1's `model_router_key`), shown
 *   only by its last 4, plus their own model list and whether OpenRouter refused it.
 * - `credit_reservations.conversation_id`: the conversation ceiling's hold.
 * - `usage_events."modelCallId"` and `"keySource"`, `model_calls.key_source`: one id per model
 *   call attempt on both tables, so the usage report matches the call log to the micro; and whose
 *   key paid (`ally` or `own`).
 * - `credit_warnings.subject_type` gains the cap alerts (50, 80, 100% once per period).
 * - Backfill: this month's and this quarter's account counters and this month's bot counters from
 *   `usage_events`, so a cap set mid-month counts what was already spent.
 */
export class MeshWallet1995820000000 implements MigrationInterface {
  name = 'MeshWallet1995820000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_accounts"
        ADD COLUMN IF NOT EXISTS "funding_mode" character varying(12) NOT NULL DEFAULT 'ally_credits',
        ADD COLUMN IF NOT EXISTS "funding_changed_at" TIMESTAMP NULL,
        ADD COLUMN IF NOT EXISTS "funding_changed_by" integer NULL
    `);
    await queryRunner.query(
      `ALTER TABLE "billing_accounts" DROP CONSTRAINT IF EXISTS "CHK_billing_accounts_funding_mode"`,
    );
    await queryRunner.query(
      `ALTER TABLE "billing_accounts" ADD CONSTRAINT "CHK_billing_accounts_funding_mode" CHECK ("funding_mode" IN ('ally_credits', 'own_key'))`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "spend_caps" (
        "subject_type" character varying(10) NOT NULL,
        "subject_id" uuid NOT NULL,
        "period_kind" character varying(12) NOT NULL,
        "cap_micros" numeric(20,3) NOT NULL,
        "set_by" integer NULL,
        "set_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_spend_caps" PRIMARY KEY ("subject_type", "subject_id", "period_kind"),
        CONSTRAINT "CHK_spend_caps_subject" CHECK ("subject_type" IN ('account', 'bot')),
        CONSTRAINT "CHK_spend_caps_period" CHECK (
          ("subject_type" = 'account' AND "period_kind" IN ('month', 'quarter'))
          OR ("subject_type" = 'bot' AND "period_kind" IN ('month', 'conversation'))),
        CONSTRAINT "CHK_spend_caps_amount" CHECK ("cap_micros" > 0)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "cap_spend" (
        "subject_type" character varying(12) NOT NULL,
        "subject_id" character varying(120) NOT NULL,
        "period_kind" character varying(12) NOT NULL,
        "period_start" date NOT NULL,
        "chatbot_id" uuid NULL,
        "spent_micros" numeric(20,3) NOT NULL DEFAULT 0,
        "reserved_micros" numeric(20,3) NOT NULL DEFAULT 0,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cap_spend" PRIMARY KEY ("subject_type", "subject_id", "period_kind", "period_start"),
        CONSTRAINT "CHK_cap_spend_subject" CHECK ("subject_type" IN ('account', 'bot', 'conversation')),
        CONSTRAINT "CHK_cap_spend_period" CHECK ("period_kind" IN ('month', 'quarter', 'all')),
        CONSTRAINT "CHK_cap_spend_reserved" CHECK ("reserved_micros" >= 0)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_cap_spend_chatbot" ON "cap_spend" ("chatbot_id", "period_start")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "account_model_keys" (
        "account_id" uuid NOT NULL,
        "key_enc" text NOT NULL,
        "last4" character varying(4) NOT NULL,
        "allowlist" jsonb NULL,
        "set_by" integer NULL,
        "set_at" TIMESTAMP NOT NULL DEFAULT now(),
        "tested_at" TIMESTAMP NULL,
        "failing_since" TIMESTAMP NULL,
        "failure_code" character varying(40) NULL,
        CONSTRAINT "PK_account_model_keys" PRIMARY KEY ("account_id"),
        CONSTRAINT "FK_account_model_keys_account" FOREIGN KEY ("account_id")
          REFERENCES "billing_accounts"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(
      `ALTER TABLE "credit_reservations" ADD COLUMN IF NOT EXISTS "conversation_id" character varying(120) NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "usage_events"
        ADD COLUMN IF NOT EXISTS "modelCallId" uuid NULL,
        ADD COLUMN IF NOT EXISTS "keySource" character varying(8) NULL
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_usage_events_model_call" ON "usage_events" ("modelCallId") WHERE "modelCallId" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "model_calls" ADD COLUMN IF NOT EXISTS "key_source" character varying(8) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "model_calls" DROP CONSTRAINT IF EXISTS "CHK_model_calls_key_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "model_calls" ADD CONSTRAINT "CHK_model_calls_key_source" CHECK ("key_source" IS NULL OR "key_source" IN ('ally', 'own'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_warnings" DROP CONSTRAINT IF EXISTS "CHK_credit_warnings_subject_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_warnings" ALTER COLUMN "subject_type" TYPE character varying(16)`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_warnings" ADD CONSTRAINT "CHK_credit_warnings_subject_type" CHECK ("subject_type" IN ('account', 'budget', 'share', 'account_month', 'account_quarter', 'bot_month'))`,
    );

    // Backfill the current periods (Asia/Kolkata for accounts, as `credit-periods.ts` defaults;
    // bots use their own zone from then on, and the nightly rebuild sets every row from events).
    await queryRunner.query(`
      INSERT INTO "cap_spend" ("subject_type", "subject_id", "period_kind", "period_start", "spent_micros")
      SELECT 'account', e."payerAccountId"::text, p.kind, p.start,
             sum(CASE WHEN e."keySource" = 'own' THEN coalesce(e."costMicros", 0)
                      ELSE coalesce(e."chargedMicros", e."costMicros", 0) END)
        FROM "usage_events" e
       CROSS JOIN LATERAL (VALUES
         ('month',   date_trunc('month',   (now() AT TIME ZONE 'Asia/Kolkata'))::date),
         ('quarter', date_trunc('quarter', (now() AT TIME ZONE 'Asia/Kolkata'))::date)) p(kind, start)
       WHERE e."payerAccountId" IS NOT NULL
         AND (e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= p.start
       GROUP BY 2, 3, 4
      ON CONFLICT DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO "cap_spend" ("subject_type", "subject_id", "period_kind", "period_start", "chatbot_id", "spent_micros")
      SELECT 'bot', e."chatbotId"::text, 'month',
             date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date, e."chatbotId",
             sum(coalesce(e."chargedMicros", e."costMicros", 0))
        FROM "usage_events" e
       WHERE e."payerAccountId" IS NOT NULL AND e.funding = 'budget' AND e."chatbotId" IS NOT NULL
         AND (e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')
             >= date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))
       GROUP BY 2, 5
      ON CONFLICT DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "credit_warnings" DROP CONSTRAINT IF EXISTS "CHK_credit_warnings_subject_type"`,
    );
    await queryRunner.query(
      `DELETE FROM "credit_warnings" WHERE "subject_type" IN ('account_month', 'account_quarter', 'bot_month')`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_warnings" ALTER COLUMN "subject_type" TYPE character varying(10)`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_warnings" ADD CONSTRAINT "CHK_credit_warnings_subject_type" CHECK ("subject_type" IN ('account', 'budget', 'share'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "model_calls" DROP CONSTRAINT IF EXISTS "CHK_model_calls_key_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "model_calls" DROP COLUMN IF EXISTS "key_source"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_usage_events_model_call"`,
    );
    await queryRunner.query(
      `ALTER TABLE "usage_events" DROP COLUMN IF EXISTS "modelCallId", DROP COLUMN IF EXISTS "keySource"`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_reservations" DROP COLUMN IF EXISTS "conversation_id"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "account_model_keys"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "cap_spend"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "spend_caps"`);
    await queryRunner.query(
      `ALTER TABLE "billing_accounts" DROP CONSTRAINT IF EXISTS "CHK_billing_accounts_funding_mode"`,
    );
    await queryRunner.query(`
      ALTER TABLE "billing_accounts"
        DROP COLUMN IF EXISTS "funding_mode",
        DROP COLUMN IF EXISTS "funding_changed_at",
        DROP COLUMN IF EXISTS "funding_changed_by"
    `);
  }
}
