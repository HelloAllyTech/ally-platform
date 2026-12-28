import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 12-28 (owner), additive only: ideas from the old Roadmap come in as notes. `writtenAt` is when
 * the idea was first written (null: when it was posted), `oldRoadmapCode` the item it was, and
 * `agentTurn` its place in the queue the Hub agent reads old ideas in, a few at a time.
 * `moved*`: a product owner moved it straight to the Roadmap, and the Opportunity that made.
 */
export class AddProductHubNoteOrigin1996700000000 implements MigrationInterface {
  name = 'AddProductHubNoteOrigin1996700000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "product_hub_notes"
        ADD COLUMN IF NOT EXISTS "writtenAt" timestamptz(3) NULL,
        ADD COLUMN IF NOT EXISTS "oldRoadmapCode" varchar(20) NULL,
        ADD COLUMN IF NOT EXISTS "agentTurn" int NULL,
        ADD COLUMN IF NOT EXISTS "movedAt" timestamptz(3) NULL,
        ADD COLUMN IF NOT EXISTS "movedBy" int NULL,
        ADD COLUMN IF NOT EXISTS "movedOpportunityId" uuid NULL`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "product_hub_notes"
        DROP COLUMN IF EXISTS "movedOpportunityId",
        DROP COLUMN IF EXISTS "movedBy",
        DROP COLUMN IF EXISTS "movedAt",
        DROP COLUMN IF EXISTS "agentTurn",
        DROP COLUMN IF EXISTS "oldRoadmapCode",
        DROP COLUMN IF EXISTS "writtenAt"`);
  }
}
