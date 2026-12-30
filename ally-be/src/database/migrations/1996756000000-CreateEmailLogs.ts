import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The email log and its history. Admins who can already open Logs (raw
 * application logs, which name the same recipients) get the screen; everyone
 * else is granted it in Admin User Management.
 */
export class CreateEmailLogs1996756000000 implements MigrationInterface {
  name = 'CreateEmailLogs1996756000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE "email_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "messageId" character varying(255),
        "recipient" character varying(320) NOT NULL,
        "recipientMasked" boolean NOT NULL DEFAULT false,
        "recipientKey" character(64),
        "subject" character varying(500),
        "purpose" character varying(100) NOT NULL,
        "status" character varying(20) NOT NULL,
        "statusRank" smallint NOT NULL,
        "statusAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "reasonCode" character varying(40),
        "detail" text,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_email_logs" PRIMARY KEY ("id")
      )
    `);
    await q.query(
      `CREATE INDEX "IDX_email_logs_created_at" ON "email_logs" ("createdAt")`,
    );
    await q.query(
      `CREATE INDEX "IDX_email_logs_message_id" ON "email_logs" ("messageId")`,
    );
    await q.query(`
      CREATE TABLE "email_log_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "emailLogId" uuid NOT NULL,
        "status" character varying(20) NOT NULL,
        "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "reasonCode" character varying(40),
        "detail" text,
        CONSTRAINT "PK_email_log_events" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_email_log_events" UNIQUE ("emailLogId", "status", "occurredAt"),
        CONSTRAINT "FK_email_log_events_log" FOREIGN KEY ("emailLogId")
          REFERENCES "email_logs"("id") ON DELETE CASCADE
      )
    `);
    await q.query(`
      INSERT INTO "admin_feature_toggles" ("userId", "featureKey", "enabled")
      SELECT "userId", 'email_logs', true
      FROM "admin_feature_toggles"
      WHERE "featureKey" = 'logs' AND "enabled" = true
      ON CONFLICT ("userId", "featureKey") DO NOTHING
    `);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `DELETE FROM "admin_feature_toggles" WHERE "featureKey" = 'email_logs'`,
    );
    await q.query(`DROP TABLE "email_log_events"`);
    await q.query(`DROP TABLE "email_logs"`);
  }
}
