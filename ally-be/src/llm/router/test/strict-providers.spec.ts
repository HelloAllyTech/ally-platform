import { AgentLlmProviderFactory } from 'src/llm-agent/service/agent-llm.factory';
import {
  assessRouterModels,
  servedByStrictProvider,
  strictProvidersFrom,
} from '../model-router-check.util';
import { ModelRouterCheckService } from '../model-router-check.service';
import { asUnavailableModels } from '../model-router-settings.service';
import { OPENROUTER_APP_HEADERS } from '../openrouter-app';
import { openRouterProviderPrefs } from '../privacy';
import { decideRoute, RouteInput } from '../route-decision';
import { ROUTER_TABLE } from '../router-table.constants';
import { PrivacyLevel, RouteTaken } from '../router.types';

/**
 * RO1 D (M12-6): Strict sent `zdr: true, data_collection: deny` and was served by OpenAI. On
 * OpenRouter's zero-retention list OpenAI's endpoints keep flagged requests for a safety review
 * (`safety_retention: true`), and `zdr` alone lets them serve. Strict is now pinned with
 * `provider.only` to the endpoints that keep nothing; a model with none stays direct.
 */

// The shape of OpenRouter's `GET /endpoints/zdr` rows (the fields the check reads).
const ZDR_ROWS = [
  {
    model_id: 'openai/gpt-5.4',
    tag: 'openai',
    provider_name: 'OpenAI',
    safety_retention: true,
  },
  {
    model_id: 'openai/gpt-5.4',
    tag: 'openai/flex',
    provider_name: 'OpenAI',
    safety_retention: true,
  },
  {
    model_id: 'openai/gpt-5.4',
    tag: 'azure',
    provider_name: 'Azure',
    safety_retention: false,
  },
  {
    model_id: 'openai/gpt-5.4-mini',
    tag: 'openai',
    provider_name: 'OpenAI',
    safety_retention: true,
  },
  {
    model_id: 'anthropic/claude-sonnet-5.5',
    tag: 'google-vertex/global',
    provider_name: 'Google',
    safety_retention: false,
  },
  {
    model_id: 'anthropic/claude-sonnet-5.5',
    tag: 'amazon-bedrock',
    provider_name: 'Amazon Bedrock',
    safety_retention: false,
  },
  // Not a promise: a missing flag, and a tag that isn't one.
  { model_id: 'x/unflagged', tag: 'somewhere', provider_name: 'Somewhere' },
  {
    model_id: 'x/bad-tag',
    tag: 'a b; c',
    provider_name: 'Bad',
    safety_retention: false,
  },
];

const pins = strictProvidersFrom(ZDR_ROWS);

const input = (overrides: Partial<RouteInput> = {}): RouteInput => ({
  jobId: 'whatsapp-agent-step',
  resolvedModel: 'gpt-5.4',
  resolvedSource: 'prompt',
  privacy: PrivacyLevel.STRICT,
  modelChoice: { mode: 'standard' },
  routerEnabled: true,
  jobsOn: new Set(['whatsapp-agent-step']),
  sendAllDirect: false,
  unavailable: {
    expired: new Set(),
    noStrictProvider: new Set(),
    strictProviders: pins,
  },
  ...overrides,
});

describe('Strict provider pinning (RO1 D)', () => {
  it('lists only endpoints that keep nothing, by model', () => {
    expect(pins.get('openai/gpt-5.4')).toEqual([
      { tag: 'azure', name: 'Azure' },
    ]);
    expect(pins.get('openai/gpt-5.4-mini')).toBeUndefined();
    expect(pins.get('anthropic/claude-sonnet-5.5')?.map((p) => p.tag)).toEqual([
      'google-vertex/global',
      'amazon-bedrock',
    ]);
    expect(pins.has('x/unflagged')).toBe(false);
    expect(pins.has('x/bad-tag')).toBe(false);
  });

  it('flags a Strict model whose only endpoints keep requests for review', () => {
    const findings = assessRouterModels(
      [
        {
          model: 'openai/gpt-5.4-mini',
          levels: new Set([PrivacyLevel.STRICT]),
          where: new Set(['job a']),
        },
        {
          model: 'openai/gpt-5.4',
          levels: new Set([PrivacyLevel.STRICT]),
          where: new Set(['job b']),
        },
      ],
      {
        models: new Map([
          ['openai/gpt-5.4-mini', null],
          ['openai/gpt-5.4', null],
        ]),
        // Both are on the zero-retention list; only one has an endpoint that keeps nothing.
        zeroRetention: new Set(['openai/gpt-5.4-mini', 'openai/gpt-5.4']),
        strictProviders: pins,
      },
      new Date('2026-12-17'),
    );
    expect(findings.map((f) => [f.model, f.status])).toEqual([
      ['openai/gpt-5.4-mini', 'no_provider'],
    ]);
  });

  it('pins Strict with provider.only, and leaves the other levels as they were', () => {
    expect(openRouterProviderPrefs(PrivacyLevel.STRICT, ['azure'])).toEqual({
      zdr: true,
      data_collection: 'deny',
      only: ['azure'],
    });
    expect(openRouterProviderPrefs(PrivacyLevel.STANDARD, ['azure'])).toEqual({
      data_collection: 'deny',
    });
    expect(openRouterProviderPrefs(PrivacyLevel.OPEN, ['azure'])).toEqual({});
  });

  it('routes a Strict call pinned, and keeps one with no pin on today’s path', () => {
    const pinned = decideRoute(input());
    expect(pinned.route).toBe(RouteTaken.OPENROUTER);
    expect(pinned.providerPrefs).toMatchObject({ only: ['azure'] });

    const unpinned = decideRoute(input({ resolvedModel: 'gpt-5.4-mini' }));
    expect(unpinned.route).toBe(RouteTaken.DIRECT);
    expect(unpinned.strictUnpinned).toBe(true);
    expect(unpinned.providerPrefs).toBeUndefined();

    // The check hasn't listed any providers yet: nothing goes through OpenRouter at Strict.
    const unknown = decideRoute(
      input({
        unavailable: { expired: new Set(), noStrictProvider: new Set() },
      }),
    );
    expect(unknown.route).toBe(RouteTaken.DIRECT);

    const standard = decideRoute(
      input({ privacy: PrivacyLevel.STANDARD, resolvedModel: 'gpt-5.4-mini' }),
    );
    expect(standard.route).toBe(RouteTaken.OPENROUTER);
  });

  it('never routes a Strict call unpinned, for any job in the router table', () => {
    for (const job of ROUTER_TABLE.filter((j) => j.path === 'openrouter')) {
      for (const strictProviders of [pins, new Map()]) {
        const decision = decideRoute(
          input({
            jobId: job.id,
            jobsOn: new Set([job.id]),
            resolvedModel: 'gpt-5.4-mini',
            unavailable: {
              expired: new Set(),
              noStrictProvider: new Set(),
              strictProviders,
            },
          }),
        );
        if (decision.route === RouteTaken.OPENROUTER) {
          expect([
            job.id,
            (decision.providerPrefs as any)?.only?.length > 0,
          ]).toEqual([job.id, true]);
        }
      }
    }
  });

  it('reads the stored lists defensively', () => {
    const lists = asUnavailableModels({
      expired: [],
      noStrictProvider: [],
      strictProviders: {
        'openai/gpt-5.4': [
          { tag: 'azure', name: 'Azure' },
          { tag: '; drop', name: 'x' },
        ],
        'x/none': 'nope',
      },
    });
    expect(lists.strictProviders?.get('openai/gpt-5.4')).toEqual([
      { tag: 'azure', name: 'Azure' },
    ]);
    expect(lists.strictProviders?.has('x/none')).toBe(false);
    // Lists stored before RO1 have none: read as unknown, never as "anything goes".
    expect(
      asUnavailableModels({ expired: [] }).strictProviders,
    ).toBeUndefined();
  });

  it('matches who served a call by name or by tag', () => {
    const azure = pins.get('openai/gpt-5.4')!;
    expect(servedByStrictProvider('Azure', azure)).toBe(true);
    expect(servedByStrictProvider('azure', azure)).toBe(true);
    expect(servedByStrictProvider('OpenAI', azure)).toBe(false);
    expect(servedByStrictProvider(null, azure)).toBe(false);
    const vertex = pins.get('anthropic/claude-sonnet-5.5')!;
    expect(servedByStrictProvider('google-vertex', vertex)).toBe(true);
    expect(servedByStrictProvider('Google', vertex)).toBe(true);
  });

  it('alerts hourly when a Strict call was served outside the list, with counts only', async () => {
    const emit = jest.fn();
    const service = new ModelRouterCheckService(
      {
        query: jest.fn(async () => [
          { model: 'gpt-5.4', provider: 'Azure', calls: '7' },
          { model: 'gpt-5.4', provider: 'OpenAI', calls: '2' },
        ]),
      } as any,
      {
        unavailableModels: async () => ({
          expired: new Set(),
          noStrictProvider: new Set(),
          strictProviders: pins,
        }),
      } as any,
      { emit } as any,
    );
    const outside = await service.checkStrictProviders(
      new Date('2026-12-17T10:00:00Z'),
    );
    expect(outside.map((r: any) => r.provider)).toEqual(['OpenAI']);
    expect(emit).toHaveBeenCalledTimes(1);
    const message = emit.mock.calls[0][1].message as string;
    expect(message).toBe('openai/gpt-5.4 served by OpenAI (2 calls)');
  });

  it('names Ally to OpenRouter on every routed call', () => {
    const factory = new AgentLlmProviderFactory({} as any);
    const provider: any = factory.createForRoute(
      {
        route: RouteTaken.OPENROUTER,
        privacy: PrivacyLevel.STRICT,
        model: 'gpt-5.4',
        openRouterModel: 'openai/gpt-5.4',
        providerPrefs: openRouterProviderPrefs(PrivacyLevel.STRICT, ['azure']),
      } as any,
      'openai',
      { apiKey: 'sk-or-test', baseUrl: 'https://openrouter.example/api/v1' },
    );
    expect(provider.compatible.defaultHeaders).toEqual(OPENROUTER_APP_HEADERS);
    expect(OPENROUTER_APP_HEADERS).toEqual({
      'HTTP-Referer': 'https://helloally.ai',
      'X-OpenRouter-Title': 'Ally',
      'X-Title': 'Ally',
    });
    expect(provider.compatible.extraBody.provider).toMatchObject({
      only: ['azure'],
    });
  });
});
