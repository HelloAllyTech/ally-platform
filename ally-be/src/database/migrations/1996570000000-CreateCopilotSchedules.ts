import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Agents v2 AF3-R (reports), additive only:
 * - `copilot_schedules`: a builder's scheduled report ("every Monday, how my bots did") or watch
 *   ("tell me when the health camp is full"), posted into their own Copilot thread only. A watch's
 *   condition is checked by code (`watch`, `lastSeen`); `once` stops it after it fires.
 * - `copilot_schedule_runs`: one row per due run. `UNIQUE ("scheduleId", "dueAt")` makes a second
 *   backend's run of the same due time fail to insert, besides the advisory lock it takes first.
 */
export class CreateCopilotSchedules1996570000000 implements MigrationInterface {
  name = 'CreateCopilotSchedules1996570000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "copilot_schedules" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "chatbotId" uuid NOT NULL REFERENCES "chatbots"("id") ON DELETE CASCADE,
        "sessionId" uuid NOT NULL REFERENCES "assistant_copilot_sessions"("id") ON DELETE CASCADE,
        "userId" int NOT NULL,
        "kind" varchar(12) NOT NULL CONSTRAINT "CHK_copilot_schedules_kind"
          CHECK ("kind" IN ('report', 'watch')),
        "what" varchar(32) NOT NULL,
        "watch" jsonb,
        "frequency" varchar(12) NOT NULL,
        "time" varchar(5),
        "weekday" smallint CHECK ("weekday" BETWEEN 0 AND 6),
        "monthDay" smallint CHECK ("monthDay" BETWEEN 1 AND 28),
        "enabled" boolean NOT NULL DEFAULT true,
        "once" boolean NOT NULL DEFAULT false,
        "nextRunAt" timestamptz,
        "lastRunAt" timestamptz,
        "lastSeen" jsonb,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "stoppedAt" timestamptz
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_copilot_schedules_due"
         ON "copilot_schedules" ("nextRunAt") WHERE "enabled"`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_copilot_schedules_session"
         ON "copilot_schedules" ("sessionId")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "copilot_schedule_runs" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "scheduleId" uuid NOT NULL REFERENCES "copilot_schedules"("id") ON DELETE CASCADE,
        "dueAt" timestamptz NOT NULL,
        "startedAt" timestamptz NOT NULL DEFAULT now(),
        "finishedAt" timestamptz,
        "outcome" varchar(12) CONSTRAINT "CHK_copilot_schedule_runs_outcome"
          CHECK ("outcome" IN ('posted', 'nothing', 'fired', 'quiet', 'failed')),
        "messageId" uuid,
        "numbers" jsonb,
        "error" text,
        "runner" varchar(64),
        CONSTRAINT "uq_copilot_schedule_runs_due" UNIQUE ("scheduleId", "dueAt")
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "copilot_schedule_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "copilot_schedules"`);
  }
}
