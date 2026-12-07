import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MD1: the care-team assistant's safety pack, `care_team_internal`, joins the packs a bot or a
 * draft may have. Only the two CHECK constraints change; no row is touched. Hand-written SQL.
 */
// The value lists are written out, not built: `check-constraints-cover-enums.spec.ts` reads them.

export class CareTeamSafetyPack1994410000000 implements MigrationInterface {
  name = 'CareTeamSafetyPack1994410000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "bot_drafts" DROP CONSTRAINT IF EXISTS "CHK_bot_drafts_safety_pack"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bot_drafts" ADD CONSTRAINT "CHK_bot_drafts_safety_pack" CHECK ("safety_pack" IS NULL OR "safety_pack" IN ('mental_health', 'medical', 'pharmacy', 'minors', 'legal_financial', 'standard', 'care_team_internal'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP CONSTRAINT IF EXISTS "CHK_chatbots_safety_pack"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" ADD CONSTRAINT "CHK_chatbots_safety_pack" CHECK ("safety_pack" IS NULL OR "safety_pack" IN ('mental_health', 'medical', 'pharmacy', 'minors', 'legal_financial', 'standard', 'care_team_internal'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP CONSTRAINT IF EXISTS "CHK_chatbots_safety_pack"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" ADD CONSTRAINT "CHK_chatbots_safety_pack" CHECK ("safety_pack" IS NULL OR "safety_pack" IN ('mental_health', 'medical', 'pharmacy', 'minors', 'legal_financial', 'standard'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "bot_drafts" DROP CONSTRAINT IF EXISTS "CHK_bot_drafts_safety_pack"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bot_drafts" ADD CONSTRAINT "CHK_bot_drafts_safety_pack" CHECK ("safety_pack" IS NULL OR "safety_pack" IN ('mental_health', 'medical', 'pharmacy', 'minors', 'legal_financial', 'standard'))`,
    );
  }
}
