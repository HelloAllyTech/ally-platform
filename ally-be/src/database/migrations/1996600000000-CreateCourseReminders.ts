import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Course reminders (OPP-1055). An org admin turns reminders on for a course their organisation
 * has, with an optional due date; learners who started it and haven't finished get a reminder
 * every two days, and can turn them off for that course.
 *
 * Settings live in their own table, not on `track_tenants`: `syncGlobalTenants` deletes and
 * re-inserts those rows, which would wipe an admin's choice.
 */
export class CreateCourseReminders1996600000000 implements MigrationInterface {
  name = 'CreateCourseReminders1996600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "course_reminder_settings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenantId" uuid NOT NULL,
        "trackId" uuid NOT NULL,
        "enabled" boolean NOT NULL DEFAULT false,
        "dueAt" TIMESTAMP WITH TIME ZONE,
        "updatedBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_course_reminder_settings" PRIMARY KEY ("id")
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_course_reminder_settings_tenant_track" ON "course_reminder_settings" ("tenantId", "trackId")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "course_reminder_opt_outs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "userId" integer NOT NULL,
        "trackId" uuid NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_course_reminder_opt_outs" PRIMARY KEY ("id")
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_course_reminder_opt_outs_user_track" ON "course_reminder_opt_outs" ("userId", "trackId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "course_reminder_opt_outs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "course_reminder_settings"`);
  }
}
