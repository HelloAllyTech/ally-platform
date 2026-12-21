import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Agents v2 AF1 (docs/agents-v2/AF1-LOOP-DESIGN.md §9): the new Copilot's memory.
 *
 * - `copilot_memory_files`: one small markdown file per scope. NOTES.md per bot, BUILDER.md per builder,
 *   ORG.md per organisation (tenant). Exactly one owner column is set, matching the scope.
 * - `copilot_memory_revisions`: every write is a revision, so any write can be undone like a receipt.
 *
 * Nothing reads or writes these tables unless MANAGER_ENABLED is on. No end-user data goes in them:
 * every line passes the masking function before it is saved.
 */
export class AddCopilotMemoryFiles1996460000000 implements MigrationInterface {
  name = 'AddCopilotMemoryFiles1996460000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "copilot_memory_files" (
         "id" uuid NOT NULL DEFAULT gen_random_uuid(),
         "scope" varchar(8) NOT NULL,
         "chatbot_id" uuid,
         "user_id" integer,
         "tenant_id" uuid,
         "name" varchar(32) NOT NULL,
         "body" text NOT NULL DEFAULT '',
         "version" integer NOT NULL DEFAULT 1,
         "updated_by_kind" varchar(16) NOT NULL,
         "updated_by_user" integer,
         "updated_at" timestamptz NOT NULL DEFAULT now(),
         CONSTRAINT "pk_copilot_memory_files" PRIMARY KEY ("id"),
         CONSTRAINT "fk_copilot_memory_files_chatbot" FOREIGN KEY ("chatbot_id")
           REFERENCES "chatbots" ("id") ON DELETE CASCADE,
         CONSTRAINT "fk_copilot_memory_files_user" FOREIGN KEY ("user_id")
           REFERENCES "users" ("id") ON DELETE CASCADE,
         CONSTRAINT "fk_copilot_memory_files_tenant" FOREIGN KEY ("tenant_id")
           REFERENCES "tenants" ("id") ON DELETE CASCADE,
         CONSTRAINT "ck_copilot_memory_files_scope" CHECK (
           ("scope" = 'bot' AND "chatbot_id" IS NOT NULL AND "user_id" IS NULL AND "tenant_id" IS NULL AND "name" = 'NOTES.md')
           OR ("scope" = 'builder' AND "user_id" IS NOT NULL AND "chatbot_id" IS NULL AND "tenant_id" IS NULL AND "name" = 'BUILDER.md')
           OR ("scope" = 'org' AND "tenant_id" IS NOT NULL AND "chatbot_id" IS NULL AND "user_id" IS NULL AND "name" = 'ORG.md')
         ),
         CONSTRAINT "ck_copilot_memory_files_by_kind" CHECK ("updated_by_kind" IN ('copilot','builder','system')),
         CONSTRAINT "ck_copilot_memory_files_size" CHECK (length("body") <= 16384)
       )`,
    );
    // Postgres 14 has no NULLS NOT DISTINCT: one partial unique index per scope.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_copilot_memory_files_bot" ON "copilot_memory_files" ("chatbot_id") WHERE "scope" = 'bot'`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_copilot_memory_files_builder" ON "copilot_memory_files" ("user_id") WHERE "scope" = 'builder'`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_copilot_memory_files_org" ON "copilot_memory_files" ("tenant_id") WHERE "scope" = 'org'`,
    );
    await queryRunner.query(
      `CREATE TABLE "copilot_memory_revisions" (
         "id" uuid NOT NULL DEFAULT gen_random_uuid(),
         "file_id" uuid NOT NULL,
         "version" integer NOT NULL,
         "body" text NOT NULL,
         "reason" text NOT NULL DEFAULT '',
         "at" timestamptz NOT NULL DEFAULT now(),
         "by_kind" varchar(16) NOT NULL,
         "by_user" integer,
         CONSTRAINT "pk_copilot_memory_revisions" PRIMARY KEY ("id"),
         CONSTRAINT "fk_copilot_memory_revisions_file" FOREIGN KEY ("file_id")
           REFERENCES "copilot_memory_files" ("id") ON DELETE CASCADE,
         CONSTRAINT "uq_copilot_memory_revisions_version" UNIQUE ("file_id", "version"),
         CONSTRAINT "ck_copilot_memory_revisions_by_kind" CHECK ("by_kind" IN ('copilot','builder','system'))
       )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "copilot_memory_revisions"`);
    await queryRunner.query(`DROP TABLE "copilot_memory_files"`);
  }
}
