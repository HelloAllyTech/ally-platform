import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Handbook, plan phase P1 (plans/book-ai): documents in, paraphrased key points out.
 *
 * - `handbooks`: one row per book. `ai` is seeded, visibility `hidden`: nothing is public until staff
 *   switch it live.
 * - `handbook_sources`: NON-IDENTIFYING metadata about an uploaded document. There is no filename
 *   column and no title / author column on purpose: the owner's documents' names and content must
 *   never be persisted. `temp_key` is the random object key while the file waits for the worker.
 * - `handbook_notes`: the key points (paraphrase only) with a float32 embedding as bytea.
 * - `handbook_jobs`: a durable, lease-based work queue.
 *
 * Additive and idempotent. A new surface behind its own feature toggle that nobody holds yet, so
 * no toggle backfill is needed.
 */
export class CreateHandbook1991100000000 implements MigrationInterface {
  name = 'CreateHandbook1991100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbooks" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "slug" character varying(64) NOT NULL,
        "title" text NOT NULL,
        "tagline" text NOT NULL DEFAULT '',
        "about_text" text NOT NULL DEFAULT '',
        "visibility" character varying(10) NOT NULL DEFAULT 'hidden',
        "voice" character varying(24) NOT NULL DEFAULT 'balanced',
        "label_counter" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbooks" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_handbooks_slug" UNIQUE ("slug"),
        CONSTRAINT "CHK_handbooks_visibility" CHECK ("visibility" IN ('hidden', 'live'))
      )
    `);

    await queryRunner.query(`
      INSERT INTO "handbooks" ("slug", "title", "tagline")
      VALUES (
        'ai',
        'The Handbook on AI, Product and Technology',
        'Plain-language chapters you can read in one sitting.'
      )
      ON CONFLICT ("slug") DO NOTHING
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_sources" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "handbook_id" uuid NOT NULL,
        "label_no" integer NOT NULL,
        "file_type" character varying(8) NOT NULL,
        "size_bytes" bigint NOT NULL DEFAULT 0,
        "pages" integer NULL,
        "alias" character varying(80) NULL,
        "sha256" character(64) NULL,
        "status" character varying(12) NOT NULL DEFAULT 'uploading',
        "error_code" character varying(40) NULL,
        "duplicate_of_label" integer NULL,
        "note_count" integer NOT NULL DEFAULT 0,
        "tokens_in" integer NOT NULL DEFAULT 0,
        "tokens_out" integer NOT NULL DEFAULT 0,
        "temp_key" character varying(255) NULL,
        "included_in_version" uuid NULL,
        "uploaded_by" integer NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_sources" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_handbook_sources_label" UNIQUE ("handbook_id", "label_no"),
        CONSTRAINT "FK_handbook_sources_book" FOREIGN KEY ("handbook_id")
          REFERENCES "handbooks"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_handbook_sources_status" CHECK (
          "status" IN ('uploading', 'queued', 'reading', 'ready', 'failed', 'duplicate', 'removed')
        ),
        CONSTRAINT "CHK_handbook_sources_type" CHECK ("file_type" IN ('pdf', 'epub'))
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_sources_book_status"
        ON "handbook_sources" ("handbook_id", "status")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_sources_temp_key"
        ON "handbook_sources" ("temp_key") WHERE "temp_key" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_notes" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "handbook_id" uuid NOT NULL,
        "source_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "text" text NOT NULL,
        "topic_hint" character varying(120) NOT NULL DEFAULT '',
        "level" character varying(16) NOT NULL DEFAULT 'beginner',
        "embedding" bytea NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_notes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_handbook_notes_book" FOREIGN KEY ("handbook_id")
          REFERENCES "handbooks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_notes_source" FOREIGN KEY ("source_id")
          REFERENCES "handbook_sources"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_notes_book" ON "handbook_notes" ("handbook_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_notes_source" ON "handbook_notes" ("source_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_jobs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "handbook_id" uuid NOT NULL,
        "type" character varying(16) NOT NULL DEFAULT 'distil',
        "source_id" uuid NULL,
        "status" character varying(10) NOT NULL DEFAULT 'queued',
        "attempts" integer NOT NULL DEFAULT 0,
        "run_after" timestamptz NOT NULL DEFAULT now(),
        "lease_until" timestamptz NULL,
        "last_error_code" character varying(40) NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_jobs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_handbook_jobs_book" FOREIGN KEY ("handbook_id")
          REFERENCES "handbooks"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_handbook_jobs_status" CHECK (
          "status" IN ('queued', 'running', 'done', 'failed')
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_jobs_claim"
        ON "handbook_jobs" ("status", "run_after")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_jobs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_notes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_sources"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbooks"`);
  }
}
