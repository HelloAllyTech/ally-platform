import { ModelRouterSettingsService } from '../model-router-settings.service';
import { routerJob } from '../router-table.constants';

/** MESH1: the one read a routing decision makes, with Assistants admin's settings. */
describe('ModelRouterSettingsService.routing', () => {
  const build = (opts: { enabled?: boolean; key?: string } = {}) => {
    const repo = { findOne: jest.fn(async () => null) };
    const agent = routerJob('whatsapp-agent-step')!;
    const routerConfig = {
      config: jest.fn(async () => ({
        overrides: new Map([
          [agent.id, { model: 'openai/gpt-5.4', setBy: 1, setAt: '' }],
          [
            'checkup-judge',
            { fallbackModel: 'openai/gpt-5.4', setBy: 1, setAt: '' },
          ],
        ]),
      })),
      table: jest.fn(async () => [{ ...agent, model: 'openai/gpt-5.4' }]),
      jobsOn: jest.fn(async () => new Set(['whatsapp-agent-step'])),
      allowlist: jest.fn(async () => ['openai/gpt-5.4']),
    };
    const keys = { apiKey: jest.fn(async () => opts.key) };
    const service = new ModelRouterSettingsService(
      {
        get: (k: string) =>
          ({ MODEL_ROUTER_ENABLED: opts.enabled ? 'true' : 'false' })[k],
      } as any,
      repo as any,
      {} as any,
      routerConfig as any,
      keys as any,
    );
    return { service, repo, routerConfig, keys };
  };

  it('reads nothing past the env switch while the router is off', async () => {
    const { service, repo, routerConfig, keys } = build({ key: 'sk-or-1' });
    const state = await service.routing();
    expect(state).toMatchObject({ routerEnabled: false, sendAllDirect: false });
    expect(state.jobsOn.size).toBe(0);
    expect(repo.findOne).not.toHaveBeenCalled();
    expect(routerConfig.config).not.toHaveBeenCalled();
    expect(keys.apiKey).not.toHaveBeenCalled();
  });

  it('stays on today’s path with the router on but no key set', async () => {
    const { service } = build({ enabled: true });
    expect((await service.routing()).routerEnabled).toBe(false);
  });

  it('gives the screen’s jobs, table, mapped jobs and model list', async () => {
    const { service } = build({ enabled: true, key: 'sk-or-1' });
    const state = await service.routing();
    expect(state.routerEnabled).toBe(true);
    expect([...state.jobsOn]).toEqual(['whatsapp-agent-step']);
    expect(state.table?.get('whatsapp-agent-step')?.model).toBe(
      'openai/gpt-5.4',
    );
    // Only a standard model set on the screen wins over the prompt row.
    expect([...(state.mapped ?? [])]).toEqual(['whatsapp-agent-step']);
    expect(state.allowlist).toEqual(['openai/gpt-5.4']);
  });

  it('hands the screen key to the OpenRouter adapter', async () => {
    const { service } = build({ enabled: true, key: 'sk-or-1' });
    expect(await service.openRouter()).toEqual({
      apiKey: 'sk-or-1',
      baseUrl: 'https://openrouter.ai/api/v1',
    });
  });
});
