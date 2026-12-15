import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `debrief_session_inputs`: what a session's source sends the debrief, for a session played
 * somewhere that keeps its own transcript (a Roleplay Lab call). One row per session, tenant-scoped,
 * deleted with its session. `tenant_id` is varchar, as `scenario_sessions.tenant_id`
 * (BaseEntity), so the tenant join needs no cast. The debrief's context and transcript read it when it exists.
 *
 * Hand-written SQL. Additive.
 */
export class CreateDebriefSessionInputs1995815000000 implements MigrationInterface {
  name = 'CreateDebriefSessionInputs1995815000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "debrief_session_inputs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "tenant_id" character varying NOT NULL,
        "scenarioSessionId" uuid NOT NULL,
        "source" character varying(40) NOT NULL,
        "input" jsonb NOT NULL,
        "learnerTurns" integer NOT NULL DEFAULT 0,
        "learnerWords" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_debrief_session_inputs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_debrief_session_inputs_session" FOREIGN KEY ("scenarioSessionId")
          REFERENCES "scenario_sessions" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "debrief_session_inputs_session_uq"
        ON "debrief_session_inputs" ("scenarioSessionId")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "debrief_session_inputs_tenant_idx"
        ON "debrief_session_inputs" ("tenant_id", "createdAt")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "debrief_session_inputs"`);
  }
}
