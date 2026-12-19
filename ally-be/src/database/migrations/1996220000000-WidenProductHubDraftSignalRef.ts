import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 12-18: a draft's packed signal is cited as `sig:` + its source ref, which runs past 60
 * characters for an answer to a draft question (`sig:draft_answer:<draft>:<question>`), so the
 * gate dropped every draft citing one. Widening a varchar keeps every row as it is.
 */
export class WidenProductHubDraftSignalRef1996220000000 implements MigrationInterface {
  name = 'WidenProductHubDraftSignalRef1996220000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_draft_signals" ALTER COLUMN "ref" TYPE varchar(700)`,
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Narrowing back would fail on any longer ref; leave it wide.
  }
}
