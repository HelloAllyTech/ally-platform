import { LlmModelTier } from 'src/llm/constants/llm-tier.constants';
import { StrategyModelRole } from '../enum/strategy-agent.enum';
import { StrategyLlmService } from '../service/strategy-llm.service';
import { StrategyRunLedger } from '../util/strategy-ledger';

const turn = (content: any[], stopReason = 'end_turn') => ({
  content,
  stopReason,
  usage: { inputTokens: 1000, outputTokens: 200 },
});

function build(
  opts: {
    configured?: string[];
    resolved?: { provider: string; model: string };
    turns?: any[];
  } = {},
) {
  const configured = new Set(opts.configured ?? ['openai', 'anthropic']);
  const turns = [...(opts.turns ?? [])];
  const calls: any[] = [];
  const resolver = {
    resolve: jest.fn(async (o: any) => ({
      provider: o.provider ?? opts.resolved?.provider ?? 'openai',
      model: o.model ?? opts.resolved?.model ?? 'gpt-5-mini',
      tierModel: o.tier === LlmModelTier.FAST ? 'gpt-4o-mini' : 'gpt-5-mini',
      source: 'tier',
      fallbackEnabled: true,
    })),
  };
  const factory = {
    isConfigured: (p: string) => configured.has(p),
    create: jest.fn(() => ({
      name: 'fake',
      async *stream(request: any) {
        calls.push(request);
        yield { type: 'final', message: turns.shift() };
      },
    })),
  };
  const usage = { record: jest.fn() };
  const prompts = {
    resolvePrompt: jest.fn(async () => ({ prompt: 'system', version: 1 })),
  };
  const config = {
    llmTiers: {
      [LlmModelTier.FAST]: 'gpt-4o-mini',
      [LlmModelTier.REASONING]: 'gpt-5-mini',
    },
  };
  const service = new StrategyLlmService(
    resolver as any,
    factory as any,
    usage as any,
    prompts as any,
    config as any,
  );
  return { service, calls, usage, resolver };
}

describe('StrategyLlmService', () => {
  it('moves the critic to another configured provider than the writer', async () => {
    const { service } = build();
    const target = await service.resolveTarget({
      role: StrategyModelRole.CRITIC,
      taskId: 'strategy-agent-critic',
      promptCode: 'strategy_agent_critic',
      choices: {},
      cheaper: false,
      avoidProvider: 'openai',
    });
    expect(target.provider).toBe('anthropic');
    expect(target.model).not.toMatch(/haiku|mini|flash/);
  });

  it('keeps the provider when no other is configured', async () => {
    const { service } = build({ configured: ['openai'] });
    const target = await service.resolveTarget({
      role: StrategyModelRole.CRITIC,
      taskId: 'strategy-agent-critic',
      promptCode: 'strategy_agent_critic',
      choices: {},
      cheaper: false,
      avoidProvider: 'openai',
    });
    expect(target.provider).toBe('openai');
  });

  it("uses the owner's model for a role, and the fast tier when degraded", async () => {
    const { service, resolver } = build();
    await service.resolveTarget({
      role: StrategyModelRole.WRITER,
      taskId: 't',
      promptCode: 'p',
      choices: { writer: { model: 'claude-opus-4-7', provider: 'anthropic' } },
      cheaper: false,
    });
    expect(resolver.resolve).toHaveBeenLastCalledWith(
      expect.objectContaining({
        model: 'claude-opus-4-7',
        tier: LlmModelTier.REASONING,
      }),
    );
    await service.resolveTarget({
      role: StrategyModelRole.WRITER,
      taskId: 't',
      promptCode: 'p',
      choices: { writer: { model: 'claude-opus-4-7' } },
      cheaper: true,
    });
    expect(resolver.resolve).toHaveBeenLastCalledWith(
      expect.objectContaining({
        model: 'gpt-4o-mini',
        tier: LlmModelTier.FAST,
      }),
    );
  });

  const tool = {
    name: 'submit_x',
    description: 'd',
    input_schema: { type: 'object' },
  };
  const base = {
    taskId: 't',
    promptCode: 'p',
    target: { provider: 'openai', model: 'gpt-5-mini' },
    system: 's',
    user: 'u',
    tool,
    runId: 'r',
    role: StrategyModelRole.WRITER,
  };

  it('returns the submit tool input and records usage', async () => {
    const { service, usage } = build({
      turns: [
        turn(
          [{ type: 'tool_use', id: '1', name: 'submit_x', input: { ok: 1 } }],
          'tool_use',
        ),
      ],
    });
    const result = await service.structured({
      ...base,
      ledger: new StrategyRunLedger(5),
    });
    expect(result.status).toBe('ok');
    expect(result.status === 'ok' && result.value).toEqual({ ok: 1 });
    expect(usage.record).toHaveBeenCalledWith(
      expect.objectContaining({
        task: 'strategy_agent',
        metadata: expect.objectContaining({ runId: 'r' }),
      }),
    );
  });

  it('repairs once when the answer fails validation', async () => {
    const { service, calls } = build({
      turns: [
        turn(
          [{ type: 'tool_use', id: '1', name: 'submit_x', input: { n: 0 } }],
          'tool_use',
        ),
        turn(
          [{ type: 'tool_use', id: '2', name: 'submit_x', input: { n: 3 } }],
          'tool_use',
        ),
      ],
    });
    const result = await service.structured<{ n: number }>({
      ...base,
      ledger: new StrategyRunLedger(5),
      validate: (v) => (v.n > 0 ? null : 'n must be positive'),
    });
    expect(result.status === 'ok' && result.value.n).toBe(3);
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls[1].messages)).toMatch(/n must be positive/);
  });

  it('makes no call when the ledger cannot reserve it', async () => {
    const { service, calls } = build({ turns: [] });
    const result = await service.structured({
      ...base,
      ledger: new StrategyRunLedger(0),
    });
    expect(result.status).toBe('budget');
    expect(calls).toHaveLength(0);
  });
});
