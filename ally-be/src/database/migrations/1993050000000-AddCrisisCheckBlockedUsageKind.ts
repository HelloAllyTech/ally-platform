import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Renumbered from 1992900000000, which RoadmapPairVoting (#468) took first; rerunning it is harmless
 * (it only drops and re-adds the same CHECK).
 *
 * FX2 M2: the crisis classifier now runs on blocked turns (a limit, empty credits, a suspended
 * account, a paused assistant, a sender not on the list). Its usage is recorded as its own kind,
 * `crisis_check_blocked`, so Costs shows it separately. Only the CHECK constraint changes.
 */
export class AddCrisisCheckBlockedUsageKind1993050000000 implements MigrationInterface {
  name = 'AddCrisisCheckBlockedUsageKind1993050000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "usage_events" DROP CONSTRAINT IF EXISTS "CHK_usage_events_kind"`,
    );
    // Written out in full: `check-constraints-cover-enums.spec.ts` reads this SQL as text.
    await queryRunner.query(`
      ALTER TABLE "usage_events" ADD CONSTRAINT "CHK_usage_events_kind" CHECK ("kind" IN ('customer_reply','crisis_check','crisis_check_blocked','memory_check','summary','setup','site_reading','indexing','checkup','judge','change_by_chat','try_it','instructions','whatsapp','other','template_index','pack_suite'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Rows of the new kind would break the old constraint: fold them into crisis_check first.
    await queryRunner.query(
      `UPDATE "usage_events" SET "kind" = 'crisis_check' WHERE "kind" = 'crisis_check_blocked'`,
    );
    await queryRunner.query(
      `ALTER TABLE "usage_events" DROP CONSTRAINT IF EXISTS "CHK_usage_events_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "usage_events" ADD CONSTRAINT "CHK_usage_events_kind" CHECK ("kind" IN ('customer_reply','crisis_check','memory_check','summary','setup','site_reading','indexing','checkup','judge','change_by_chat','try_it','instructions','whatsapp','other','template_index','pack_suite'))
    `);
  }
}
