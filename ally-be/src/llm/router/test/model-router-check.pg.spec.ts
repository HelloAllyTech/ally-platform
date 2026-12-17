import { DataSource } from 'typeorm';
import { ModelCall } from 'src/llm/entity/model-call.entity';
import { GlobalSettings } from 'src/settings/entity/global-settings.entity';
import { GlobalSettingsRepository } from 'src/settings/repository/global-settings.repository';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { ModelRouterCheckService } from '../model-router-check.service';
import {
  MODEL_ROUTER_MODELS_SETTING,
  ModelRouterSettingsService,
} from '../model-router-settings.service';
import { BUILDER_MODEL_ALLOWLIST } from '../openrouter-model';

/**
 * MESH1: the daily model check against a stubbed OpenRouter, on real Postgres: it stores the
 * models the router must stop sending, and the router's settings read them back.
 */
describePg('MESH1 model check (Postgres)', () => {
  let dataSource: DataSource;
  const realFetch = global.fetch;

  beforeAll(async () => {
    dataSource = await openTestDataSource([ModelCall, GlobalSettings]);
  });
  beforeEach(async () => {
    await dataSource.query(`TRUNCATE model_calls`);
    await dataSource.query(`DELETE FROM global_settings WHERE name = $1`, [
      MODEL_ROUTER_MODELS_SETTING,
    ]);
  });
  afterEach(() => {
    global.fetch = realFetch;
  });
  afterAll(() => closeTestDataSource(dataSource));

  const build = () => {
    const config = {
      get: (key: string) =>
        key === 'OPENROUTER_API_KEY' ? 'test-key-not-real' : undefined,
    };
    const settings = new ModelRouterSettingsService(
      config as any,
      new GlobalSettingsRepository(dataSource),
      dataSource,
    );
    const events = { emit: jest.fn() };
    const check = new ModelRouterCheckService(
      dataSource,
      settings,
      events as any,
    );
    return { settings, check, events };
  };

  const stubOpenRouter = (opts: { expired: string; noZdr: string }) => {
    const models = BUILDER_MODEL_ALLOWLIST.map((id) => ({
      id,
      expiration_date: id === opts.expired ? '2026-12-01' : null,
    }));
    const zdr = BUILDER_MODEL_ALLOWLIST.filter((id) => id !== opts.noZdr).map(
      // RO1 D: today's `/endpoints/zdr` shape; only `safety_retention: false` counts as Strict.
      (model_id) => ({
        model_id,
        tag: 'azure',
        provider_name: 'Azure',
        safety_retention: false,
      }),
    );
    const urls: string[] = [];
    global.fetch = jest.fn(async (url: string) => {
      urls.push(url);
      const data = url.endsWith('/models') ? models : zdr;
      return { ok: true, json: async () => ({ data }) } as Response;
    }) as any;
    return urls;
  };

  it('stores the expired and no-Strict-provider models, which the router then refuses', async () => {
    const urls = stubOpenRouter({
      expired: 'openai/gpt-5.4',
      noZdr: 'anthropic/claude-sonnet-5.5',
    });
    const { check, events } = build();

    const findings = await check.checkModels(new Date('2026-12-14T03:00:00Z'));

    expect(urls).toEqual([
      'https://openrouter.ai/api/v1/models',
      'https://openrouter.ai/api/v1/endpoints/zdr',
    ]);
    expect(findings.map((f) => `${f.status}:${f.model}`).sort()).toEqual([
      'gone:openai/gpt-5.4',
      'no_provider:anthropic/claude-sonnet-5.5',
    ]);
    const lists = await build().settings.unavailableModels();
    expect([...lists.expired]).toEqual(['openai/gpt-5.4']);
    expect([...lists.noStrictProvider]).toEqual([
      'anthropic/claude-sonnet-5.5',
    ]);
    expect(events.emit).toHaveBeenCalledTimes(1);
    // The key is never sent to OpenRouter's public lists, nor put in the alert.
    expect(JSON.stringify(events.emit.mock.calls)).not.toContain(
      'test-key-not-real',
    );
  });

  it('clears the lists when every model is current again', async () => {
    stubOpenRouter({ expired: 'openai/gpt-5.4', noZdr: 'none' });
    await build().check.checkModels(new Date('2026-12-14T03:00:00Z'));
    stubOpenRouter({ expired: 'none', noZdr: 'none' });
    await build().check.checkModels(new Date('2026-12-15T03:00:00Z'));
    const lists = await build().settings.unavailableModels();
    expect(lists.expired.size).toBe(0);
  });

  it('keeps the stored lists when OpenRouter cannot be read, and alerts', async () => {
    stubOpenRouter({ expired: 'openai/gpt-5.4', noZdr: 'none' });
    await build().check.checkModels(new Date('2026-12-14T03:00:00Z'));
    global.fetch = jest.fn(async () => ({ ok: false, status: 502 })) as any;
    const { check, events } = build();
    expect(await check.checkModels(new Date('2026-12-15T03:00:00Z'))).toEqual(
      [],
    );
    expect(events.emit).toHaveBeenCalledTimes(1);
    const lists = await build().settings.unavailableModels();
    expect([...lists.expired]).toEqual(['openai/gpt-5.4']);
  });
});
