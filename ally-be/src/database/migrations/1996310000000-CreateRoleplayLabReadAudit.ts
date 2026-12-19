import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Roleplay Lab's read audit: one row each time a run's saved conversation is read, by an
 * agent through the Ally MCP or by staff in the admin dashboard (who, when, which runs).
 * Append-only, holds run references and counts only, never the conversation. Staff-only,
 * platform-wide (the Lab is not multi-tenant).
 */
export class CreateRoleplayLabReadAudit1996310000000 implements MigrationInterface {
  name = 'CreateRoleplayLabReadAudit1996310000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "roleplay_lab_read_audit" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "via" varchar(8) NOT NULL,
        "user_id" integer,
        "key_id" varchar(64),
        "tool" varchar(40) NOT NULL,
        "run_refs" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roleplay_lab_read_audit" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_roleplay_lab_read_audit_via" CHECK ("via" IN ('mcp', 'admin'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_roleplay_lab_read_audit_created" ON "roleplay_lab_read_audit" ("created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "roleplay_lab_read_audit"`);
  }
}
