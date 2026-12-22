import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub notes (12-22, owner): an author may withdraw a note only until the Opportunity
 * generator has read it. `readByAgentAt` is stamped when a generator run's input included the
 * note; from then on the note cannot be withdrawn. Null = not read yet (every existing note, so
 * each stays withdrawable until its first run). Additive: one nullable column, no backfill.
 * `down` drops the column.
 */
export class AddProductHubNoteReadByAgentAt1996510000000 implements MigrationInterface {
  name = 'AddProductHubNoteReadByAgentAt1996510000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_notes" ADD COLUMN IF NOT EXISTS "readByAgentAt" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_notes" DROP COLUMN IF EXISTS "readByAgentAt"`,
    );
  }
}
