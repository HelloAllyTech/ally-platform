import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Assistant book, plan phase P2: Assistant → Chapters → Chunks, all dark behind a per-assistant
 * flag (`chatbots.knowledge_book`, default false).
 *
 * - `kb_chapters`: an assistant's chapters. `chatbot_id` is the OWNER; a chapter is shared
 *   read-only with every assistant that answers from a document filed under it, which then shows
 *   the owner's title. Null `chatbot_id` is reserved for library documents (nothing chapters them
 *   yet). `language` is detected from the script; `description` is one sentence.
 * - `kb_document_chunks`: `chapter_id`, `origin` (system: cut from a source; author: typed by hand;
 *   edited: a hand edit of another chunk), `superseded_by` (the edit that replaced this row; the
 *   row stays so past citations resolve), `state` (live, superseded, deleted, boilerplate — only
 *   live rows are indexed or searched), `source_document_id` (for an edit: the document the
 *   original came from), `edited_by`.
 * - A full-text index over chunk text with the "simple" configuration (D6): it works for
 *   Indian-language text without a per-language dictionary and finds chunks saved but not yet
 *   embedded.
 * - `kb_documents.ingest_step` (reading, chaptering, indexing, ready, failed: the plain step a
 *   person sees) and `book_summary` (the data behind the after-upload summary).
 * - `kb_change_events`: one row per knowledge operation (add, edit, delete, archive, remove,
 *   re-sync, chaptered), with before and after, for the History P4 unifies.
 * - Source type `manual` ("typed by hand") needs no DDL: `source_type` is a varchar with no CHECK.
 *
 * Additive and idempotent. Every existing row reads as before: chunks are `system`/`live`, with
 * no chapter, and no assistant has the flag.
 */
export class CreateKnowledgeBook1990580000000 implements MigrationInterface {
  name = 'CreateKnowledgeBook1990580000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "chatbots"
        ADD COLUMN IF NOT EXISTS "knowledge_book" boolean NOT NULL DEFAULT false
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "kb_chapters" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NULL,
        "title" text NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "language" character varying(16) NULL,
        "position" integer NOT NULL DEFAULT 0,
        "state" character varying(16) NOT NULL DEFAULT 'live',
        "created_by" integer NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_kb_chapters" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_kb_chapters_state" CHECK ("state" IN ('live', 'archived')),
        CONSTRAINT "FK_kb_chapters_chatbot" FOREIGN KEY ("chatbot_id")
          REFERENCES "chatbots"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_chapters_chatbot_state"
        ON "kb_chapters" ("chatbot_id", "state", "position")
    `);

    await queryRunner.query(`
      ALTER TABLE "kb_document_chunks"
        ADD COLUMN IF NOT EXISTS "chapter_id" uuid NULL,
        ADD COLUMN IF NOT EXISTS "origin" character varying(16) NOT NULL DEFAULT 'system',
        ADD COLUMN IF NOT EXISTS "superseded_by" uuid NULL,
        ADD COLUMN IF NOT EXISTS "state" character varying(16) NOT NULL DEFAULT 'live',
        ADD COLUMN IF NOT EXISTS "source_document_id" uuid NULL,
        ADD COLUMN IF NOT EXISTS "edited_by" integer NULL
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE "kb_document_chunks" ADD CONSTRAINT "CHK_kb_document_chunks_origin"
          CHECK ("origin" IN ('system', 'author', 'edited'));
      EXCEPTION WHEN duplicate_object THEN NULL; END $$
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE "kb_document_chunks" ADD CONSTRAINT "CHK_kb_document_chunks_state"
          CHECK ("state" IN ('live', 'superseded', 'deleted', 'boilerplate'));
      EXCEPTION WHEN duplicate_object THEN NULL; END $$
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE "kb_document_chunks" ADD CONSTRAINT "FK_kb_document_chunks_chapter"
          FOREIGN KEY ("chapter_id") REFERENCES "kb_chapters"("id") ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN NULL; END $$
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_document_chunks_chapter"
        ON "kb_document_chunks" ("chapter_id") WHERE "chapter_id" IS NOT NULL
    `);
    // D6: "simple" so Hindi, Tamil and the rest need no dictionary. The search query must use the
    // SAME expression, to_tsvector('simple', text), or the planner will not use this index.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_document_chunks_text_fts"
        ON "kb_document_chunks" USING gin (to_tsvector('simple', "text"))
    `);

    await queryRunner.query(`
      ALTER TABLE "kb_documents"
        ADD COLUMN IF NOT EXISTS "ingest_step" character varying(16) NULL,
        ADD COLUMN IF NOT EXISTS "book_summary" jsonb NULL
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE "kb_documents" ADD CONSTRAINT "CHK_kb_documents_ingest_step"
          CHECK ("ingest_step" IS NULL OR "ingest_step" IN
            ('reading', 'chaptering', 'indexing', 'ready', 'failed'));
      EXCEPTION WHEN duplicate_object THEN NULL; END $$
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "kb_change_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NOT NULL,
        "user_id" integer NULL,
        "kind" character varying(32) NOT NULL,
        "summary" text NOT NULL,
        "subject" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "before" jsonb NULL,
        "after" jsonb NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_kb_change_events" PRIMARY KEY ("id"),
        CONSTRAINT "FK_kb_change_events_chatbot" FOREIGN KEY ("chatbot_id")
          REFERENCES "chatbots"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_kb_change_events_chatbot_at"
        ON "kb_change_events" ("chatbot_id", "createdAt" DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_change_events"`);
    await queryRunner.query(`
      ALTER TABLE "kb_documents"
        DROP CONSTRAINT IF EXISTS "CHK_kb_documents_ingest_step",
        DROP COLUMN IF EXISTS "book_summary",
        DROP COLUMN IF EXISTS "ingest_step"
    `);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_kb_document_chunks_text_fts"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_kb_document_chunks_chapter"`,
    );
    await queryRunner.query(`
      ALTER TABLE "kb_document_chunks"
        DROP CONSTRAINT IF EXISTS "FK_kb_document_chunks_chapter",
        DROP CONSTRAINT IF EXISTS "CHK_kb_document_chunks_state",
        DROP CONSTRAINT IF EXISTS "CHK_kb_document_chunks_origin",
        DROP COLUMN IF EXISTS "edited_by",
        DROP COLUMN IF EXISTS "source_document_id",
        DROP COLUMN IF EXISTS "state",
        DROP COLUMN IF EXISTS "superseded_by",
        DROP COLUMN IF EXISTS "origin",
        DROP COLUMN IF EXISTS "chapter_id"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_chapters"`);
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP COLUMN IF EXISTS "knowledge_book"`,
    );
  }
}
