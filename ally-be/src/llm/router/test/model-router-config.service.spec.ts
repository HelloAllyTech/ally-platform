import { BadRequestException } from '@nestjs/common';
import {
  effectiveJob,
  MODEL_ROUTER_ALLOWLIST_SETTING,
  MODEL_ROUTER_JOBS_SETTING,
  MODEL_ROUTER_MAP_SETTING,
  ModelRouterConfigService,
  parseRouterConfig,
} from '../model-router-config.service';
import { BUILDER_MODEL_ALLOWLIST } from '../openrouter-model';
import { routerJob } from '../router-table.constants';

/** An in-memory `global_settings` with the repository calls the service uses. */
const memoryRepo = () => {
  const rows = new Map<string, { id: string; name: string; value: any }>();
  return {
    rows,
    find: jest.fn(async ({ where }: { where: Array<{ name: string }> }) =>
      where.map((w) => rows.get(w.name)).filter(Boolean),
    ),
    findOne: jest.fn(
      async ({ where }: { where: { name: string } }) =>
        rows.get(where.name) ?? null,
    ),
    update: jest.fn(async ({ id }: { id: string }, patch: { value: any }) => {
      for (const row of rows.values())
        if (row.id === id) row.value = patch.value;
    }),
    create: jest.fn((row: any) => row),
    save: jest.fn(async (row: any) => {
      rows.set(row.name, { id: row.name, ...row });
    }),
  };
};

const build = (env: Record<string, string> = {}) => {
  const repo = memoryRepo();
  const service = new ModelRouterConfigService(
    { get: (k: string) => env[k] } as any,
    repo as any,
  );
  return { service, repo };
};

describe('MESH1 router settings from Assistants admin', () => {
  it('starts from the code: no overrides, the env job list, the code model list', async () => {
    const { service } = build({
      MODEL_ROUTER_JOBS: 'whatsapp-agent-step, checkup-judge',
    });
    expect(await service.jobsOn()).toEqual(
      new Set(['whatsapp-agent-step', 'checkup-judge']),
    );
    expect(await service.allowlist()).toBe(BUILDER_MODEL_ALLOWLIST);
    expect((await service.job('whatsapp-agent-step'))?.model).toBeNull();
  });

  it('maps a job to a standard and fallback model from the list, and resets it', async () => {
    const { service, repo } = build();
    const job = await service.setJobModels(
      'whatsapp-agent-step',
      { model: 'gpt-5.4', fallbackModel: 'openai/gpt-5.4-mini' },
      7,
    );
    expect(job.model).toBe('openai/gpt-5.4');
    expect(job.fallbackModel).toBe('openai/gpt-5.4-mini');
    expect(
      repo.rows.get(MODEL_ROUTER_MAP_SETTING)?.value['whatsapp-agent-step'],
    ).toMatchObject({
      model: 'openai/gpt-5.4',
      setBy: 7,
    });
    expect((await service.job('whatsapp-agent-step'))?.model).toBe(
      'openai/gpt-5.4',
    );

    await service.resetJob('whatsapp-agent-step', 7);
    expect((await service.job('whatsapp-agent-step'))?.model).toBeNull();
  });

  it('refuses a model that is not on the list', async () => {
    const { service } = build();
    await expect(
      service.setJobModels(
        'whatsapp-agent-step',
        { model: 'mistralai/some-model' },
        1,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('never changes a crisis or safety job, or one that stays with its vendor', async () => {
    const { service } = build();
    for (const id of [
      'whatsapp-crisis-classify',
      'apply-safety-judge',
      'output-screen',
      'knowledge-search-embedding',
    ]) {
      await expect(
        service.setJobModels(id, { model: 'openai/gpt-5.4' }, 1),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('ignores a stored override on a crisis job (only code changes those)', () => {
    const config = parseRouterConfig(
      {
        'whatsapp-crisis-classify': { model: 'openai/gpt-5.4-mini', setBy: 1 },
      },
      null,
      null,
    );
    expect(config.overrides.size).toBe(0);
    const crisis = routerJob('whatsapp-crisis-classify')!;
    expect(
      effectiveJob(
        crisis,
        new Map([[crisis.id, { model: 'x', setBy: 1, setAt: '' }]]),
      ),
    ).toBe(crisis);
  });

  it('switches a job onto OpenRouter; the saved list then wins over the env', async () => {
    const { service, repo } = build({ MODEL_ROUTER_JOBS: 'checkup-judge' });
    await service.setJobOn('whatsapp-agent-step', true, 3);
    expect(await service.jobsOn()).toEqual(
      new Set(['checkup-judge', 'whatsapp-agent-step']),
    );
    await service.setJobOn('checkup-judge', false, 3);
    expect(repo.rows.get(MODEL_ROUTER_JOBS_SETTING)?.value.jobs).toEqual([
      'whatsapp-agent-step',
    ]);
    await expect(
      service.setJobOn('knowledge-search-embedding', true, 3),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('saves the model list, never with openrouter/auto, never leaving a mapped job without its model', async () => {
    const { service, repo } = build();
    await expect(
      service.setAllowlist(['openai/gpt-5.4', 'openrouter/auto'], 1),
    ).rejects.toBeInstanceOf(BadRequestException);

    await service.setJobModels(
      'chatbot-memory-check',
      { model: 'openai/gpt-5.4' },
      1,
    );
    await expect(
      service.setAllowlist(['openai/gpt-5.4-mini'], 1),
    ).rejects.toThrow(/chatbot-memory-check/);

    const list = await service.setAllowlist(
      ['gpt-5.4', 'anthropic/claude-haiku-5.5', 'openai/gpt-5.4'],
      1,
    );
    expect(list).toEqual(['anthropic/claude-haiku-5.5', 'openai/gpt-5.4']);
    expect(repo.rows.get(MODEL_ROUTER_ALLOWLIST_SETTING)?.value.models).toEqual(
      list,
    );
    expect(await service.allowlist()).toEqual(list);
  });

  it('keeps the last known settings when the database read fails', async () => {
    const { service, repo } = build();
    await service.setJobOn('whatsapp-agent-step', true, 1);
    await service.jobsOn();
    repo.find.mockRejectedValueOnce(new Error('db down'));
    (service as any).cache.at = 0;
    expect(await service.jobsOn()).toEqual(new Set(['whatsapp-agent-step']));
  });
});
