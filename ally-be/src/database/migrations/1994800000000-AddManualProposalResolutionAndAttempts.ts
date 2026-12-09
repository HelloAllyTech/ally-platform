import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Manual proposals the agent cannot settle now stay open instead of being dismissed.
 *
 * The first daily proposals pass (2026-12-08) dismissed 39 of 69 work items, 31 of them straight after
 * the 8-code-lookup cap, some after reading no file at all, and four after its own edit applying the
 * proposal was refused. Valid proposals for released work were lost with no reason stored and no way
 * to reopen them. Dismissal now needs evidence, and three columns support the change:
 *
 * - `resolution_note`: why the agent dismissed it (basis, reason, the quote or files behind it).
 * - `attempts` / `last_attempt_at`: a proposal the agent worked and left open waits a few days before
 *   the next try, behind the ones it has not tried, so the open queue cannot block itself.
 */
export class AddManualProposalResolutionAndAttempts1994800000000 implements MigrationInterface {
  name = 'AddManualProposalResolutionAndAttempts1994800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "manual_proposals"
         ADD COLUMN "resolution_note" text,
         ADD COLUMN "attempts" integer NOT NULL DEFAULT 0,
         ADD COLUMN "last_attempt_at" timestamptz`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "manual_proposals"
         DROP COLUMN "last_attempt_at",
         DROP COLUMN "attempts",
         DROP COLUMN "resolution_note"`,
    );
  }
}
