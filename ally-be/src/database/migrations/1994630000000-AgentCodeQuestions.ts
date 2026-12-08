import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Strategy Agent port chunk 16 (docs/strategy-agent/chunks/chunk-16.md): `agent_code_questions`,
 * one row per code question an agent asked (P8). The question runs read-only on Builder's runner
 * (`.github/workflows/agent-code-question.yml`); its answer comes back to this row and the asking
 * agent's handler turns it into evidence. Shared by any agent on the gateway, not Strategy-only.
 *
 * Additive only. Hand-written SQL.
 */
export class AgentCodeQuestions1994630000000 implements MigrationInterface {
  name = 'AgentCodeQuestions1994630000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "agent_code_questions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "agent" varchar(60) NOT NULL,
        "runId" varchar(64) NOT NULL,
        "question" text NOT NULL,
        "repos" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" varchar(12) NOT NULL DEFAULT 'queued',
        "answer" jsonb,
        "error" text,
        "reservedUsd" numeric(10,4) NOT NULL DEFAULT 0,
        "costUsd" numeric(10,4),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "finishedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_agent_code_questions" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_agent_code_questions_status"
          CHECK ("status" IN ('queued', 'running', 'answered', 'failed'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_agent_code_questions_run" ON "agent_code_questions" ("agent", "runId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "agent_code_questions"`);
  }
}
