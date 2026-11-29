import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Assistant book, plan phase P9 (story X8): regrouping a LIVE assistant's book safely.
 *
 * - `kb_book_regroups`: one row per "Reorganise" an Author or Editor starts. It holds the plan and
 *   progress (each document's old and staged versions), the chapters the regroup made (staged until
 *   the switch), the chapters it replaced (archived at the switch, back on an Undo), the estimate
 *   shown before it started and the before-and-after review. The partial unique index is the
 *   per-assistant lock: at most one regroup is in flight per assistant, and while one is, edits to
 *   the book are refused.
 * - `kb_chapters.state` gains `staged`: a regroup's new chapter map exists beside the live one and
 *   is invisible to every read until the author switches to it.
 *
 * Additive and idempotent; cascades with the chatbot.
 */
export class CreateKbBookRegroups1990900000000 implements MigrationInterface {
  name = 'CreateKbBookRegroups1990900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "kb_book_regroups" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NOT NULL,
        "state" character varying(16) NOT NULL DEFAULT 'queued',
        "documents" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "skipped" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "chapter_ids" uuid[] NOT NULL DEFAULT '{}',
        "old_chapter_ids" uuid[] NOT NULL DEFAULT '{}',
        "estimate" jsonb NULL,
        "review" jsonb NULL,
        "operation_id" uuid NULL,
        "error" text NULL,
        "started_by" integer NULL,
        "started_at" timestamptz NULL,
        "heartbeat_at" timestamptz NULL,
        "staged_at" timestamptz NULL,
        "applied_at" timestamptz NULL,
        "applied_by" integer NULL,
        "undone_at" timestamptz NULL,
        "undone_by" integer NULL,
        "discarded_at" timestamptz NULL,
        "discarded_by" integer NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_kb_book_regroups" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_kb_book_regroups_state" CHECK ("state" IN (
          'queued', 'staging', 'waiting_credits', 'comparing', 'ready', 'applying',
          'applied', 'undone', 'discarded', 'failed'
        )),
        CONSTRAINT "FK_kb_book_regroups_chatbot" FOREIGN KEY ("chatbot_id")
          REFERENCES "chatbots"("id") ON DELETE CASCADE
      )
    `);
    // The lock: one regroup in flight per assistant. A failed one keeps its staged work (a retry
    // resumes it) and still holds the lock until it is retried or the old version is kept.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_kb_book_regroups_active"
        ON "kb_book_regroups" ("chatbot_id")
        WHERE "state" IN ('queued', 'staging', 'waiting_credits', 'comparing', 'ready',
                          'applying', 'failed')
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_book_regroups_chatbot_created"
        ON "kb_book_regroups" ("chatbot_id", "createdAt")
    `);
    await queryRunner.query(
      `ALTER TABLE "kb_chapters" DROP CONSTRAINT IF EXISTS "CHK_kb_chapters_state"`,
    );
    await queryRunner.query(
      `ALTER TABLE "kb_chapters" ADD CONSTRAINT "CHK_kb_chapters_state"
         CHECK ("state" IN ('live', 'archived', 'staged'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // A staged chapter map is a regroup that was never switched to: it goes with the table.
    await queryRunner.query(
      `DELETE FROM "kb_chapters" WHERE "state" = 'staged'`,
    );
    await queryRunner.query(
      `ALTER TABLE "kb_chapters" DROP CONSTRAINT IF EXISTS "CHK_kb_chapters_state"`,
    );
    await queryRunner.query(
      `ALTER TABLE "kb_chapters" ADD CONSTRAINT "CHK_kb_chapters_state"
         CHECK ("state" IN ('live', 'archived'))`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_book_regroups"`);
  }
}
