import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ally MCP admin tools (12-15): an `amk_` key may now carry the `admin` tool set, which reads and
 * changes Ally admin as the key's owner through the same API and guards the dashboard uses.
 *
 * - `admin_write`: the admin tool set may change things, not only read. Off unless ticked.
 * - `expires_at`: set (90 days) for a key that carries the admin tool set; null keeps every
 *   existing key working exactly as before.
 *
 * Additive only. `down` drops both columns.
 */
export class AddAllyMcpAdminAccess1995820000000 implements MigrationInterface {
  name = 'AddAllyMcpAdminAccess1995820000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "ally_mcp_keys" ADD COLUMN IF NOT EXISTS "admin_write" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "ally_mcp_keys" ADD COLUMN IF NOT EXISTS "expires_at" timestamptz`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "ally_mcp_keys" DROP COLUMN IF EXISTS "expires_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "ally_mcp_keys" DROP COLUMN IF EXISTS "admin_write"`,
    );
  }
}
