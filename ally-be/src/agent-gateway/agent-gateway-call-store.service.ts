import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** A claim older than this is a call whose process died mid-way: the next try takes it over. */
export const CALL_CLAIM_STALE_MS = 5 * 60 * 1000;

export type CallClaim =
  | { kind: 'claimed' }
  | { kind: 'replay'; answer: Record<string, unknown> }
  | { kind: 'busy' };

const rowsOf = (result: unknown): Array<Record<string, unknown>> => {
  const rows = Array.isArray((result as unknown[])?.[0])
    ? (result as unknown[])[0]
    : result;
  return Array.isArray(rows) ? (rows as Array<Record<string, unknown>>) : [];
};

/**
 * Write calls made at most once (chunk 15, [BL-0006]). An agent sends `x-agent-call-id` with a
 * write; the first call with that id claims a row in `agent_gateway_calls` under the unique key
 * (agent, runId, callId), and its answer is stored there. A repeat (a retry, or a resumed run
 * redoing a node that died) gets the stored answer and writes nothing. The guarantee is the
 * database constraint, not a read-then-insert.
 *
 * A failure (`{ ok: false }` or a thrown error) releases the claim, so a retry runs again; a
 * refusal is stored, because the same call would be refused again.
 */
@Injectable()
export class AgentGatewayCallStore {
  constructor(private readonly dataSource: DataSource) {}

  async claim(
    agent: string,
    runId: string,
    callId: string,
    tool: string,
  ): Promise<CallClaim> {
    const inserted = rowsOf(
      await this.dataSource.query(
        `INSERT INTO agent_gateway_calls (agent, "runId", "callId", tool)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (agent, "runId", "callId") DO NOTHING
         RETURNING id`,
        [agent, runId, callId, tool],
      ),
    );
    if (inserted.length) return { kind: 'claimed' };
    const [row] = rowsOf(
      await this.dataSource.query(
        `SELECT status, answer FROM agent_gateway_calls
          WHERE agent = $1 AND "runId" = $2 AND "callId" = $3`,
        [agent, runId, callId],
      ),
    );
    if (row?.status === 'done') {
      return {
        kind: 'replay',
        answer: (row.answer ?? {}) as Record<string, unknown>,
      };
    }
    const taken = rowsOf(
      await this.dataSource.query(
        `UPDATE agent_gateway_calls SET "createdAt" = now()
          WHERE agent = $1 AND "runId" = $2 AND "callId" = $3
            AND status = 'running' AND "createdAt" < now() - ($4 || ' milliseconds')::interval
          RETURNING id`,
        [agent, runId, callId, String(CALL_CLAIM_STALE_MS)],
      ),
    );
    return taken.length ? { kind: 'claimed' } : { kind: 'busy' };
  }

  async finish(
    agent: string,
    runId: string,
    callId: string,
    answer: Record<string, unknown>,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE agent_gateway_calls SET status = 'done', answer = $4, "finishedAt" = now()
        WHERE agent = $1 AND "runId" = $2 AND "callId" = $3`,
      [agent, runId, callId, JSON.stringify(answer)],
    );
  }

  async release(agent: string, runId: string, callId: string): Promise<void> {
    await this.dataSource.query(
      `DELETE FROM agent_gateway_calls
        WHERE agent = $1 AND "runId" = $2 AND "callId" = $3 AND status = 'running'`,
      [agent, runId, callId],
    );
  }
}
