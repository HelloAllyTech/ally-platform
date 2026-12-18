import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A partial index over AGENT_DISPATCHED rows of `scenario_session_lifecycle_events`, by time, for
 * the agent-join alert (`AgentJoinAlertService`), which every two minutes counts the sessions
 * dispatched in the last few minutes. The only index so far leads with `scenarioSessionId`, so a
 * time-window read had to scan the whole table. Partial, so it holds one row per dispatch only.
 *
 * Plain CREATE INDEX, not CONCURRENTLY: TypeORM runs each migration inside a transaction, and
 * CONCURRENTLY cannot run in one. The table is append-only and small per row, so the write lock is
 * brief.
 */
export class AddLifecycleDispatchedIndex1996130000000 implements MigrationInterface {
  name = 'AddLifecycleDispatchedIndex1996130000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_ssle_dispatched_occurred" ON "scenario_session_lifecycle_events" ("occurredAt", "scenarioSessionId") WHERE "type" = 'AGENT_DISPATCHED'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_ssle_dispatched_occurred"`,
    );
  }
}
