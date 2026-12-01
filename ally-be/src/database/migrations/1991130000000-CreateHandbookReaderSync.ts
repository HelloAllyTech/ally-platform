import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Handbook P5 (plans/book-ai §9.4, §9.10, §9.11): a signed-in reader's own state, kept in sync
 * across devices: preferences and the last chapter opened, per-chapter progress, bookmarks, and
 * highlights and notes anchored by a text quote.
 *
 * Everything here belongs to ONE user. Each table carries `user_id` with a foreign key to `users`
 * that cascades, so deleting a user erases their reader data with them. Chapter ids cascade too,
 * but chapters are tombstoned, never deleted, so a note outlives every revision of its chapter.
 *
 * Nothing here comes from a source document: the only text is what the reader chose to quote from
 * the published handbook and what they wrote themselves. No admin or aggregate route reads it.
 *
 * Additive and idempotent.
 */
export class CreateHandbookReaderSync1991130000000 implements MigrationInterface {
  name = 'CreateHandbookReaderSync1991130000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_reader_state" (
        "user_id" integer NOT NULL,
        "handbook_id" uuid NOT NULL,
        "prefs" jsonb NOT NULL DEFAULT '{}',
        "prefs_updated_at" timestamptz NULL,
        "last" jsonb NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_reader_state" PRIMARY KEY ("user_id", "handbook_id"),
        CONSTRAINT "FK_handbook_reader_state_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_reader_state_book" FOREIGN KEY ("handbook_id")
          REFERENCES "handbooks"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_handbook_reader_state_prefs" CHECK (jsonb_typeof("prefs") = 'object')
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_reader_state_book"
        ON "handbook_reader_state" ("handbook_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_reader_progress" (
        "user_id" integer NOT NULL,
        "node_id" uuid NOT NULL,
        "read_revision" integer NOT NULL DEFAULT 0,
        "read_at" timestamptz NOT NULL,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_reader_progress" PRIMARY KEY ("user_id", "node_id"),
        CONSTRAINT "FK_handbook_reader_progress_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_reader_progress_node" FOREIGN KEY ("node_id")
          REFERENCES "handbook_nodes"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_handbook_reader_progress_revision" CHECK ("read_revision" >= 0)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_reader_progress_node"
        ON "handbook_reader_progress" ("node_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_reader_bookmarks" (
        "user_id" integer NOT NULL,
        "node_id" uuid NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_reader_bookmarks" PRIMARY KEY ("user_id", "node_id"),
        CONSTRAINT "FK_handbook_reader_bookmarks_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_reader_bookmarks_node" FOREIGN KEY ("node_id")
          REFERENCES "handbook_nodes"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_reader_bookmarks_node"
        ON "handbook_reader_bookmarks" ("node_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_reader_notes" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" integer NOT NULL,
        "handbook_id" uuid NOT NULL,
        "node_id" uuid NOT NULL,
        "revision" integer NOT NULL,
        "kind" character varying(9) NOT NULL,
        "status" character varying(8) NOT NULL DEFAULT 'ok',
        "exact" character varying(300) NOT NULL,
        "prefix" character varying(60) NOT NULL DEFAULT '',
        "suffix" character varying(60) NOT NULL DEFAULT '',
        "body" character varying(2000) NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_reader_notes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_handbook_reader_notes_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_reader_notes_book" FOREIGN KEY ("handbook_id")
          REFERENCES "handbooks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_reader_notes_node" FOREIGN KEY ("node_id")
          REFERENCES "handbook_nodes"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_handbook_reader_notes_revision" CHECK ("revision" >= 1),
        CONSTRAINT "CHK_handbook_reader_notes_kind" CHECK ("kind" IN ('highlight', 'note')),
        CONSTRAINT "CHK_handbook_reader_notes_status" CHECK ("status" IN ('ok', 'orphaned')),
        CONSTRAINT "CHK_handbook_reader_notes_exact" CHECK (char_length("exact") >= 1),
        CONSTRAINT "CHK_handbook_reader_notes_body" CHECK (
          ("kind" = 'highlight' AND "body" IS NULL) OR ("kind" = 'note' AND "body" IS NOT NULL)
        )
      )
    `);
    // Every read is "this user's notes in this book", optionally one chapter.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_reader_notes_owner"
        ON "handbook_reader_notes" ("user_id", "handbook_id", "node_id", "created_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_reader_notes_node"
        ON "handbook_reader_notes" ("node_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_reader_notes_book"
        ON "handbook_reader_notes" ("handbook_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_reader_notes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_reader_bookmarks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_reader_progress"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_reader_state"`);
  }
}
