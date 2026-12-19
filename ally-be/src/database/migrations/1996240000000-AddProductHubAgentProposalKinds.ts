import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Piece 10 (12-18): two more kinds of Hub agent proposal record, additive. `lane_silent`: a
 * strategy lane with nothing accepted for Settings' weeks, reported to the Strategy Agent's owner
 * once a window. `learning`: one row a learning pass, so the monthly tuning knows when it last ran
 * and on how many decisions.
 */
export class AddProductHubAgentProposalKinds1996240000000 implements MigrationInterface {
  name = 'AddProductHubAgentProposalKinds1996240000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_agent_proposals" DROP CONSTRAINT IF EXISTS "CHK_product_hub_agent_proposals_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "product_hub_agent_proposals" ADD CONSTRAINT "CHK_product_hub_agent_proposals_kind"
        CHECK ("kind" IN ('bar', 'source_weight', 'theme_bucket', 'strategy', 'lane_silent',
                          'learning'))`);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Narrowing back would fail on rows that use the new kinds; leave it wide.
  }
}
