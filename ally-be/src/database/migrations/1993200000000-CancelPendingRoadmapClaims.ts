import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roadmap: claiming was removed (2026-12-03). A card or draft changes hands only when its holder
 * hands it over, so a claim still waiting for the holder's answer can never be accepted. Cancel
 * them, which also frees the one-pending-request-per-subject slot. Data only; down is a no-op
 * because a cancelled claim cannot be told from one cancelled by its asker.
 */
export class CancelPendingRoadmapClaims1993200000000 implements MigrationInterface {
  name = 'CancelPendingRoadmapClaims1993200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "roadmap_transfers"
          SET "status" = 'cancelled', "decidedAt" = now()
        WHERE "kind" = 'claim' AND "status" = 'pending'`,
    );
  }

  public async down(): Promise<void> {
    // Nothing to restore.
  }
}
