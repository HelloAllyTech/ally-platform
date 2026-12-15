import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The one Ally MCP (12-15): `ally_mcp_keys`, personal `amk_…` keys that reach every tool set
 * ally-be serves to coding agents (Context Library, Product Manual, Roleplay Lab, Blog) through
 * one server, instead of one server and key each.
 *
 * Additive only: a new table, nothing else touched; the four existing key tables and servers keep
 * working. `toolsets` is validated in code, not by CHECK, so adding a tool set needs no migration
 * (an unknown value grants nothing). `down` drops the table.
 */
export class CreateAllyMcpKeys1995810000000 implements MigrationInterface {
  name = 'CreateAllyMcpKeys1995810000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ally_mcp_keys" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "owner_id" integer NOT NULL,
        "label" varchar(80) NOT NULL,
        "key_hash" varchar(64) NOT NULL,
        "key_prefix" varchar(12) NOT NULL,
        "toolsets" text[] NOT NULL,
        "lab_write" boolean NOT NULL DEFAULT false,
        "last_used_at" timestamptz,
        "revoked_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ally_mcp_keys" PRIMARY KEY ("id"),
        CONSTRAINT "FK_ally_mcp_keys_owner" FOREIGN KEY ("owner_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_ally_mcp_keys_hash" ON "ally_mcp_keys" ("key_hash")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_ally_mcp_keys_owner" ON "ally_mcp_keys" ("owner_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "ally_mcp_keys"`);
  }
}
