import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Learner-integrity reports — the live monitor's read on whether a learner may be
 * relaying another AI's words during a roleplay (ally-ai-learn `integrity_report`
 * message). Flag-for-review only: admins read it in the roleplay session log; nothing
 * about the learner's session, score or certificate depends on it.
 *
 * One row per session, not an append-only log
 * -------------------------------------------
 * The agent sends at most two reports per session — a mid-call one the first time the
 * session reaches `flagged` (so a crashed worker still leaves evidence) and a final one
 * at the end — and each carries the session's WORST moment, so the latest report
 * supersedes the earlier. `seq` (agent-assigned, rising) is the ordering key: an SQS
 * redelivery or a late older message must never overwrite a newer one, which is why
 * the write is an upsert guarded by `seq`.
 *
 * `signals` is the monitor's own plain-language reasons (`{name, strength, points,
 * detail}`), stored as jsonb because they are read whole and never queried into.
 * `level`/`score` are columns because the list filters and sorts on them.
 *
 * No backfill and none possible: only sessions run after this ships are monitored.
 */
export class CreateScenarioSessionIntegrity1996460000000 implements MigrationInterface {
  name = 'CreateScenarioSessionIntegrity1996460000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "scenario_session_integrity" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "tenant_id" character varying NOT NULL,
        "scenarioSessionId" uuid NOT NULL,
        "level" character varying NOT NULL,
        "score" numeric(5,1) NOT NULL,
        "signals" jsonb NOT NULL DEFAULT '[]',
        "learnerTurns" integer NOT NULL DEFAULT 0,
        "longReplies" integer NOT NULL DEFAULT 0,
        "latencySamples" integer NOT NULL DEFAULT 0,
        "latencyMedianS" numeric(6,2),
        "latencyCv" numeric(6,3),
        "final" boolean NOT NULL DEFAULT false,
        "seq" integer NOT NULL,
        "language" character varying,
        "env" character varying,
        CONSTRAINT "PK_scenario_session_integrity" PRIMARY KEY ("id")
      )
    `);

    // One row per session; also the upsert's conflict target.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "scenario_session_integrity_session_idx"
        ON "scenario_session_integrity" ("scenarioSessionId")
    `);

    // The admin list filters on level and sorts the flagged ones by score.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "scenario_session_integrity_level_score_idx"
        ON "scenario_session_integrity" ("level", "score" DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "scenario_session_integrity"`,
    );
  }
}
