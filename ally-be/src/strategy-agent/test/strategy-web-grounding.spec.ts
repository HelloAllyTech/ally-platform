import { LlmModelTier } from 'src/llm/constants/llm-tier.constants';
import { StrategyModelRole } from '../enum/strategy-agent.enum';
import { StrategyLlmService } from '../service/strategy-llm.service';
import { StrategyRunLedger } from '../util/strategy-ledger';
import {
  GROUNDED_REQUEST_USD,
  groundedPages,
  groundingFeeUsd,
} from '../util/web-grounding';

/**
 * Web research on Gemini with Google Search grounding (owner, 12-10: Google models, not
 * Anthropic; prod's Anthropic credit ran out and every web pass failed).
 */
const GROUNDED = {
  candidates: [
    {
      content: { parts: [{ text: 'Two vendors offer Hindi voice agents.' }] },
      groundingMetadata: {
        webSearchQueries: ['hindi voice agent vendors'],
        groundingChunks: [
          {
            web: {
              uri: 'https://vendor-a.example/hindi',
              title: 'vendor-a.example',
            },
          },
          {
            web: {
              uri: 'https://vendor-b.example/voice',
              title: 'vendor-b.example',
            },
          },
          {
            web: {
              uri: 'https://vendor-a.example/hindi',
              title: 'vendor-a.example',
            },
          },
        ],
        groundingSupports: [
          {
            segment: { text: 'Vendor A offers Hindi voice agents.' },
            groundingChunkIndices: [0],
          },
          {
            segment: { text: 'Vendor B prices per minute.' },
            groundingChunkIndices: [1, 2],
          },
        ],
      },
    },
  ],
  usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200 },
};

function build(opts: { response?: unknown; error?: Error } = {}) {
  const calls: any[] = [];
  const streamed: any[] = [];
  const factory = {
    isConfigured: (p: string) => p === 'gemini' || p === 'openai',
    create: jest.fn(() => ({
      name: 'fake',
      async *stream(request: any) {
        streamed.push(request);
        yield {
          type: 'final',
          message: {
            content: [{ type: 'text', text: 'done' }],
            stopReason: 'end_turn',
            usage: { inputTokens: 100, outputTokens: 10 },
          },
        };
      },
    })),
  };
  const usage = { record: jest.fn() };
  const service = new StrategyLlmService(
    { resolve: jest.fn() } as any,
    factory as any,
    usage as any,
    { resolvePrompt: jest.fn() } as any,
    {
      llmTiers: { [LlmModelTier.FAST]: 'gpt-4o-mini' },
      gemini: { apiKey: 'k' },
    } as any,
  );
  (service as any).groundingClient = () => ({
    models: {
      generateContent: jest.fn(async (params: unknown) => {
        calls.push(params);
        if (opts.error) throw opts.error;
        return opts.response ?? GROUNDED;
      }),
    },
  });
  return { service, calls, streamed, usage };
}

const request = (ledger: StrategyRunLedger, extra: object = {}) => ({
  taskId: 'strategy-agent-web-researcher',
  promptCode: 'strategy_agent_web_researcher',
  target: { provider: 'gemini', model: 'gemini-2.5-flash' },
  system: 'system',
  user: '<brief>1. Who sells Hindi voice agents?</brief>',
  tools: [],
  execute: jest.fn(),
  describe: () => 'x',
  ledger,
  runId: 'run-1',
  webSearchUses: 3,
  ...extra,
});

describe('web research on Gemini with Google Search grounding', () => {
  it('reads the cited pages from the grounding metadata, one per URL', () => {
    expect(groundedPages(GROUNDED)).toEqual([
      {
        url: 'https://vendor-a.example/hindi',
        title: 'vendor-a.example',
        text: 'Vendor A offers Hindi voice agents. Vendor B prices per minute.',
      },
      {
        url: 'https://vendor-b.example/voice',
        title: 'vendor-b.example',
        text: 'Vendor B prices per minute.',
      },
    ]);
    expect(groundedPages({})).toEqual([]);
  });

  it('prices a grounded request as Gemini bills it', () => {
    expect(groundingFeeUsd('gemini-2.5-flash', 4)).toBe(GROUNDED_REQUEST_USD);
    expect(groundingFeeUsd('gemini-3-flash-preview', 2)).toBeCloseTo(0.028);
  });

  it('searches with the google_search tool, then the loop reads only those pages', async () => {
    const { service, calls, streamed, usage } = build();
    const ledger = new StrategyRunLedger(5);
    const pages: unknown[] = [];
    const out = await service.research(
      request(ledger, { onWebResults: (p: unknown[]) => pages.push(...p) }),
    );
    expect(calls[0]).toMatchObject({
      model: 'gemini-2.5-flash',
      config: { tools: [{ googleSearch: {} }] },
    });
    expect(pages).toHaveLength(2);
    const user = streamed[0].messages[0].content as string;
    expect(user).toContain('<web_results>');
    expect(user).toContain('https://vendor-b.example/voice');
    // No Anthropic server tool, ever.
    expect(streamed[0].serverTools).toBeUndefined();
    expect(out.status).toBe('done');
    // The search fee is in the run's spend, on top of both calls' tokens.
    expect(out.costUsd).toBeGreaterThanOrEqual(GROUNDED_REQUEST_USD);
    expect(ledger.spent).toBeGreaterThanOrEqual(GROUNDED_REQUEST_USD);
    expect(usage.record).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
      }),
    );
  });

  it('a failed search charges the run nothing and runs no loop', async () => {
    const { service, streamed } = build({
      error: new Error('429 quota'),
    });
    const ledger = new StrategyRunLedger(5);
    const out = await service.research(request(ledger));
    expect(out).toMatchObject({ status: 'provider_failed', costUsd: 0 });
    expect(ledger.spent).toBe(0);
    expect(ledger.reserved).toBe(0);
    expect(streamed).toHaveLength(0);
  });

  it('a cap that cannot take the search answers budget, before any call', async () => {
    const { service, calls } = build();
    const out = await service.research(request(new StrategyRunLedger(0.001)));
    expect(out.status).toBe('budget');
    expect(calls).toHaveLength(0);
  });

  it('never searches on another provider', async () => {
    const { service, calls } = build();
    const out = await service.research(
      request(new StrategyRunLedger(5), {
        target: { provider: 'anthropic', model: 'claude-haiku-5-5' },
      }),
    );
    expect(out.status).toBe('provider_failed');
    expect(calls).toHaveLength(0);
  });

  it('picks a Gemini model for the web researcher, the owner’s Gemini pick first', () => {
    const { service } = build();
    expect(service.webSearchAvailable()).toBe(true);
    expect(service.webResearchTarget({}, true)).toEqual({
      provider: 'gemini',
      model: expect.stringMatching(/^gemini-.*flash/),
    });
    expect(
      service.webResearchTarget(
        {
          [StrategyModelRole.RESEARCHER]: {
            provider: 'gemini',
            model: 'gemini-2.5-pro',
          },
        } as never,
        true,
      ),
    ).toEqual({ provider: 'gemini', model: 'gemini-2.5-pro' });
    // An Anthropic researcher pick is not a web researcher any more.
    expect(
      service.webResearchTarget(
        {
          [StrategyModelRole.RESEARCHER]: {
            provider: 'anthropic',
            model: 'claude-sonnet-5-5',
          },
        } as never,
        false,
      )?.provider,
    ).toBe('gemini');
  });
});
