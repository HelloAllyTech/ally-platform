import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Strategy Agent port chunk 15 (docs/strategy-agent/chunks/chunk-15.md).
 *
 * - `strategy_agent_settings.engines`: which engine runs each run kind, `be` (in-process, the
 *   default) or `ai` (LangGraph in ally-ai). `{}` means every kind on `be`, so nothing changes
 *   until a kind is moved on purpose.
 * - `agent_gateway_calls`: the shared agent gateway's write calls by call id, so a retried or
 *   resumed write is answered from here instead of written twice [BL-0006]. The unique key is
 *   the guarantee. Rows hold the tool's answer (ids and counts, fenced), never its input.
 *
 * Additive only. Hand-written SQL.
 */
export class StrategyEngineSwitchAndGatewayCalls1994600000000 implements MigrationInterface {
  name = 'StrategyEngineSwitchAndGatewayCalls1994600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "strategy_agent_settings" ADD COLUMN IF NOT EXISTS "engines" jsonb NOT NULL DEFAULT '{}'::jsonb`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "agent_gateway_calls" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "agent" varchar(60) NOT NULL,
        "runId" varchar(64) NOT NULL,
        "callId" varchar(160) NOT NULL,
        "tool" varchar(60) NOT NULL,
        "status" varchar(10) NOT NULL DEFAULT 'running',
        "answer" jsonb,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "finishedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_agent_gateway_calls" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_agent_gateway_calls_call" UNIQUE ("agent", "runId", "callId"),
        CONSTRAINT "CHK_agent_gateway_calls_status" CHECK ("status" IN ('running', 'done'))
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "agent_gateway_calls"`);
    await queryRunner.query(
      `ALTER TABLE "strategy_agent_settings" DROP COLUMN IF EXISTS "engines"`,
    );
  }
}
