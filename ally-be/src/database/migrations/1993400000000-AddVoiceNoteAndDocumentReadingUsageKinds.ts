import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * FX2 M23: two usage kinds. `voice_note`: a WhatsApp voice note's transcription (Sarvam, or
 * Whisper as the fallback), which was recorded nowhere. `document_reading`: details read from an
 * uploaded document in setup, which was recorded as `site_reading`. Only the CHECK changes.
 */
export class AddVoiceNoteAndDocumentReadingUsageKinds1993400000000 implements MigrationInterface {
  name = 'AddVoiceNoteAndDocumentReadingUsageKinds1993400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "usage_events" DROP CONSTRAINT IF EXISTS "CHK_usage_events_kind"`,
    );
    // Written out in full: `check-constraints-cover-enums.spec.ts` reads this SQL as text.
    await queryRunner.query(`
      ALTER TABLE "usage_events" ADD CONSTRAINT "CHK_usage_events_kind" CHECK ("kind" IN ('customer_reply','crisis_check','crisis_check_blocked','memory_check','summary','setup','site_reading','document_reading','indexing','checkup','judge','change_by_chat','try_it','instructions','voice_note','whatsapp','other','template_index','pack_suite'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Rows of the new kinds would break the old constraint: fold them into their old homes first.
    await queryRunner.query(
      `UPDATE "usage_events" SET "kind" = 'site_reading' WHERE "kind" = 'document_reading'`,
    );
    await queryRunner.query(
      `UPDATE "usage_events" SET "kind" = 'customer_reply' WHERE "kind" = 'voice_note'`,
    );
    await queryRunner.query(
      `ALTER TABLE "usage_events" DROP CONSTRAINT IF EXISTS "CHK_usage_events_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "usage_events" ADD CONSTRAINT "CHK_usage_events_kind" CHECK ("kind" IN ('customer_reply','crisis_check','crisis_check_blocked','memory_check','summary','setup','site_reading','indexing','checkup','judge','change_by_chat','try_it','instructions','whatsapp','other','template_index','pack_suite'))
    `);
  }
}
