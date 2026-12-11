import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * TE1 phase 1 (`docs/agents-v2/ENGINE-SPEC.md` §13, `PLAN-TE1-PHASE1.md` §3): the blocks a blueprint
 * adds to an assistant, as schema only. Nothing a conversation reads changes:
 *
 * - `collections.kind`: every existing list is `list`. People, content and enrolment tables come
 *   later, and every list read filters on `kind = 'list'` before any other kind can exist.
 * - `collection_fields.formula`, `summary`, `scale`: null on every existing field.
 * - `collection_views`, `assistant_sentences`, `sentence_firings`: new and empty.
 * - Provenance: each list a template install added records where it came from
 *   (`settings.from`, tagged with this migration so `down` removes only what it wrote).
 *
 * `down` drops only what `up` added.
 */
export class AddBlueprintBlocks1995610000000 implements MigrationInterface {
  name = 'AddBlueprintBlocks1995610000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "collections"
        ADD COLUMN IF NOT EXISTS "kind" character varying(12) NOT NULL DEFAULT 'list'
    `);
    await queryRunner.query(`
      ALTER TABLE "collections" DROP CONSTRAINT IF EXISTS "CHK_collections_kind"
    `);
    await queryRunner.query(`
      ALTER TABLE "collections" ADD CONSTRAINT "CHK_collections_kind"
        CHECK ("kind" IN ('list', 'content', 'people', 'enrolments'))
    `);
    await queryRunner.query(`
      ALTER TABLE "collection_fields"
        ADD COLUMN IF NOT EXISTS "formula" jsonb,
        ADD COLUMN IF NOT EXISTS "summary" jsonb,
        ADD COLUMN IF NOT EXISTS "scale" jsonb
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "collection_views" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NOT NULL,
        "collection_id" uuid NOT NULL,
        "key" character varying(40) NOT NULL,
        "name" character varying(120) NOT NULL,
        "definition" jsonb NOT NULL,
        "origin" jsonb,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMPTZ,
        CONSTRAINT "PK_collection_views" PRIMARY KEY ("id"),
        CONSTRAINT "FK_collection_views_chatbot" FOREIGN KEY ("chatbot_id")
          REFERENCES "chatbots"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_collection_views_collection" FOREIGN KEY ("collection_id")
          REFERENCES "collections"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_collection_views_key_live"
        ON "collection_views" ("collection_id", "key") WHERE "deleted_at" IS NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_collection_views_chatbot" ON "collection_views" ("chatbot_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "assistant_sentences" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NOT NULL,
        "key" character varying(64) NOT NULL,
        "scope" jsonb NOT NULL,
        "definition" jsonb NOT NULL,
        "hard" boolean NOT NULL,
        "mode" character varying(12) NOT NULL DEFAULT 'live',
        "position" integer NOT NULL DEFAULT 0,
        "on" boolean NOT NULL DEFAULT true,
        "origin" jsonb,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMPTZ,
        CONSTRAINT "PK_assistant_sentences" PRIMARY KEY ("id"),
        CONSTRAINT "FK_assistant_sentences_chatbot" FOREIGN KEY ("chatbot_id")
          REFERENCES "chatbots"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_assistant_sentences_mode" CHECK ("mode" IN ('live', 'log_only'))
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_assistant_sentences_key_live"
        ON "assistant_sentences" ("chatbot_id", "key") WHERE "deleted_at" IS NULL
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sentence_firings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NOT NULL,
        "sentence_id" uuid NOT NULL,
        "subject_kind" character varying(16) NOT NULL,
        "subject_id" character varying(64),
        "occurrence_key" character varying(200) NOT NULL,
        "result" character varying(16) NOT NULL,
        "detail" jsonb,
        "at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sentence_firings" PRIMARY KEY ("id"),
        CONSTRAINT "FK_sentence_firings_sentence" FOREIGN KEY ("sentence_id")
          REFERENCES "assistant_sentences"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_sentence_firings_result"
          CHECK ("result" IN ('fired', 'would_send', 'skipped', 'capped'))
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_sentence_firings_occurrence"
        ON "sentence_firings" ("sentence_id", "occurrence_key")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_sentence_firings_chatbot_at"
        ON "sentence_firings" ("chatbot_id", "at")
    `);

    // Provenance: the list a template install added, unless something already says where it came
    // from. One install adds a key at most once (it skips lists that exist), so the first wins.
    await queryRunner.query(`
      UPDATE "collections" c
         SET "settings" = c."settings" || jsonb_build_object('from', jsonb_build_object(
               'template', i.template_id,
               'version', i.template_version,
               'block', 'table:' || c."key",
               'recorded_by', 'AddBlueprintBlocks1995610000000'))
        FROM (
          SELECT DISTINCT ON (chatbot_id, key) chatbot_id, template_id, template_version, key
            FROM "chatbot_template_installs", jsonb_array_elements_text("added") AS key
           ORDER BY chatbot_id, key, installed_at
        ) i
       WHERE i.chatbot_id = c."chatbot_id" AND i.key = c."key"
         AND c."deleted_at" IS NULL AND NOT (c."settings" ? 'from')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "collections" SET "settings" = "settings" - 'from'
       WHERE "settings"->'from'->>'recorded_by' = 'AddBlueprintBlocks1995610000000'
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "sentence_firings"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "assistant_sentences"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "collection_views"`);
    await queryRunner.query(`
      ALTER TABLE "collection_fields"
        DROP COLUMN IF EXISTS "scale",
        DROP COLUMN IF EXISTS "summary",
        DROP COLUMN IF EXISTS "formula"
    `);
    await queryRunner.query(`
      ALTER TABLE "collections" DROP CONSTRAINT IF EXISTS "CHK_collections_kind"
    `);
    await queryRunner.query(
      `ALTER TABLE "collections" DROP COLUMN IF EXISTS "kind"`,
    );
  }
}
