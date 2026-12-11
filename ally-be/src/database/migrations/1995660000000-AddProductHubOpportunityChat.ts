import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub revamp R9: an Opportunity's chat, reopened. Each row is one message from a person and
 * the Hub's reply to it: an answer (the Hub agent, answer mode), or, when the message changes what
 * a PRD section says and the person may edit the PRD, one line and a suggested edit. The edit
 * itself waits on the PRD's latest version as that section's proposal; `suggestion` keeps what was
 * suggested so the chat can show it after it was taken or not.
 *
 * Additive only: one new Hub table. No data changes, and no old Roadmap table is touched. `down`
 * drops the table.
 */
export class AddProductHubOpportunityChat1995660000000 implements MigrationInterface {
  name = 'AddProductHubOpportunityChat1995660000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_opportunity_chat" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "code" varchar(20) NOT NULL,
        "userId" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "body" varchar(4000) NOT NULL,
        "status" varchar(10) NOT NULL DEFAULT 'working',
        "answer" varchar(4000),
        "citations" jsonb,
        "suggestion" jsonb,
        "runId" uuid,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_opportunity_chat" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_opportunity_chat_status"
          CHECK ("status" IN ('working', 'answered', 'failed'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_opportunity_chat_code" ON "product_hub_opportunity_chat" ("code", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_opportunity_chat"`,
    );
  }
}
