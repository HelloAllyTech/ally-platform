import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import {
  AgentGatewayRegistry,
  AgentGatewayService,
} from '../agent-gateway.service';
import {
  AGENT_GATEWAY_TOKEN_TTL_S,
  AgentGatewayTokenService,
} from '../agent-gateway-token.service';
import {
  AgentGatewayAgent,
  AgentGatewayCallRecord,
  AgentGatewayRefusal,
} from '../agent-gateway.types';
import { DebriefRunTokenService } from 'src/debrief/service/debrief-run-token.service';
import { AgentRunTokenService } from 'src/chatbot/agent-tools/agent-run-token.service';

const config = (own = '') =>
  ({
    agentGatewaySecret: own,
    debriefGatewaySecret: '',
    jwt: { accessToken: { secret: 'access-secret' } },
    publicApiBaseUrl: 'https://api.example.test/',
  }) as any;

function build(over: Partial<AgentGatewayAgent> = {}) {
  const tokens = new AgentGatewayTokenService(config());
  const registry = new AgentGatewayRegistry();
  const records: Array<{ runId: string; call: AgentGatewayCallRecord }> = [];
  const agent: AgentGatewayAgent = {
    agent: 'test_agent',
    tools: [
      {
        name: 'echo',
        kind: 'read',
        run: async (input) => ({ ok: true, echoed: input, email: 'a@b.co' }),
      },
      {
        name: 'lookup_fails',
        kind: 'read',
        run: async () => ({ ok: false, error: 'source down' }),
      },
      {
        name: 'throws',
        kind: 'read',
        run: async () => {
          throw new Error('boom for ops@example.com');
        },
      },
      {
        name: 'guarded_write',
        kind: 'write',
        run: async () => {
          throw new AgentGatewayRefusal('decided_element', {
            reopenProposed: true,
          });
        },
      },
    ],
    isRunning: async (runId) => runId === 'run-1',
    fence: <T>(value: T): T =>
      JSON.parse(JSON.stringify(value).replace(/[\w.]+@[\w.]+/g, '[email]')),
    record: async (runId, call) => {
      records.push({ runId, call });
    },
    ...over,
  };
  registry.register(agent);
  const gateway = new AgentGatewayService(tokens, registry);
  const bearer = (tools: string[], runId = 'run-1', agentName = 'test_agent') =>
    `Bearer ${tokens.sign({ agent: agentName, runId, tools })}`;
  return { tokens, registry, gateway, records, bearer };
}

describe('AgentGatewayTokenService', () => {
  it('signs HS256 with { agent, runId, tools, exp } and at most 15 minutes', () => {
    const tokens = new AgentGatewayTokenService(config());
    const token = tokens.sign(
      { agent: 'strategy_agent', runId: 'r', tools: ['manual_search'] },
      99_999,
    );
    const header = JSON.parse(
      Buffer.from(token.split('.')[0], 'base64url').toString(),
    );
    expect(header.alg).toBe('HS256');
    const claims = tokens.verify(`Bearer ${token}`);
    expect(claims).toMatchObject({
      kind: 'agent_gateway_run',
      agent: 'strategy_agent',
      runId: 'r',
      tools: ['manual_search'],
    });
    expect(claims.exp - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(
      AGENT_GATEWAY_TOKEN_TTL_S,
    );
  });

  it('refuses a missing, forged, expired or malformed token with 401', () => {
    const tokens = new AgentGatewayTokenService(config());
    expect(() => tokens.verify(undefined)).toThrow(UnauthorizedException);
    const forged = jwt.sign(
      { kind: 'agent_gateway_run', agent: 'a', runId: 'r', tools: [] },
      'another-secret',
      { algorithm: 'HS256' },
    );
    expect(() => tokens.verify(`Bearer ${forged}`)).toThrow(
      'Invalid run token',
    );
    const expired = new AgentGatewayTokenService(config());
    const old = jwt.sign(
      {
        kind: 'agent_gateway_run',
        agent: 'a',
        runId: 'r',
        tools: [],
        exp: Math.floor(Date.now() / 1000) - 10,
      },
      (expired as any).secret(),
      { algorithm: 'HS256' },
    );
    expect(() => tokens.verify(`Bearer ${old}`)).toThrow('Run token expired');
    const wrongKind = jwt.sign(
      { kind: 'chatbot_run', agent: 'a', runId: 'r', tools: [] },
      (tokens as any).secret(),
      { algorithm: 'HS256' },
    );
    expect(() => tokens.verify(`Bearer ${wrongKind}`)).toThrow(
      'Invalid run token',
    );
  });

  it("accepts neither the chatbot gateway's nor Debrief's tokens, even with AGENT_GATEWAY_SECRET set", () => {
    for (const own of ['', 'shared-env-secret']) {
      const tokens = new AgentGatewayTokenService(config(own));
      const chatbot = new AgentRunTokenService(config(own)).sign({
        chatbotId: 'c',
        conversationId: 'v',
        runId: 'r',
        contactId: null,
        tools: ['x'],
      });
      const debrief = new DebriefRunTokenService(config(own), {} as any).sign(
        'r',
        's',
      );
      expect(() => tokens.verify(`Bearer ${chatbot}`)).toThrow(
        UnauthorizedException,
      );
      expect(() => tokens.verify(`Bearer ${debrief}`)).toThrow(
        UnauthorizedException,
      );
    }
  });

  it('builds the callback URL from PUBLIC_API_BASE_URL', () => {
    expect(new AgentGatewayTokenService(config()).gatewayUrl()).toBe(
      'https://api.example.test/api/v1/internal/agent-gateway',
    );
  });
});

describe('AgentGatewayService', () => {
  it('runs a listed tool for a running run, fences the answer and logs the call', async () => {
    const { gateway, bearer, records } = build();
    const out = await gateway.call('echo', bearer(['echo']), { q: 'hi' });
    expect(out).toEqual({ ok: true, echoed: { q: 'hi' }, email: '[email]' });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      runId: 'run-1',
      call: { tool: 'echo', kind: 'read', outcome: 'ok' },
    });
    expect(JSON.stringify(records[0])).not.toContain('hi');
  });

  it('answers refusals, never throws, for an unknown tool, a tool outside the token, or a stopped run', async () => {
    const { gateway, bearer, records } = build();
    expect(await gateway.call('nope', bearer(['echo']), {})).toEqual({
      refused: 'unknown_tool',
    });
    expect(await gateway.call('echo', bearer(['guarded_write']), {})).toEqual({
      refused: 'not_in_token',
    });
    expect(await gateway.call('echo', bearer(['echo'], 'run-2'), {})).toEqual({
      refused: 'run_not_running',
    });
    expect(records.map((r) => r.call.outcome)).toEqual([
      'refused',
      'refused',
      'refused',
    ]);
    expect(records.map((r) => r.call.reason)).toEqual([
      'unknown_tool',
      'not_in_token',
      'run_not_running',
    ]);
  });

  it("passes a tool's own refusal through with its extra fields", async () => {
    const { gateway, bearer, records } = build();
    expect(
      await gateway.call('guarded_write', bearer(['guarded_write']), {}),
    ).toEqual({ refused: 'decided_element', reopenProposed: true });
    expect(records[0].call).toMatchObject({
      kind: 'write',
      outcome: 'refused',
      reason: 'decided_element',
    });
  });

  it('turns a failed lookup and a thrown error into { ok: false, error }, fenced', async () => {
    const { gateway, bearer, records } = build();
    expect(
      await gateway.call('lookup_fails', bearer(['lookup_fails']), {}),
    ).toEqual({ ok: false, error: 'source down' });
    expect(await gateway.call('throws', bearer(['throws']), {})).toEqual({
      ok: false,
      error: 'boom for [email]',
    });
    expect(records.map((r) => r.call.outcome)).toEqual(['failed', 'failed']);
    expect(records[1].call.reason).toBe('boom for [email]');
  });

  it('refuses a body that is not an object', async () => {
    const { gateway, bearer } = build();
    expect(await gateway.call('echo', bearer(['echo']), ['a'])).toEqual({
      ok: false,
      error: 'The input must be a JSON object.',
    });
  });

  it('401s a bad token and 403s an agent nobody registered, before anything is logged', async () => {
    const { gateway, bearer, records } = build();
    await expect(gateway.call('echo', 'Bearer nope', {})).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(
      gateway.call('echo', bearer(['echo'], 'run-1', 'other_agent'), {}),
    ).rejects.toThrow(ForbiddenException);
    expect(records).toHaveLength(0);
  });

  it('still answers when the call log fails', async () => {
    const { gateway, bearer } = build({
      record: async () => {
        throw new Error('db down');
      },
    });
    expect(await gateway.call('echo', bearer(['echo']), {})).toMatchObject({
      ok: true,
    });
  });
});

describe('AgentGatewayRegistry', () => {
  it('refuses a second registration of an agent and a tool listed twice', () => {
    const registry = new AgentGatewayRegistry();
    const base = {
      agent: 'a',
      isRunning: async () => true,
      fence: <T>(v: T) => v,
      record: async () => undefined,
    };
    const tool = { name: 't', kind: 'read' as const, run: async () => ({}) };
    registry.register({ ...base, tools: [tool] });
    expect(registry.toolNames('a')).toEqual(['t']);
    expect(() => registry.register({ ...base, tools: [tool] })).toThrow(
      /already registered/,
    );
    expect(() =>
      registry.register({ ...base, agent: 'b', tools: [tool, tool] }),
    ).toThrow(/twice/);
  });
});
