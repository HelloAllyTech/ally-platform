import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * SV3-35 (E-35): which channel a model call served (bot_page, bubble, whatsapp, owner, other).
 * `job` names the router job, and the engine's jobs are named `whatsapp-*` for every channel, so a
 * web chat's calls read as WhatsApp's. Nullable with no default: adding it rewrites nothing, and
 * rows before it stay null.
 */
export class AddModelCallChannel1996735000000 implements MigrationInterface {
  name = 'AddModelCallChannel1996735000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "model_calls" ADD COLUMN IF NOT EXISTS "channel" varchar(16) NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "model_calls" DROP COLUMN IF EXISTS "channel"`,
    );
  }
}
