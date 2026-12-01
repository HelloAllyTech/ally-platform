import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Handbook, plan phase P2 (plans/book-ai): the written handbook. Nodes (section / subsection /
 * chapter), chapter versions, whole-book versions with their tree snapshots, generation runs, slug
 * redirects and reader feedback.
 *
 * Confidentiality is unchanged from P1: nothing here holds a document name or original text.
 * Chapter text is the AI-written handbook itself (public once a version is published); the
 * paraphrased key points stay admin-only in `handbook_notes`. `handbook_feedback` carries no user
 * id and no IP.
 *
 * Additive and idempotent. Dark: nothing is public until a book's `visibility` is `live`.
 */
export class CreateHandbookGeneration1991110000000 implements MigrationInterface {
  name = 'CreateHandbookGeneration1991110000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "handbooks"
        ADD COLUMN IF NOT EXISTS "start_path_node_ids" uuid[] NOT NULL DEFAULT '{}',
        ADD COLUMN IF NOT EXISTS "new_window_days" integer NOT NULL DEFAULT 30,
        ADD COLUMN IF NOT EXISTS "nudge_after_documents" integer NOT NULL DEFAULT 5,
        ADD COLUMN IF NOT EXISTS "default_cap_usd" numeric(10,2) NOT NULL DEFAULT 10
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_nodes" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "handbook_id" uuid NOT NULL,
        "parent_id" uuid NULL,
        "type" character varying(12) NOT NULL,
        "slug" character varying(160) NOT NULL,
        "title" text NOT NULL,
        "brief" text NOT NULL DEFAULT '',
        "brief_embedding" bytea NULL,
        "level" character varying(12) NOT NULL DEFAULT 'mixed',
        "prerequisite_ids" uuid[] NOT NULL DEFAULT '{}',
        "position" integer NOT NULL DEFAULT 0,
        "hidden" boolean NOT NULL DEFAULT false,
        "status" character varying(12) NOT NULL DEFAULT 'active',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_nodes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_handbook_nodes_book" FOREIGN KEY ("handbook_id")
          REFERENCES "handbooks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_nodes_parent" FOREIGN KEY ("parent_id")
          REFERENCES "handbook_nodes"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_handbook_nodes_type" CHECK ("type" IN ('section', 'subsection', 'chapter')),
        CONSTRAINT "CHK_handbook_nodes_level" CHECK ("level" IN ('beginner', 'intermediate', 'mixed')),
        CONSTRAINT "CHK_handbook_nodes_status" CHECK ("status" IN ('active', 'tombstoned'))
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_nodes_book_parent"
        ON "handbook_nodes" ("handbook_id", "parent_id", "position")
    `);
    // A slug is unique among the ACTIVE siblings of a parent (a tombstoned node frees its slug).
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_handbook_nodes_slug"
        ON "handbook_nodes" ("handbook_id", COALESCE("parent_id", '00000000-0000-0000-0000-000000000000'::uuid), "slug")
        WHERE "status" = 'active'
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_node_notes" (
        "node_id" uuid NOT NULL,
        "note_id" uuid NOT NULL,
        CONSTRAINT "PK_handbook_node_notes" PRIMARY KEY ("node_id", "note_id"),
        CONSTRAINT "FK_handbook_node_notes_node" FOREIGN KEY ("node_id")
          REFERENCES "handbook_nodes"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_node_notes_note" FOREIGN KEY ("note_id")
          REFERENCES "handbook_notes"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_node_notes_note"
        ON "handbook_node_notes" ("note_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_runs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "handbook_id" uuid NOT NULL,
        "kind" character varying(8) NOT NULL,
        "status" character varying(12) NOT NULL DEFAULT 'previewed',
        "phase" character varying(12) NULL,
        "progress" jsonb NULL,
        "estimate" jsonb NULL,
        "preview" jsonb NULL,
        "cap_usd" numeric(10,2) NULL,
        "spent_usd" numeric(10,4) NOT NULL DEFAULT 0,
        "cursor" jsonb NULL,
        "issues" jsonb NOT NULL DEFAULT '[]',
        "result_version_id" uuid NULL,
        "error_code" character varying(40) NULL,
        "created_by" integer NULL,
        "started_at" timestamptz NULL,
        "finished_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_runs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_handbook_runs_book" FOREIGN KEY ("handbook_id")
          REFERENCES "handbooks"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_handbook_runs_kind" CHECK ("kind" IN ('first', 'update')),
        CONSTRAINT "CHK_handbook_runs_status" CHECK (
          "status" IN ('previewed', 'running', 'paused_cap', 'held', 'failed', 'done', 'cancelled')
        )
      )
    `);
    // At most one run in flight per book.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_handbook_runs_one_active"
        ON "handbook_runs" ("handbook_id") WHERE "status" = 'running'
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_runs_book_created"
        ON "handbook_runs" ("handbook_id", "created_at" DESC)
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_chapter_versions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "node_id" uuid NOT NULL,
        "revision" integer NOT NULL,
        "title" text NOT NULL,
        "body_md" text NOT NULL,
        "in_short" text NOT NULL DEFAULT '',
        "takeaways" jsonb NOT NULL DEFAULT '[]',
        "glossary" jsonb NOT NULL DEFAULT '[]',
        "related_node_ids" uuid[] NOT NULL DEFAULT '{}',
        "note_ids" uuid[] NOT NULL DEFAULT '{}',
        "input_hash" character(64) NOT NULL,
        "change_grade" character varying(12) NOT NULL DEFAULT 'new',
        "what_changed" text NULL,
        "word_count" integer NOT NULL DEFAULT 0,
        "reading_minutes" integer NOT NULL DEFAULT 1,
        "created_in_run" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "search_vector" tsvector GENERATED ALWAYS AS (
          setweight(to_tsvector('english', coalesce("title", '')), 'A') ||
          setweight(to_tsvector('english', coalesce("in_short", '')), 'B') ||
          setweight(to_tsvector('english', coalesce("body_md", '')), 'C')
        ) STORED,
        CONSTRAINT "PK_handbook_chapter_versions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_handbook_chapter_versions_rev" UNIQUE ("node_id", "revision"),
        CONSTRAINT "FK_handbook_chapter_versions_node" FOREIGN KEY ("node_id")
          REFERENCES "handbook_nodes"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_chapter_versions_run" FOREIGN KEY ("created_in_run")
          REFERENCES "handbook_runs"("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_handbook_chapter_versions_grade" CHECK (
          "change_grade" IN ('new', 'small', 'meaningful', 'major')
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_chapter_versions_search"
        ON "handbook_chapter_versions" USING GIN ("search_vector")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_chapter_versions_hash"
        ON "handbook_chapter_versions" ("node_id", "input_hash")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_versions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "handbook_id" uuid NOT NULL,
        "number" integer NOT NULL,
        "status" character varying(12) NOT NULL DEFAULT 'draft',
        "summary" jsonb NOT NULL DEFAULT '{"added":0,"updated":0,"merged":0,"removed":0}',
        "previous_version_id" uuid NULL,
        "run_id" uuid NULL,
        "cost_usd" numeric(10,4) NULL,
        "restored_from_number" integer NULL,
        "published_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_versions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_handbook_versions_number" UNIQUE ("handbook_id", "number"),
        CONSTRAINT "FK_handbook_versions_book" FOREIGN KEY ("handbook_id")
          REFERENCES "handbooks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_versions_run" FOREIGN KEY ("run_id")
          REFERENCES "handbook_runs"("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_handbook_versions_status" CHECK (
          "status" IN ('draft', 'published', 'superseded')
        )
      )
    `);
    // Exactly one published version per book.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_handbook_versions_one_published"
        ON "handbook_versions" ("handbook_id") WHERE "status" = 'published'
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_version_nodes" (
        "version_id" uuid NOT NULL,
        "node_id" uuid NOT NULL,
        "parent_id" uuid NULL,
        "type" character varying(12) NOT NULL,
        "slug" character varying(160) NOT NULL,
        "title" text NOT NULL,
        "position" integer NOT NULL DEFAULT 0,
        "level" character varying(12) NOT NULL DEFAULT 'mixed',
        "prerequisite_ids" uuid[] NOT NULL DEFAULT '{}',
        "chapter_version_id" uuid NULL,
        CONSTRAINT "PK_handbook_version_nodes" PRIMARY KEY ("version_id", "node_id"),
        CONSTRAINT "FK_handbook_version_nodes_version" FOREIGN KEY ("version_id")
          REFERENCES "handbook_versions"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_version_nodes_chapter" FOREIGN KEY ("chapter_version_id")
          REFERENCES "handbook_chapter_versions"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_version_nodes_chapter"
        ON "handbook_version_nodes" ("chapter_version_id")
    `);

    await queryRunner.query(`
      ALTER TABLE "handbook_sources"
        DROP CONSTRAINT IF EXISTS "FK_handbook_sources_included_version"
    `);
    await queryRunner.query(`
      ALTER TABLE "handbook_sources"
        ADD CONSTRAINT "FK_handbook_sources_included_version"
        FOREIGN KEY ("included_in_version") REFERENCES "handbook_versions"("id") ON DELETE SET NULL
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_slug_redirects" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "handbook_id" uuid NOT NULL,
        "from_path" text NOT NULL,
        "node_id" uuid NOT NULL,
        "reason" character varying(8) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_slug_redirects" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_handbook_slug_redirects_path" UNIQUE ("handbook_id", "from_path"),
        CONSTRAINT "FK_handbook_slug_redirects_book" FOREIGN KEY ("handbook_id")
          REFERENCES "handbooks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_slug_redirects_node" FOREIGN KEY ("node_id")
          REFERENCES "handbook_nodes"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_handbook_slug_redirects_reason" CHECK (
          "reason" IN ('moved', 'merged', 'removed')
        )
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "handbook_feedback" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "handbook_id" uuid NOT NULL,
        "node_id" uuid NOT NULL,
        "revision" integer NOT NULL,
        "kind" character varying(10) NOT NULL,
        "text" character varying(500) NULL,
        "status" character varying(10) NOT NULL DEFAULT 'new',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_handbook_feedback" PRIMARY KEY ("id"),
        CONSTRAINT "FK_handbook_feedback_book" FOREIGN KEY ("handbook_id")
          REFERENCES "handbooks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_handbook_feedback_node" FOREIGN KEY ("node_id")
          REFERENCES "handbook_nodes"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_handbook_feedback_kind" CHECK (
          "kind" IN ('helpful', 'unclear', 'wrong', 'other')
        ),
        CONSTRAINT "CHK_handbook_feedback_status" CHECK (
          "status" IN ('new', 'seen', 'resolved')
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_handbook_feedback_book_status"
        ON "handbook_feedback" ("handbook_id", "status", "created_at" DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_feedback"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_slug_redirects"`);
    await queryRunner.query(
      `ALTER TABLE "handbook_sources" DROP CONSTRAINT IF EXISTS "FK_handbook_sources_included_version"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_version_nodes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_versions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_chapter_versions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_node_notes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "handbook_nodes"`);
    await queryRunner.query(`
      ALTER TABLE "handbooks"
        DROP COLUMN IF EXISTS "start_path_node_ids",
        DROP COLUMN IF EXISTS "new_window_days",
        DROP COLUMN IF EXISTS "nudge_after_documents",
        DROP COLUMN IF EXISTS "default_cap_usd"
    `);
  }
}
