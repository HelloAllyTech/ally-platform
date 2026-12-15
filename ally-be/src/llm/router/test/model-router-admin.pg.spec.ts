import { DataSource } from 'typeorm';
import { CryptoService } from 'src/common/service/crypto.service';
import { GlobalSettings } from 'src/settings/entity/global-settings.entity';
import { GlobalSettingsRepository } from 'src/settings/repository/global-settings.repository';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import {
  MODEL_ROUTER_ALLOWLIST_SETTING,
  MODEL_ROUTER_JOBS_SETTING,
  MODEL_ROUTER_MAP_SETTING,
  ModelRouterConfigService,
} from '../model-router-config.service';
import {
  MODEL_ROUTER_KEY_SETTING,
  ModelRouterKeyService,
} from '../model-router-key.service';
import { ModelRouterSettingsService } from '../model-router-settings.service';

const KEY = `sk-or-v1-${'a'.repeat(36)}WXYZ`; // fake, built so no scanner mistakes it for a key
const ROWS = [
  MODEL_ROUTER_MAP_SETTING,
  MODEL_ROUTER_JOBS_SETTING,
  MODEL_ROUTER_ALLOWLIST_SETTING,
  MODEL_ROUTER_KEY_SETTING,
];

/**
 * MESH1: Assistants admin → Models & routing on real Postgres. What an admin saves lands in
 * `global_settings` (the key only encrypted), and a fresh process routes by it.
 */
describePg('MESH1 Models & routing settings (Postgres)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await openTestDataSource([GlobalSettings]);
  });
  beforeEach(async () => {
    await dataSource.query(`DELETE FROM global_settings WHERE name = ANY($1)`, [
      ROWS,
    ]);
  });
  afterAll(async () => {
    await dataSource.query(`DELETE FROM global_settings WHERE name = ANY($1)`, [
      ROWS,
    ]);
    await closeTestDataSource(dataSource);
  });

  /** One process: its own caches, as a new ally-be instance would have. */
  const process = () => {
    const env: Record<string, string> = {
      MODEL_ROUTER_ENABLED: 'true',
      MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY: 'b'.repeat(64),
    };
    const config = { get: (k: string) => env[k] };
    const repo = new GlobalSettingsRepository(dataSource);
    const routerConfig = new ModelRouterConfigService(config as any, repo);
    const keys = new ModelRouterKeyService(
      config as any,
      repo,
      new CryptoService({} as any),
    );
    const settings = new ModelRouterSettingsService(
      config as any,
      repo,
      dataSource,
      routerConfig,
      keys,
    );
    return { routerConfig, keys, settings };
  };

  it('stores what an admin saves, and a fresh process routes by it', async () => {
    const admin = process();
    await admin.keys.set(KEY, 5);
    await admin.routerConfig.setAllowlist(
      ['openai/gpt-5.4', 'openai/gpt-5.4-mini'],
      5,
    );
    await admin.routerConfig.setJobModels(
      'whatsapp-agent-step',
      { model: 'openai/gpt-5.4' },
      5,
    );
    await admin.routerConfig.setJobOn('whatsapp-agent-step', true, 5);

    const rows: Array<{ name: string; value: any; updatedBy: number }> =
      await dataSource.query(
        `SELECT name, value, "updatedBy" FROM global_settings WHERE name = ANY($1)`,
        [ROWS],
      );
    expect(rows.map((r) => r.name).sort()).toEqual([...ROWS].sort());
    expect(rows.every((r) => r.updatedBy === 5)).toBe(true);
    // The key is stored only encrypted.
    expect(JSON.stringify(rows)).not.toContain(KEY);

    const next = process();
    const state = await next.settings.routing();
    expect(state.routerEnabled).toBe(true);
    expect([...state.jobsOn]).toEqual(['whatsapp-agent-step']);
    expect(state.table?.get('whatsapp-agent-step')?.model).toBe(
      'openai/gpt-5.4',
    );
    expect(state.mapped?.has('whatsapp-agent-step')).toBe(true);
    expect(state.allowlist).toEqual(['openai/gpt-5.4', 'openai/gpt-5.4-mini']);
    expect((await next.settings.openRouter()).apiKey).toBe(KEY);
  });

  it('with the key removed, the router stays on today’s path', async () => {
    const admin = process();
    await admin.keys.set(KEY, 5);
    await admin.keys.remove(5);
    expect((await process().settings.routing()).routerEnabled).toBe(false);
  });
});
