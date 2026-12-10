import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 10c, the Hub agent's front door:
 *
 *  - `product_hub_events`: the event inbox. One row per thing that happened in the Hub, written in
 *    the same transaction as the write it records. A record only: no rule reads it.
 *  - `product_hub_classifier_decisions`: every classifier decision (input hash, label, confidence,
 *    model) and what the person did next (undo, switch, nothing).
 *  - `product_hub_agent_runs`: one Hub agent run (an answer or a request) for one asker.
 *  - `product_hub_agent_actions`: what a request run did, as the asker, and whether it was undone.
 *
 * Additive only: four new tables whose FKs point at `users` and Hub tables. No existing table,
 * column, constraint or row changes. `down` drops the four tables.
 */
export class CreateProductHubFrontDoor1994930000000 implements MigrationInterface {
  name = 'CreateProductHubFrontDoor1994930000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "product_hub_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "ideaId" uuid REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "opportunityId" uuid REFERENCES "product_hub_opportunities"("id") ON DELETE CASCADE,
        "kind" varchar(40) NOT NULL,
        "actorKind" varchar(10) NOT NULL,
        "actorUserId" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_events" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_events_actor" CHECK ("actorKind" IN ('person', 'agent', 'code')),
        CONSTRAINT "CHK_product_hub_events_kind" CHECK ("kind" IN (
          'idea_created', 'idea_state_changed',
          'interview_started', 'interview_finished', 'interview_failed',
          'question_asked', 'question_answered', 'question_passed', 'question_sent_back',
          'check_met', 'piece_locked', 'piece_reopened',
          'bet_decision_raised', 'bet_decision_decided',
          'opportunity_generated', 'leader_chosen', 'old_roadmap_refresh'
        ))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_product_hub_events_idea" ON "product_hub_events" ("ideaId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_product_hub_events_opportunity" ON "product_hub_events" ("opportunityId", "createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE "product_hub_classifier_decisions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "kind" varchar(40) NOT NULL,
        "askerUserId" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "inputHash" varchar(64) NOT NULL,
        "label" varchar(20) NOT NULL,
        "modelLabel" varchar(20),
        "confidence" numeric(4,3),
        "model" varchar(80),
        "error" varchar(200),
        "outcome" varchar(10),
        "switchedTo" varchar(20),
        "outcomeAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_classifier_decisions" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_classifier_decisions_outcome"
          CHECK ("outcome" IS NULL OR "outcome" IN ('undo', 'switch', 'none'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_product_hub_classifier_decisions_asker" ON "product_hub_classifier_decisions" ("askerUserId", "createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE "product_hub_agent_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "askerUserId" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "decisionId" uuid REFERENCES "product_hub_classifier_decisions"("id") ON DELETE SET NULL,
        "mode" varchar(10) NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'running',
        "words" text NOT NULL,
        "capUsd" numeric(8,4) NOT NULL,
        "costUsd" numeric(8,4) NOT NULL DEFAULT 0,
        "answer" jsonb,
        "toolCalls" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "steps" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "error" varchar(500),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "finishedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_product_hub_agent_runs" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_agent_runs_mode" CHECK ("mode" IN ('answer', 'request')),
        CONSTRAINT "CHK_product_hub_agent_runs_status"
          CHECK ("status" IN ('running', 'finished', 'budget_spent', 'failed'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_product_hub_agent_runs_asker" ON "product_hub_agent_runs" ("askerUserId", "createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE "product_hub_agent_actions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "runId" uuid NOT NULL REFERENCES "product_hub_agent_runs"("id") ON DELETE CASCADE,
        "askerUserId" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "action" varchar(40) NOT NULL,
        "input" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "result" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "undoable" boolean NOT NULL DEFAULT false,
        "undoneAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_agent_actions" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_product_hub_agent_actions_run" ON "product_hub_agent_actions" ("runId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_agent_actions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_agent_runs"`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_classifier_decisions"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_events"`);
  }
}
