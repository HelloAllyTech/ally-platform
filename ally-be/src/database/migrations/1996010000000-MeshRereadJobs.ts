import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH3-FX B: a re-read is a job record, not a marker inside `chatbots.recipe`.
 *
 * MESH3 kept a running re-read as `recipe.embedding.pending`, written before the work started and
 * cleared only by the last line of the work. Any exit in between (an error before the loop, a
 * deploy, a crash) left it set for good: "0 of 3" forever, 409 on every retry, the indexer still
 * mirroring to 3-large, and nothing that ever timed it out (MT Hariyali, 16 Dec).
 *
 * - `chatbot_reread_jobs`: one row per re-read. `state` queued → running → succeeded | failed |
 *   cancelled; a running job holds a lease (`lease_expires_at`) that its worker renews, and the
 *   sweeper fails any running job whose lease has run out. `passages_done` / `passages_total` count
 *   live passages, as the estimate does. `failure_reason` is a code, never an error's text.
 *   `uq_chatbot_reread_jobs_active` allows one queued-or-running job per bot: that is the 409.
 * - One time: every bot whose recipe still holds `embedding.pending` gets a failed job
 *   (`interrupted`), and every `embedding.failed_at` a failed job (`documents_failed`); both keys
 *   are removed. The bot keeps reading with the model it read with before, as it did.
 *
 * `down` drops the table and writes `failed_at` back for bots whose latest job failed. A job that
 * was running when `down` ran is not restored as `pending` (that is the marker this removes).
 */
export class MeshRereadJobs1996010000000 implements MigrationInterface {
  name = 'MeshRereadJobs1996010000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chatbot_reread_jobs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NOT NULL,
        "model" character varying(64) NOT NULL,
        "state" character varying(12) NOT NULL DEFAULT 'queued',
        "passages_total" integer NOT NULL DEFAULT 0,
        "passages_done" integer NOT NULL DEFAULT 0,
        "documents_read" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "failure_reason" character varying(32) NULL,
        "lease_expires_at" TIMESTAMPTZ NULL,
        "started_at" TIMESTAMPTZ NULL,
        "finished_at" TIMESTAMPTZ NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chatbot_reread_jobs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chatbot_reread_jobs_chatbot" FOREIGN KEY ("chatbot_id")
          REFERENCES "chatbots"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_chatbot_reread_jobs_state"
          CHECK ("state" IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
        CONSTRAINT "CHK_chatbot_reread_jobs_failure_reason"
          CHECK ("failure_reason" IS NULL
                 OR "failure_reason" IN ('documents_failed', 'lease_expired', 'error', 'interrupted'))
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_chatbot_reread_jobs_active"
        ON "chatbot_reread_jobs" ("chatbot_id") WHERE "state" IN ('queued', 'running')
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_chatbot_reread_jobs_bot"
        ON "chatbot_reread_jobs" ("chatbot_id", "created_at" DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_chatbot_reread_jobs_lease"
        ON "chatbot_reread_jobs" ("lease_expires_at") WHERE "state" = 'running'
    `);

    // The stuck markers become failed jobs. Model and counts come from the marker, when it has them.
    await queryRunner.query(`
      INSERT INTO "chatbot_reread_jobs"
        ("chatbot_id", "model", "state", "passages_total", "passages_done", "failure_reason",
         "started_at", "finished_at")
      SELECT c."id",
             coalesce(c."recipe"->'embedding'->'pending'->>'model', 'text-embedding-3-large'),
             'failed', 0, 0, 'interrupted',
             CASE WHEN c."recipe"->'embedding'->'pending'->>'started_at' ~ '^\\d{4}-\\d{2}-\\d{2}'
                  THEN (c."recipe"->'embedding'->'pending'->>'started_at')::timestamptz END,
             now()
        FROM "chatbots" c
       WHERE c."recipe"->'embedding' ? 'pending'
    `);
    await queryRunner.query(`
      INSERT INTO "chatbot_reread_jobs"
        ("chatbot_id", "model", "state", "failure_reason", "finished_at")
      SELECT c."id", 'text-embedding-3-large', 'failed', 'documents_failed',
             CASE WHEN c."recipe"->'embedding'->>'failed_at' ~ '^\\d{4}-\\d{2}-\\d{2}'
                  THEN (c."recipe"->'embedding'->>'failed_at')::timestamptz ELSE now() END
        FROM "chatbots" c
       WHERE c."recipe"->'embedding' ? 'failed_at'
         AND NOT (c."recipe"->'embedding' ? 'pending')
    `);
    await queryRunner.query(`
      UPDATE "chatbots"
         SET "recipe" = jsonb_set("recipe", '{embedding}',
                                  ("recipe"->'embedding') - 'pending' - 'failed_at')
       WHERE "recipe"->'embedding' ? 'pending' OR "recipe"->'embedding' ? 'failed_at'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "chatbots" c
         SET "recipe" = jsonb_set(c."recipe", '{embedding,failed_at}',
                                  to_jsonb(j."finished_at"::text))
        FROM (SELECT DISTINCT ON ("chatbot_id") "chatbot_id", "state", "finished_at"
                FROM "chatbot_reread_jobs"
               ORDER BY "chatbot_id", "created_at" DESC) j
       WHERE j."chatbot_id" = c."id" AND j."state" = 'failed'
         AND c."recipe" ? 'embedding'
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "chatbot_reread_jobs"`);
  }
}
