import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH5 §2a, §2d: the shelf. Ally official parts (staff only, a clinician's sign-off for parts from
 * a safety-pack template) and each account's own parts, their versions, which bot took which
 * version ("Update available"), and builders' suggestions to Ally. A part's body is the stripped
 * fixed form (`shelf/part-format.ts`): structure, wording, rules and tests, never rows, contacts or
 * secrets. Nothing reads these tables while `MESH_SHELF_ENABLED` is off.
 */
export class MeshShelf1996210000000 implements MigrationInterface {
  name = 'MeshShelf1996210000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "shelf_parts" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "scope" varchar(12) NOT NULL CHECK ("scope" IN ('official', 'account')),
        "owner_user_id" int NULL,
        "kind" varchar(16) NOT NULL
          CHECK ("kind" IN ('list', 'steps', 'rule', 'exact_answers', 'helper')),
        "key" varchar(120) NOT NULL,
        "title" varchar(80) NOT NULL,
        "description" varchar(300) NOT NULL DEFAULT '',
        "languages" text[] NOT NULL DEFAULT '{}',
        "status" varchar(16) NOT NULL
          CHECK ("status" IN ('draft', 'awaiting_review', 'published', 'retired')),
        "needs_clinician" boolean NOT NULL DEFAULT false,
        "clinician_signed_by" int NULL,
        "clinician_signed_name" varchar(120) NULL,
        "clinician_signed_at" timestamptz NULL,
        "source" jsonb NULL,
        "current_version" int NOT NULL DEFAULT 1,
        "created_by" int NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "chk_shelf_parts_owner" CHECK (
          ("scope" = 'official' AND "owner_user_id" IS NULL)
          OR ("scope" = 'account' AND "owner_user_id" IS NOT NULL)
        )
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_shelf_parts_official_key" ON "shelf_parts" ("key") WHERE "scope" = 'official'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_shelf_parts_owner" ON "shelf_parts" ("owner_user_id") WHERE "scope" = 'account'`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "shelf_part_versions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "part_id" uuid NOT NULL REFERENCES "shelf_parts"("id") ON DELETE CASCADE,
        "version" int NOT NULL,
        "body" jsonb NOT NULL,
        "changes" varchar(300) NULL,
        "tested_at" timestamptz NULL,
        "created_by" int NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_shelf_part_versions" UNIQUE ("part_id", "version")
      )`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "shelf_part_uses" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "chatbot_id" uuid NOT NULL,
        "part_id" uuid NOT NULL REFERENCES "shelf_parts"("id") ON DELETE CASCADE,
        "version" int NOT NULL,
        "status" varchar(12) NOT NULL CHECK ("status" IN ('waiting', 'live', 'removed')),
        "added_by" int NULL,
        "added_at" timestamptz NOT NULL DEFAULT now(),
        "live_at" timestamptz NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_shelf_part_uses_bot" ON "shelf_part_uses" ("chatbot_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_shelf_part_uses_part" ON "shelf_part_uses" ("part_id")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "shelf_suggestions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "part_id" uuid NOT NULL REFERENCES "shelf_parts"("id") ON DELETE CASCADE,
        "version" int NOT NULL,
        "body" jsonb NOT NULL,
        "status" varchar(12) NOT NULL CHECK ("status" IN ('waiting', 'accepted', 'declined')),
        "note" varchar(500) NULL,
        "official_part_id" uuid NULL REFERENCES "shelf_parts"("id") ON DELETE SET NULL,
        "suggested_by" int NOT NULL,
        "suggested_at" timestamptz NOT NULL DEFAULT now(),
        "decided_by" int NULL,
        "decided_at" timestamptz NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_shelf_suggestions_status" ON "shelf_suggestions" ("status", "suggested_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "shelf_suggestions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "shelf_part_uses"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "shelf_part_versions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "shelf_parts"`);
  }
}
