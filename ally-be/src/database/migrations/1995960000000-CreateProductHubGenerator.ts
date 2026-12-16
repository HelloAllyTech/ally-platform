import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub, chunk 13g (plan.md HP12): the weekly generator. Once a week the Hub agent reads the
 * notes, rejection feedback and other signals and proposes up to N Opportunities as draft PRDs with
 * questions. ally-be packs its inputs, gates what it proposes and does every write.
 *
 *  - `product_hub_generation_runs`: one run (the weekly schedule or Run now): status, the cap and
 *    what was spent, input counts, why it stopped, and its report. A scheduled run carries the IST
 *    Monday it is for (`scheduledFor`), unique, so two replicas never start the same week twice.
 *  - `product_hub_generated_drafts`: a draft the agent proposed: title, two-sentence summary, the
 *    PRD draft, claims, its questions (with their answers and passes), the reviewer's verdict, the
 *    signal mix and the exploration flag. State `asking | with_owner | accepted | rejected |
 *    dropped`; a draft the gate refused is kept as `dropped` with the reason.
 *  - `product_hub_draft_signals`: draft × signal: the `source`, its `sourceRef`, the note when it
 *    is one, when it was seen and the quote, so we can learn which sources help.
 *
 * Also (Hub tables only, additive):
 *  - `product_hub_settings.hubAgent` (jsonb, `{}` = every default: off), Settings › Hub agent;
 *  - `product_hub_notes.sourceRef`, unique when set: a PM Agent filing copied in as a note once.
 *
 * No FK from `product_hub_owner_decisions.generatedDraftId` to the drafts: HP11's Postgres spec
 * writes `agent` rows for drafts that don't exist, and the generator writes both in one
 * transaction (`GeneratorStore.sendToOwners`).
 *
 * CONTEXT rule 8: no `roadmap_*`, `pm_agent_*` or other existing non-Hub table is touched. `down`
 * drops what `up` added.
 */
export class CreateProductHubGenerator1995960000000 implements MigrationInterface {
  name = 'CreateProductHubGenerator1995960000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_generation_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "trigger" varchar(10) NOT NULL,
        "scheduledFor" date,
        "requestedBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "status" varchar(10) NOT NULL DEFAULT 'running',
        "stopReason" varchar(60),
        "capUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "spendUsd" numeric(10,4),
        "toolSpendUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "maxDrafts" integer NOT NULL DEFAULT 0,
        "inputCounts" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "inputRefs" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "seenRefs" text[] NOT NULL DEFAULT '{}',
        "settings" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "report" jsonb,
        "startedAt" timestamptz NOT NULL DEFAULT now(),
        "finishedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_generation_runs" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_generation_runs_trigger" CHECK ("trigger" IN ('schedule', 'manual')),
        CONSTRAINT "CHK_product_hub_generation_runs_status"
          CHECK ("status" IN ('running', 'finished', 'failed', 'skipped'))
      )`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_generation_runs_week"
        ON "product_hub_generation_runs" ("scheduledFor") WHERE "trigger" = 'schedule'`);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_generation_runs_started"
        ON "product_hub_generation_runs" ("startedAt")`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_generated_drafts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "runId" uuid NOT NULL REFERENCES "product_hub_generation_runs"("id") ON DELETE CASCADE,
        "themeKey" varchar(120) NOT NULL,
        "title" varchar(200) NOT NULL,
        "summary" varchar(600) NOT NULL,
        "prd" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "claims" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "questions" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "reviewer" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "state" varchar(12) NOT NULL DEFAULT 'asking',
        "dropReason" varchar(400),
        "signalMix" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "exploration" boolean NOT NULL DEFAULT false,
        "withOwnerAt" timestamptz,
        "decidedAt" timestamptz,
        "opportunityId" uuid REFERENCES "product_hub_opportunities"("id") ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_generated_drafts" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_generated_drafts_state"
          CHECK ("state" IN ('asking', 'with_owner', 'accepted', 'rejected', 'dropped'))
      )`);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_generated_drafts_run"
        ON "product_hub_generated_drafts" ("runId")`);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_generated_drafts_state"
        ON "product_hub_generated_drafts" ("state", "createdAt")`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_draft_signals" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "draftId" uuid NOT NULL REFERENCES "product_hub_generated_drafts"("id") ON DELETE CASCADE,
        "ref" varchar(60) NOT NULL,
        "source" varchar(20) NOT NULL,
        "sourceRef" varchar(600) NOT NULL,
        "noteId" uuid REFERENCES "product_hub_notes"("id") ON DELETE SET NULL,
        "seenAt" timestamptz,
        "quote" text,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_draft_signals" PRIMARY KEY ("id")
      )`);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_draft_signals_draft"
        ON "product_hub_draft_signals" ("draftId")`);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_draft_signals_note"
        ON "product_hub_draft_signals" ("noteId") WHERE "noteId" IS NOT NULL`);

    await queryRunner.query(`
      ALTER TABLE "product_hub_settings"
        ADD COLUMN IF NOT EXISTS "hubAgent" jsonb NOT NULL DEFAULT '{}'::jsonb`);
    await queryRunner.query(`
      ALTER TABLE "product_hub_notes"
        ADD COLUMN IF NOT EXISTS "sourceRef" varchar(200)`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_notes_source_ref"
        ON "product_hub_notes" ("sourceRef") WHERE "sourceRef" IS NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "uq_product_hub_notes_source_ref"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_notes" DROP COLUMN IF EXISTS "sourceRef"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_settings" DROP COLUMN IF EXISTS "hubAgent"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_draft_signals"`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_generated_drafts"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_generation_runs"`,
    );
  }
}
