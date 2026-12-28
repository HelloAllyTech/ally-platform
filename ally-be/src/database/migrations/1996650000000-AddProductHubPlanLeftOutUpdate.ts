import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 12-25: a saved plan the Hub could not copy in tells its author, or a product owner, once
 * (`plan_left_out`). Only the CHECK on `product_hub_notifications.kind` widens.
 */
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
];

const check = (kinds: string[]) => `
  ALTER TABLE "product_hub_notifications"
    DROP CONSTRAINT IF EXISTS "CHK_product_hub_notifications_kind",
    ADD CONSTRAINT "CHK_product_hub_notifications_kind"
      CHECK ("kind" IN (${kinds.map((k) => `'${k}'`).join(', ')}))`;

export class AddProductHubPlanLeftOutUpdate1996650000000 implements MigrationInterface {
  name = 'AddProductHubPlanLeftOutUpdate1996650000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(check([...KINDS, 'plan_left_out']));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "product_hub_notifications" WHERE "kind" = 'plan_left_out'`,
    );
    await queryRunner.query(check(KINDS));
  }
}
