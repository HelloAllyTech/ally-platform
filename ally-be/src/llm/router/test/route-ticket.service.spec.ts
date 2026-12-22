import { withBenchRoute } from '../bench-route.context';
import { routerJob } from '../router-table.constants';
import { PrivacyLevel } from '../router.types';
import {
  ROUTE_TICKET_HEADER,
  RouteTicketService,
} from '../route-ticket.service';

describe('MESH1 route ticket', () => {
  const build = (opts: {
    enabled?: boolean;
    jobsOn?: string[];
    direct?: boolean;
    modelChoice?: any;
    botFails?: boolean;
    expired?: string[];
    noStrict?: string[];
    key?: boolean;
    table?: Map<string, any>;
    allowlist?: string[];
  }) => {
    const settings = {
      enabled: () => opts.enabled ?? true,
      routing: async () => ({
        routerEnabled: opts.key ?? true,
        jobsOn: new Set(opts.jobsOn ?? ['whatsapp-agent-step']),
        sendAllDirect: opts.direct ?? false,
        unavailable: {
          expired: new Set(opts.expired ?? []),
          noStrictProvider: new Set(opts.noStrict ?? []),
        },
        table: opts.table,
        allowlist: opts.allowlist,
      }),
      bot: jest.fn(async () => {
        if (opts.botFails) throw new Error('db down');
        return {
          chatbotId: '11111111-1111-4111-8111-111111111111',
          accountId: 3,
          privacy: PrivacyLevel.STRICT,
          modelChoice: opts.modelChoice ?? { mode: 'standard' },
          language: 'hi',
          template: 'ngo',
        };
      }),
    };
    return new RouteTicketService(settings as any);
  };

  it('sends nothing while the router is off', async () => {
    expect(await build({ enabled: false }).headers('x')).toEqual({});
  });

  it('sends nothing when no ally-ai job is switched on', async () => {
    expect(
      await build({ jobsOn: ['assistant-copilot-turn'] }).headers('x'),
    ).toEqual({});
  });

  it('carries the privacy level, the jobs on, language and template, and no key', async () => {
    const headers = await build({}).headers('x');
    const ticket = JSON.parse(headers[ROUTE_TICKET_HEADER]);
    expect(ticket).toEqual({
      v: 1,
      privacy: 'strict',
      // RO1 G: ally-be's switch, the one ally-ai follows.
      on: true,
      jobs: ['whatsapp-agent-step'],
      language: 'hi',
      template: 'ngo',
    });
    expect(headers[ROUTE_TICKET_HEADER]).not.toMatch(/key|sk-/i);
  });

  it('carries only allowlisted own models for jobs a builder may choose', async () => {
    const ticket = await build({
      jobsOn: ['whatsapp-agent-step', 'whatsapp-crisis-classify'],
      modelChoice: {
        mode: 'own',
        jobs: {
          'whatsapp-agent-step': 'openai/gpt-5.4',
          'whatsapp-crisis-classify': 'openai/gpt-5.4',
        },
      },
    }).ticket('x');
    expect(ticket?.models).toEqual({ 'whatsapp-agent-step': 'openai/gpt-5.4' });
  });

  it('carries the models the check found unavailable, and drops an own model among them', async () => {
    const ticket = await build({
      expired: ['openai/gpt-5.4'],
      noStrict: ['anthropic/claude-sonnet-5.5'],
      modelChoice: {
        mode: 'own',
        jobs: { 'whatsapp-agent-step': 'openai/gpt-5.4' },
      },
    }).ticket('x');
    expect(ticket?.models).toBeUndefined();
    expect(ticket?.expired).toEqual(['openai/gpt-5.4']);
    // The bot is Strict, so it carries the no-zero-retention list too.
    expect(ticket?.noStrict).toEqual(['anthropic/claude-sonnet-5.5']);
  });

  it('leaves the no-Strict-provider list out under the emergency switch', async () => {
    const ticket = await build({
      direct: true,
      noStrict: ['anthropic/claude-sonnet-5.5'],
    }).ticket('x');
    expect(ticket?.noStrict).toBeUndefined();
  });

  it('marks the emergency switch', async () => {
    expect((await build({ direct: true }).ticket('x'))?.direct).toBe(true);
  });

  it('sends nothing (today’s path) when the bot lookup fails', async () => {
    expect(await build({ botFails: true }).headers('x')).toEqual({});
  });

  it('sends nothing while no OpenRouter key is set (today’s path)', async () => {
    expect(await build({ key: false }).ticket('x')).toBeNull();
  });

  it('carries the models Assistants admin set for ally-ai jobs, never a crisis job', async () => {
    const agent = routerJob('whatsapp-agent-step')!;
    const crisis = routerJob('whatsapp-crisis-classify')!;
    const ticket = await build({
      jobsOn: ['whatsapp-agent-step', 'whatsapp-crisis-classify'],
      table: new Map([
        [agent.id, { ...agent, model: 'openai/gpt-5.4', fallbackModel: null }],
        [crisis.id, crisis],
      ]),
    }).ticket('x');
    expect(ticket?.table).toEqual({
      'whatsapp-agent-step': { model: 'openai/gpt-5.4', fallbackModel: null },
    });
  });

  it('checks a builder’s own model against the screen’s model list', async () => {
    const ticket = await build({
      allowlist: ['openai/gpt-5.4-mini'],
      modelChoice: {
        mode: 'own',
        jobs: { 'whatsapp-agent-step': 'openai/gpt-5.4' },
      },
    }).ticket('x');
    expect(ticket?.models).toBeUndefined();
  });

  describe('the test bench', () => {
    const bench = (over: Record<string, unknown> = {}) => ({
      runId: 'run-1',
      route: 'openrouter' as const,
      privacy: PrivacyLevel.STANDARD,
      model: null,
      jobs: new Set(['whatsapp-crisis-classify', 'whatsapp-campaign-draft']),
      ...over,
    });

    it('sends a bench ticket for the measured ally-ai jobs, router off or not', async () => {
      const ticket = await withBenchRoute(
        bench({ model: 'openrouter/auto' }),
        () => build({ enabled: false }).ticket('x'),
      );
      expect(ticket).toMatchObject({
        v: 1,
        bench: true,
        privacy: PrivacyLevel.STANDARD,
        jobs: ['whatsapp-crisis-classify'],
        benchModel: 'openrouter/auto',
        benchRun: 'run-1',
      });
      expect(ticket?.models).toBeUndefined();
    });

    it('the direct route routes nothing, but still tags the run’s calls', async () => {
      const ticket = await withBenchRoute(
        bench({ route: 'direct', model: 'openrouter/auto' }),
        () => build({}).ticket('x'),
      );
      expect(ticket).toMatchObject({
        bench: true,
        jobs: [],
        benchRun: 'run-1',
      });
      expect(ticket?.benchModel).toBeUndefined();
    });
  });
});

describe('FX20 H: safetyModelFor (the reply check reads a staff model)', () => {
  const BOT = '11111111-1111-4111-8111-111111111111';
  const build = (opts: {
    passed?: boolean;
    model?: string;
    expired?: string[];
  }) => {
    const settings = {
      enabled: () => false,
      routing: async () => ({
        routerEnabled: false,
        jobsOn: new Set<string>(),
        sendAllDirect: false,
        unavailable: {
          expired: new Set(opts.expired ?? []),
          noStrictProvider: new Set(),
        },
      }),
      bot: jest.fn(async () => ({
        chatbotId: BOT,
        recipe: {
          v: 1,
          parts: {},
          safety: {
            'output-screen': {
              model: opts.model ?? 'openai/gpt-5.4-mini',
              check_id: 'c1',
            },
          },
        },
        passedSafetyChecks: new Set(opts.passed === false ? [] : ['c1']),
      })),
    };
    return new RouteTicketService(settings as any);
  };
  const env = process.env.MESH_RECIPE_ENABLED;
  beforeAll(() => (process.env.MESH_RECIPE_ENABLED = 'true'));
  afterAll(() => {
    if (env === undefined) delete process.env.MESH_RECIPE_ENABLED;
    else process.env.MESH_RECIPE_ENABLED = env;
  });

  it('gives a passed staff model in our spelling, with the router off', async () => {
    expect(await build({}).safetyModelFor('output-screen', BOT)).toBe(
      'gpt-5.4-mini',
    );
  });
  it('ignores a staff model whose check has not passed, or that has expired', async () => {
    expect(
      await build({ passed: false }).safetyModelFor('output-screen', BOT),
    ).toBeNull();
    expect(
      await build({ expired: ['openai/gpt-5.4-mini'] }).safetyModelFor(
        'output-screen',
        BOT,
      ),
    ).toBeNull();
  });
  it('never sends a safety call through OpenRouter: a model with no direct vendor is skipped', async () => {
    expect(
      await build({ model: 'qwen/qwen3' }).safetyModelFor('output-screen', BOT),
    ).toBeNull();
  });
});
