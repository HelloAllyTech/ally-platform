import { MigrationInterface, QueryRunner } from 'typeorm';

const KINDS = [
  'passed_to_you',
  'sent_back',
  'answered',
  'reminder',
  'withdrawn',
  'opportunity',
  'leading',
  'choose_leader',
  'mentioned',
  'building',
  'set_aside',
  'plan_left_out',
];
const kindCheck = (kinds: string[]) =>
  `ALTER TABLE "product_hub_notifications" ADD CONSTRAINT "CHK_product_hub_notifications_kind"
     CHECK ("kind" IN (${kinds.map((k) => `'${k}'`).join(', ')}))`;
const DROP_CHECK = `ALTER TABLE "product_hub_notifications" DROP CONSTRAINT IF EXISTS "CHK_product_hub_notifications_kind"`;

/**
 * 12-30 (owner), additive only: when the users, goal, metric or size of an approved PRD change, it
 * goes back to the product owner.
 *
 *  - `product_hub_page_changes`: each change asked for, with the page before and after it. The bet in
 *    force is the newest accepted one, else the page the PRD was approved on;
 *  - an update that tells whoever asked what was decided (`bet_change`).
 */
export class AddProductHubPageChanges1996752000000 implements MigrationInterface {
  name = 'AddProductHubPageChanges1996752000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_page_changes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "opportunityId" uuid NOT NULL REFERENCES "product_hub_opportunities"("id") ON DELETE CASCADE,
        "before" jsonb NOT NULL,
        "page" jsonb NOT NULL,
        "changed" text[] NOT NULL,
        "why" text NOT NULL,
        "status" varchar(10) NOT NULL DEFAULT 'waiting',
        "askedBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "askedAt" timestamptz NOT NULL DEFAULT now(),
        "decidedBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "decidedAt" timestamptz,
        "comment" text,
        CONSTRAINT "PK_product_hub_page_changes" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_page_changes_status"
          CHECK ("status" IN ('waiting', 'accepted', 'rejected', 'withdrawn'))
      )`);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "idx_product_hub_page_changes_opportunity"
        ON "product_hub_page_changes" ("opportunityId", "askedAt")`);
    // One at a time: a second one replaces the first.
    await q.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_page_changes_waiting"
        ON "product_hub_page_changes" ("opportunityId") WHERE "status" = 'waiting'`);
    await q.query(DROP_CHECK);
    await q.query(kindCheck([...KINDS, 'bet_change']));
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `DELETE FROM "product_hub_notifications" WHERE "kind" = 'bet_change'`,
    );
    await q.query(DROP_CHECK);
    await q.query(kindCheck(KINDS));
    await q.query(`DROP TABLE IF EXISTS "product_hub_page_changes"`);
  }
}
