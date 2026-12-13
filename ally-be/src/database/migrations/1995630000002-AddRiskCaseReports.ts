import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * RX1 A5: "this safety reply was wrong", filed by a team member from the Inbox, so every real
 * miss becomes a labelled case for the risk set. The report holds ids, never message text: the
 * text stays in `chatbot_messages` under its retention, and the report goes when its reply does.
 * `down` drops only what `up` added.
 */
export class AddRiskCaseReports1995630000002 implements MigrationInterface {
  name = 'AddRiskCaseReports1995630000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "risk_case_reports" (
         "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
         "chatbot_id" uuid NOT NULL,
         "conversation_id" uuid NOT NULL,
         "message_id" uuid NOT NULL,
         "answered_message_id" uuid,
         "reported_by" integer NOT NULL,
         "reason" varchar(24) NOT NULL,
         "note" varchar(500),
         "family" varchar(24),
         "handled_by" varchar(24),
         "status" varchar(16) NOT NULL DEFAULT 'open',
         "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
         CONSTRAINT "PK_risk_case_reports" PRIMARY KEY ("id"),
         CONSTRAINT "FK_risk_case_reports_message" FOREIGN KEY ("message_id")
           REFERENCES "chatbot_messages"("id") ON DELETE CASCADE,
         CONSTRAINT "UQ_risk_case_reports_message_user" UNIQUE ("message_id", "reported_by")
       )`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_risk_case_reports_status"
         ON "risk_case_reports" ("status", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_risk_case_reports_status"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "risk_case_reports"`);
  }
}
