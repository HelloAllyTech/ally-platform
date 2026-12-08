import {
  AgentGatewayRegistry,
  AgentGatewayService,
} from '../agent-gateway.service';
import { AgentGatewayTokenService } from '../agent-gateway-token.service';
import {
  AgentGatewayCallStore,
  CALL_CLAIM_STALE_MS,
} from '../agent-gateway-call-store.service';
import { AgentGatewayRefusal } from '../agent-gateway.types';

/**
 * Chunk 15 [BL-0006]: a write with a call id is made at most once per run. The fake database
 * keeps the unique key (agent, runId, callId) the migration declares.
 */
function fakeDb() {
  const rows = new Map<
    string,
    { status: string; answer: unknown; createdAt: number }
  >();
  const key = (p: unknown[]) => `${p[0]}|${p[1]}|${p[2]}`;
  let now = Date.now();
  const query = jest.fn(async (sql: string, p: unknown[]) => {
    if (sql.startsWith('INSERT')) {
      if (rows.has(key(p))) return [];
      rows.set(key(p), { status: 'running', answer: null, createdAt: now });
      return [{ id: 'x' }];
    }
    if (sql.startsWith('SELECT')) {
      const row = rows.get(key(p));
      return row ? [row] : [];
    }
    if (sql.includes('SET "createdAt" = now()')) {
      const row = rows.get(key(p));
      if (row?.status === 'running' && now - row.createdAt > Number(p[3])) {
        row.createdAt = now;
        return [{ id: 'x' }];
      }
      return [];
    }
    if (sql.includes("SET status = 'done'")) {
      const row = rows.get(key(p))!;
      row.status = 'done';
      row.answer = JSON.parse(String(p[3]));
      return [];
    }
    if (sql.startsWith('DELETE')) {
      if (rows.get(key(p))?.status === 'running') rows.delete(key(p));
      return [];
    }
    throw new Error(`unexpected SQL ${sql}`);
  });
  return {
    db: { query } as any,
    rows,
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

function build() {
  const tokens = new AgentGatewayTokenService({
    agentGatewaySecret: '',
    debriefGatewaySecret: '',
    jwt: { accessToken: { secret: 'access-secret' } },
    publicApiBaseUrl: 'https://api.example.test/',
  } as any);
  const registry = new AgentGatewayRegistry();
  const writes: string[] = [];
  let failNext = false;
  registry.register({
    agent: 'test_agent',
    tools: [
      {
        name: 'add',
        kind: 'write',
        run: async (input) => {
          if (failNext) {
            failNext = false;
            return { ok: false, error: 'db down' };
          }
          writes.push(String(input.v));
          return { ok: true, n: writes.length };
        },
      },
      {
        name: 'refuse',
        kind: 'write',
        run: async () => {
          writes.push('refuse');
          throw new AgentGatewayRefusal('no');
        },
      },
      { name: 'read', kind: 'read', run: async () => ({ ok: true }) },
    ],
    isRunning: async () => true,
    fence: <T>(v: T) => v,
    record: async () => undefined,
  });
  const db = fakeDb();
  const gateway = new AgentGatewayService(
    tokens,
    registry,
    new AgentGatewayCallStore(db.db),
  );
  const bearer = `Bearer ${tokens.sign({ agent: 'test_agent', runId: 'run-1', tools: ['add', 'refuse', 'read'] })}`;
  return {
    gateway,
    bearer,
    writes,
    db,
    failNext: () => {
      failNext = true;
    },
  };
}

describe('agent gateway call ids', () => {
  it('answers a repeated write from the store and writes once', async () => {
    const { gateway, bearer, writes } = build();
    const first = await gateway.call('add', bearer, { v: 1 }, 'run-1:apply');
    const again = await gateway.call('add', bearer, { v: 1 }, 'run-1:apply');
    expect(first).toEqual({ ok: true, n: 1 });
    expect(again).toEqual(first);
    expect(writes).toEqual(['1']);
    // Another call id is another write; no call id is never deduplicated.
    await gateway.call('add', bearer, { v: 2 }, 'run-1:other');
    await gateway.call('add', bearer, { v: 3 });
    await gateway.call('add', bearer, { v: 3 });
    expect(writes).toEqual(['1', '2', '3', '3']);
  });

  it('releases a failed write so a retry runs it again', async () => {
    const { gateway, bearer, writes, failNext } = build();
    failNext();
    expect(await gateway.call('add', bearer, { v: 1 }, 'c')).toEqual({
      ok: false,
      error: 'db down',
    });
    expect(await gateway.call('add', bearer, { v: 1 }, 'c')).toEqual({
      ok: true,
      n: 1,
    });
    expect(writes).toEqual(['1']);
  });

  it('stores a refusal: the same call is refused again without running', async () => {
    const { gateway, bearer, writes } = build();
    expect(await gateway.call('refuse', bearer, {}, 'c')).toEqual({
      refused: 'no',
    });
    expect(await gateway.call('refuse', bearer, {}, 'c')).toEqual({
      refused: 'no',
    });
    expect(writes).toEqual(['refuse']);
  });

  it('refuses a duplicate in flight, and takes over a claim whose process died', async () => {
    const { gateway, bearer, writes, db } = build();
    db.rows.set('test_agent|run-1|c', {
      status: 'running',
      answer: null,
      createdAt: db.now(),
    });
    expect(await gateway.call('add', bearer, { v: 1 }, 'c')).toEqual({
      refused: 'call_in_progress',
    });
    db.advance(CALL_CLAIM_STALE_MS + 1);
    expect(await gateway.call('add', bearer, { v: 1 }, 'c')).toEqual({
      ok: true,
      n: 1,
    });
    expect(writes).toEqual(['1']);
  });

  it('ignores call ids on read tools', async () => {
    const { gateway, bearer, db } = build();
    await gateway.call('read', bearer, {}, 'c');
    expect(db.db.query).not.toHaveBeenCalled();
  });
});
