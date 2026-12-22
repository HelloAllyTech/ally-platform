import { routerJob } from '../router-table.constants';
import { decideRoute, RouteInput } from '../route-decision';
import { PrivacyLevel, RouteTaken } from '../router.types';

const on = (...jobs: string[]): Partial<RouteInput> => ({
  routerEnabled: true,
  jobsOn: new Set(jobs),
});

const input = (overrides: Partial<RouteInput> = {}): RouteInput => ({
  jobId: 'whatsapp-agent-step',
  resolvedModel: 'gpt-5.4-mini',
  resolvedSource: 'prompt',
  privacy: PrivacyLevel.STANDARD,
  modelChoice: { mode: 'standard' },
  routerEnabled: false,
  jobsOn: new Set(),
  sendAllDirect: false,
  ...overrides,
});

describe('MESH1 decideRoute', () => {
  describe('the router off: today, unchanged', () => {
    it('takes the direct path with today’s model when the switch is off', () => {
      const decision = decideRoute(
        input({ jobsOn: new Set(['whatsapp-agent-step']) }),
      );
      expect(decision.route).toBe(RouteTaken.DIRECT);
      expect(decision.model).toBe('gpt-5.4-mini');
      expect(decision.providerPrefs).toBeUndefined();
    });

    it('stays direct for a job not switched on yet', () => {
      const decision = decideRoute(input(on('checkup-judge')));
      expect(decision.route).toBe(RouteTaken.DIRECT);
    });

    it('stays direct for a job that is not a Good Bots call', () => {
      const decision = decideRoute(
        input({ jobId: 'agent-turn', ...on('agent-turn') }),
      );
      expect(decision.route).toBe(RouteTaken.DIRECT);
      expect(decision.job).toBeUndefined();
    });

    it('never routes embeddings or voice notes (they stay with their vendor in MESH1)', () => {
      for (const jobId of [
        'knowledge-search-embedding',
        'knowledge-index-embedding',
        'whatsapp-voice-note-transcribe',
      ]) {
        expect(decideRoute(input({ jobId, ...on(jobId) })).route).toBe(
          RouteTaken.DIRECT,
        );
      }
    });

    it('ignores a builder’s own model while the router is off (the engine still reads chatbots.model)', () => {
      const decision = decideRoute(
        input({
          modelChoice: {
            mode: 'own',
            jobs: { 'whatsapp-agent-step': 'openai/gpt-5.4' },
          },
        }),
      );
      expect(decision.model).toBe('gpt-5.4-mini');
    });
  });

  describe('OpenRouter, the standard path', () => {
    it('routes a switched-on job with the privacy level’s provider rules', () => {
      // RO1 D: Strict routes pinned to the model's providers that keep nothing.
      const strict = decideRoute(
        input({
          privacy: PrivacyLevel.STRICT,
          ...on('whatsapp-agent-step'),
          unavailable: {
            expired: new Set(),
            noStrictProvider: new Set(),
            strictProviders: new Map([
              ['openai/gpt-5.4-mini', [{ tag: 'azure', name: 'Azure' }]],
            ]),
          },
        }),
      );
      expect(strict.route).toBe(RouteTaken.OPENROUTER);
      expect(strict.openRouterModel).toBe('openai/gpt-5.4-mini');
      expect(strict.providerPrefs).toEqual({
        zdr: true,
        data_collection: 'deny',
        only: ['azure'],
      });

      const standard = decideRoute(input(on('whatsapp-agent-step')));
      expect(standard.providerPrefs).toEqual({ data_collection: 'deny' });

      const open = decideRoute(
        input({ privacy: PrivacyLevel.OPEN, ...on('whatsapp-agent-step') }),
      );
      expect(open.providerPrefs).toEqual({});
    });

    it('uses the builder’s own model for that job only, from the allowlist', () => {
      const choice = {
        mode: 'own' as const,
        jobs: { 'whatsapp-agent-step': 'openai/gpt-5.4' },
      };
      const answer = decideRoute(
        input({
          modelChoice: choice,
          ...on('whatsapp-agent-step', 'chatbot-memory-check'),
        }),
      );
      expect(answer.model).toBe('gpt-5.4');
      expect(answer.openRouterModel).toBe('openai/gpt-5.4');
      expect(answer.ownModel).toBe(true);

      const memory = decideRoute(
        input({
          jobId: 'chatbot-memory-check',
          modelChoice: choice,
          ...on('whatsapp-agent-step', 'chatbot-memory-check'),
        }),
      );
      expect(memory.model).toBe('gpt-5.4-mini');
      expect(memory.ownModel).toBeUndefined();
    });

    it('refuses an own model off the allowlist and keeps the standard one, noting it', () => {
      const decision = decideRoute(
        input({
          modelChoice: {
            mode: 'own',
            jobs: { 'whatsapp-agent-step': 'some-vendor/unknown-model' },
          },
          ...on('whatsapp-agent-step'),
        }),
      );
      expect(decision.model).toBe('gpt-5.4-mini');
      expect(decision.ownModelRefused).toBe('some-vendor/unknown-model');
    });

    it('never uses openrouter/auto for a live bot', () => {
      const decision = decideRoute(
        input({
          modelChoice: {
            mode: 'own',
            jobs: { 'whatsapp-agent-step': 'openrouter/auto' },
          },
          ...on('whatsapp-agent-step'),
        }),
      );
      expect(decision.model).toBe('gpt-5.4-mini');
      expect(decision.openRouterModel).toBe('openai/gpt-5.4-mini');
      expect(decision.ownModelRefused).toBe('openrouter/auto');
    });

    it('ignores a builder’s choice for crisis and safety jobs', () => {
      for (const jobId of [
        'whatsapp-crisis-classify',
        'whatsapp-crisis-describe',
        'whatsapp-crisis-subject',
        'apply-safety-judge',
        'safety-rule-judge',
        'output-screen',
      ]) {
        const decision = decideRoute(
          input({
            jobId,
            resolvedModel: 'gpt-6-luna',
            modelChoice: { mode: 'own', jobs: { [jobId]: 'openai/gpt-5.4' } },
            ...on(jobId),
          }),
        );
        expect(decision.model).toBe('gpt-6-luna');
        expect(decision.ownModel).toBeUndefined();
      }
    });

    it('keeps today’s model while the router table has no default (before Stop 2)', () => {
      const decision = decideRoute(
        input({ resolvedSource: 'tier', ...on('whatsapp-agent-step') }),
      );
      expect(decision.model).toBe('gpt-5.4-mini');
    });
  });

  describe('the emergency switch', () => {
    it('sends a switched-on job straight to its vendor', () => {
      const decision = decideRoute(
        input({ sendAllDirect: true, ...on('whatsapp-agent-step') }),
      );
      expect(decision.route).toBe(RouteTaken.EMERGENCY_DIRECT);
      expect(decision.model).toBe('gpt-5.4-mini');
      expect(decision.providerPrefs).toBeUndefined();
    });

    it('keeps a builder’s own model that a vendor serves directly', () => {
      const decision = decideRoute(
        input({
          sendAllDirect: true,
          modelChoice: {
            mode: 'own',
            jobs: { 'whatsapp-agent-step': 'anthropic/claude-sonnet-5.5' },
          },
          ...on('whatsapp-agent-step'),
        }),
      );
      expect(decision.model).toBe('claude-sonnet-5-5');
      expect(decision.ownModelOverridden).toBeUndefined();
    });
  });
});

describe('MESH1 decideRoute: the emergency switch and own models no vendor serves directly', () => {
  it('falls back to the job’s standard model and records which own model it replaced', () => {
    const decision = decideRoute({
      jobId: 'whatsapp-agent-step',
      resolvedModel: 'gpt-5.4-mini',
      resolvedSource: 'prompt',
      privacy: PrivacyLevel.STANDARD,
      modelChoice: {
        mode: 'own',
        jobs: { 'whatsapp-agent-step': 'anthropic/claude-sonnet-5.5' },
      },
      routerEnabled: true,
      jobsOn: new Set(['whatsapp-agent-step']),
      sendAllDirect: true,
      // This environment holds no Anthropic key.
      canGoDirect: (model) => model.startsWith('gpt-'),
    });
    expect(decision.route).toBe(RouteTaken.EMERGENCY_DIRECT);
    expect(decision.model).toBe('gpt-5.4-mini');
    expect(decision.ownModelOverridden).toBe('claude-sonnet-5-5');
  });
});

describe('MESH1 decideRoute: models the daily check found unavailable', () => {
  const lists = (expired: string[] = [], noStrict: string[] = []) => ({
    expired: new Set(expired),
    noStrictProvider: new Set(noStrict),
  });
  const routed = (overrides: Partial<RouteInput>): RouteInput => ({
    jobId: 'whatsapp-agent-step',
    resolvedModel: 'gpt-5.4-mini',
    resolvedSource: 'prompt',
    privacy: PrivacyLevel.STANDARD,
    modelChoice: { mode: 'standard' },
    routerEnabled: true,
    jobsOn: new Set(['whatsapp-agent-step']),
    sendAllDirect: false,
    ...overrides,
  });

  it('never calls a model past its date: the job moves to its fallback', () => {
    const decision = decideRoute(
      routed({
        unavailable: lists(['openai/gpt-5.4-mini']),
        fallbackModel: 'gpt-6-luna',
      }),
    );
    expect(decision.route).toBe(RouteTaken.OPENROUTER);
    expect(decision.model).toBe('gpt-6-luna');
    expect(decision.openRouterModel).toBe('openai/gpt-6-luna');
    expect(decision.modelReplaced).toBe('gpt-5.4-mini');
  });

  it('never calls a model past its date under the emergency switch either', () => {
    const decision = decideRoute(
      routed({
        sendAllDirect: true,
        unavailable: lists(['openai/gpt-5.4-mini']),
        fallbackModel: 'gpt-6-luna',
      }),
    );
    expect(decision.route).toBe(RouteTaken.EMERGENCY_DIRECT);
    expect(decision.model).toBe('gpt-6-luna');
  });

  it('refuses a builder’s own model past its date and keeps the standard one', () => {
    const decision = decideRoute(
      routed({
        modelChoice: {
          mode: 'own',
          jobs: { 'whatsapp-agent-step': 'openai/gpt-5.4' },
        },
        unavailable: lists(['openai/gpt-5.4']),
      }),
    );
    expect(decision.model).toBe('gpt-5.4-mini');
    expect(decision.ownModel).toBeUndefined();
    expect(decision.ownModelRefused).toBe('openai/gpt-5.4');
  });

  it('refuses an own model with no zero-retention provider for a Strict bot only', () => {
    const choice = {
      mode: 'own' as const,
      jobs: { 'whatsapp-agent-step': 'anthropic/claude-sonnet-5.5' },
    };
    const unavailable = lists([], ['anthropic/claude-sonnet-5.5']);
    const strict = decideRoute(
      routed({
        privacy: PrivacyLevel.STRICT,
        modelChoice: choice,
        unavailable,
      }),
    );
    expect(strict.model).toBe('gpt-5.4-mini');
    expect(strict.ownModelRefused).toBe('anthropic/claude-sonnet-5.5');

    const standard = decideRoute(routed({ modelChoice: choice, unavailable }));
    expect(standard.model).toBe('claude-sonnet-5-5');
    expect(standard.ownModel).toBe(true);
  });

  it('keeps the model when no usable fallback exists (the call’s own fallback handles a failure)', () => {
    const decision = decideRoute(
      routed({ unavailable: lists(['openai/gpt-5.4-mini']) }),
    );
    expect(decision.model).toBe('gpt-5.4-mini');
    expect(decision.modelReplaced).toBeUndefined();
  });

  it('changes nothing while the router is off', () => {
    const decision = decideRoute(
      routed({
        routerEnabled: false,
        unavailable: lists(['openai/gpt-5.4-mini']),
        fallbackModel: 'gpt-6-luna',
      }),
    );
    expect(decision.route).toBe(RouteTaken.DIRECT);
    expect(decision.model).toBe('gpt-5.4-mini');
  });

  describe('Assistants admin → Models & routing', () => {
    const mappedJob = {
      ...routerJob('whatsapp-agent-step')!,
      model: 'openai/gpt-5.4',
      fallbackModel: 'openai/gpt-5.4-mini',
    };

    it('a model set on the screen wins over the prompt row, sent in our spelling', () => {
      const decision = decideRoute(
        input({ ...on('whatsapp-agent-step'), job: mappedJob, mapped: true }),
      );
      expect(decision.route).toBe(RouteTaken.OPENROUTER);
      expect(decision.model).toBe('gpt-5.4');
      expect(decision.openRouterModel).toBe('openai/gpt-5.4');
    });

    it('a code default still leaves the prompt row alone', () => {
      const decision = decideRoute(
        input({ ...on('whatsapp-agent-step'), job: mappedJob, mapped: false }),
      );
      expect(decision.model).toBe('gpt-5.4-mini');
    });

    it('the screen map changes nothing while the router is off', () => {
      const decision = decideRoute(
        input({
          jobsOn: new Set(['whatsapp-agent-step']),
          job: mappedJob,
          mapped: true,
        }),
      );
      expect(decision.route).toBe(RouteTaken.DIRECT);
      expect(decision.model).toBe('gpt-5.4-mini');
    });

    it('a builder may choose only from the screen’s model list once saved', () => {
      const own = {
        mode: 'own' as const,
        jobs: { 'whatsapp-agent-step': 'anthropic/claude-sonnet-5.5' },
      };
      const refused = decideRoute(
        input({
          ...on('whatsapp-agent-step'),
          modelChoice: own,
          allowlist: ['openai/gpt-5.4'],
        }),
      );
      expect(refused.ownModel).toBeUndefined();
      expect(refused.ownModelRefused).toBe('anthropic/claude-sonnet-5.5');
      const allowed = decideRoute(
        input({
          ...on('whatsapp-agent-step'),
          modelChoice: own,
          allowlist: ['anthropic/claude-sonnet-5.5'],
        }),
      );
      expect(allowed.ownModel).toBe(true);
    });
  });

  describe('the test bench', () => {
    const bench = (over: Record<string, unknown> = {}) => ({
      runId: 'run-1',
      route: 'openrouter' as const,
      privacy: PrivacyLevel.STRICT,
      model: null,
      jobs: new Set(['whatsapp-agent-step']),
      ...over,
    });

    it('routes the jobs it measures even with the router off, at the bench level', () => {
      const decision = decideRoute(input({ bench: bench() }));
      expect(decision.route).toBe(RouteTaken.OPENROUTER);
      expect(decision.privacy).toBe(PrivacyLevel.STRICT);
      expect(decision.model).toBe('gpt-5.4-mini');
      expect(decision.providerPrefs).toEqual({
        zdr: true,
        data_collection: 'deny',
      });
      expect(decision.benchRunId).toBe('run-1');
    });

    it('sends openrouter/auto only as the bench challenger', () => {
      const decision = decideRoute(
        input({ bench: bench({ model: 'openrouter/auto' }) }),
      );
      expect(decision.openRouterModel).toBe('openrouter/auto');
    });

    it('measures the direct route on today’s model', () => {
      const decision = decideRoute(
        input({
          ...on('whatsapp-agent-step'),
          bench: bench({ route: 'direct' }),
        }),
      );
      expect(decision.route).toBe(RouteTaken.DIRECT);
      expect(decision.model).toBe('gpt-5.4-mini');
    });

    it('leaves a job it doesn’t measure (the judge grading it) on its usual path', () => {
      const decision = decideRoute(
        input({ jobId: 'checkup-judge', bench: bench() }),
      );
      expect(decision.route).toBe(RouteTaken.DIRECT);
      expect(decision.benchRunId).toBeUndefined();
    });

    it('never uses a builder’s own model', () => {
      const decision = decideRoute(
        input({
          bench: bench(),
          modelChoice: {
            mode: 'own',
            jobs: { 'whatsapp-agent-step': 'openai/gpt-5.4' },
          },
        }),
      );
      expect(decision.model).toBe('gpt-5.4-mini');
      expect(decision.ownModel).toBeUndefined();
    });
  });
});
