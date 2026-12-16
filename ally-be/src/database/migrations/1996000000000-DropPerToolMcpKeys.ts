import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Retires the four per-tool MCP keys now that the one Ally MCP (`ally_mcp_keys`, `amk_…`,
 * 1995810000000) carries every tool set: `manual_agent_keys` (`pmk_`), `roleplay_lab_agent_keys`
 * (`rlk_`), `blog_author_keys` (`bga_`) and `cl_reader_keys` (`clr_`). Their servers and key
 * routes are gone; the Context Library's own endpoint keeps only the platform service key.
 *
 * Nothing references these tables by foreign key. `manual_proposals.key_id` and the Lab wisdom
 * tables' `written_by_key_id` are plain uuids and stay: old rows keep the retired key's id, new
 * ones record an `amk_` key's.
 *
 * `down` recreates the four tables empty, as their original migrations left them
 * (1988600000000-CreateProductManual, 1995670000000-CreateRoleplayLabRuns plus the `scope` column
 * from 1995731000000-CreateRoleplayLabWisdom, 1985600000000-CreateBlogAuthorKeys,
 * 1981000100000-CreateContextLibraryRetrieval). The keys themselves cannot come back: only their
 * hashes were ever stored.
 */
export class DropPerToolMcpKeys1996000000000 implements MigrationInterface {
  name = 'DropPerToolMcpKeys1996000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'manual_agent_keys',
      'roleplay_lab_agent_keys',
      'blog_author_keys',
      'cl_reader_keys',
    ]) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "manual_agent_keys" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "owner_id" integer NOT NULL,
        "label" varchar(80) NOT NULL,
        "key_hash" varchar(64) NOT NULL,
        "key_prefix" varchar(12) NOT NULL,
        "last_used_at" timestamptz,
        "revoked_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_manual_agent_keys" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_manual_agent_keys_hash" ON "manual_agent_keys" ("key_hash")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_lab_agent_keys" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "owner_id" integer NOT NULL,
        "label" varchar(80) NOT NULL,
        "key_hash" varchar(64) NOT NULL,
        "key_prefix" varchar(12) NOT NULL,
        "last_used_at" timestamptz,
        "revoked_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "scope" varchar(8) NOT NULL DEFAULT 'read',
        CONSTRAINT "PK_roleplay_lab_agent_keys" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_agent_keys_owner" FOREIGN KEY ("owner_id")
          REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_roleplay_lab_agent_keys_scope" CHECK ("scope" IN ('read', 'write'))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_roleplay_lab_agent_keys_hash" ON "roleplay_lab_agent_keys" ("key_hash")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "blog_author_keys" (
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "owner_id" integer NOT NULL,
        "label" character varying(80) NOT NULL,
        "key_hash" character varying(64) NOT NULL,
        "key_prefix" character varying(12) NOT NULL,
        "last_used_at" TIMESTAMP,
        "revoked_at" TIMESTAMP,
        CONSTRAINT "PK_blog_author_keys" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_blog_author_keys_owner" ON "blog_author_keys" ("owner_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_blog_author_keys_hash" ON "blog_author_keys" ("key_hash")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "cl_reader_keys" (
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "owner_id" integer NOT NULL,
        "label" character varying(80) NOT NULL,
        "key_hash" character varying(64) NOT NULL,
        "key_prefix" character varying(12) NOT NULL,
        "last_used_at" TIMESTAMP,
        "revoked_at" TIMESTAMP,
        CONSTRAINT "PK_cl_reader_keys" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_cl_reader_keys_hash" ON "cl_reader_keys" ("key_hash")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_cl_reader_keys_owner" ON "cl_reader_keys" ("owner_id")`,
    );
  }
}
