import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub HP10: ideas only. Every capture is an idea with a state (Not started, In interview,
 * Opportunity, Closed). Additive: adds `state`, fills it from the old columns (a note or a `new`
 * idea → Not started; an idea ready for interview → In interview; an archived row → Closed) and
 * leaves `kind` and `status` as they are. Code stops writing them; a later cleanup drops them.
 * Old Roadmap runs may now store the `closed` and `not_started` landings and skip reasons; stored
 * `note` rows stay and are read under the new names.
 */
export class AddProductHubIdeaStates1994612000000 implements MigrationInterface {
  name = 'AddProductHubIdeaStates1994612000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas"
         ADD COLUMN IF NOT EXISTS "state" varchar(20) NOT NULL DEFAULT 'not_started'`,
    );
    await queryRunner.query(
      `UPDATE "product_hub_ideas" SET "state" = CASE
         WHEN "archivedAt" IS NOT NULL THEN 'closed'
         WHEN "kind" = 'idea' AND "status" = 'ready_for_interview' THEN 'in_interview'
         ELSE 'not_started' END`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas" DROP CONSTRAINT IF EXISTS "CHK_product_hub_ideas_state"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas" ADD CONSTRAINT "CHK_product_hub_ideas_state"
         CHECK ("state" IN ('not_started', 'in_interview', 'opportunity', 'closed'))`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_ideas_owner_state"
         ON "product_hub_ideas" ("ownerUserId", "state", "createdAt")`,
    );

    await this.setLandingChecks(queryRunner, [
      'note',
      'closed',
      'not_started',
      'opportunity',
      'idea',
    ]);
    await this.setSkipCheck(queryRunner, [
      'note',
      'closed',
      'not_started',
      'built',
      'end_person_text',
      'not_reached',
      'grading_failed',
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The old CHECKs know only `note`: new landings and skip reasons go back to it.
    await queryRunner.query(
      `UPDATE "product_hub_assessment_items" SET "landing" = 'note'
        WHERE "landing" IN ('closed', 'not_started')`,
    );
    await queryRunner.query(
      `UPDATE "product_hub_assessment_items" SET "overrideLanding" = 'note'
        WHERE "overrideLanding" IN ('closed', 'not_started')`,
    );
    await queryRunner.query(
      `UPDATE "product_hub_assessment_items" SET "skipReason" = 'note'
        WHERE "skipReason" IN ('closed', 'not_started')`,
    );
    await this.setSkipCheck(queryRunner, [
      'note',
      'built',
      'end_person_text',
      'not_reached',
      'grading_failed',
    ]);
    await this.setLandingChecks(queryRunner, ['note', 'opportunity', 'idea']);

    // What `state` learned since up goes back into the old columns before it is dropped.
    await queryRunner.query(
      `UPDATE "product_hub_ideas" SET "kind" = 'idea', "status" = 'ready_for_interview'
        WHERE "state" IN ('in_interview', 'opportunity')`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_product_hub_ideas_owner_state"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas" DROP CONSTRAINT IF EXISTS "CHK_product_hub_ideas_state"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_ideas" DROP COLUMN IF EXISTS "state"`,
    );
  }

  private async setLandingChecks(q: QueryRunner, landings: string[]) {
    const list = landings.map((l) => `'${l}'`).join(', ');
    await q.query(
      `ALTER TABLE "product_hub_assessment_items" DROP CONSTRAINT IF EXISTS "CHK_product_hub_assessment_items_landing"`,
    );
    await q.query(
      `ALTER TABLE "product_hub_assessment_items" ADD CONSTRAINT "CHK_product_hub_assessment_items_landing"
         CHECK ("landing" IN (${list}))`,
    );
    await q.query(
      `ALTER TABLE "product_hub_assessment_items" DROP CONSTRAINT IF EXISTS "CHK_product_hub_assessment_items_override"`,
    );
    await q.query(
      `ALTER TABLE "product_hub_assessment_items" ADD CONSTRAINT "CHK_product_hub_assessment_items_override"
         CHECK ("overrideLanding" IS NULL OR "overrideLanding" IN (${list}))`,
    );
  }

  private async setSkipCheck(q: QueryRunner, reasons: string[]) {
    const list = reasons.map((r) => `'${r}'`).join(', ');
    await q.query(
      `ALTER TABLE "product_hub_assessment_items" DROP CONSTRAINT IF EXISTS "CHK_product_hub_assessment_items_skip"`,
    );
    await q.query(
      `ALTER TABLE "product_hub_assessment_items" ADD CONSTRAINT "CHK_product_hub_assessment_items_skip"
         CHECK ("skipReason" IS NULL OR "skipReason" IN (${list}))`,
    );
  }
}
