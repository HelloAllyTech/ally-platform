import { BadRequestException } from '@nestjs/common';
import { CryptoService } from 'src/common/service/crypto.service';
import {
  MODEL_ROUTER_KEY_SETTING,
  ModelRouterKeyService,
} from '../model-router-key.service';

const ENCRYPTION_KEY = 'a'.repeat(64);
const KEY = `sk-or-v1-${'a'.repeat(36)}WXYZ`; // fake, built so no scanner mistakes it for a key

const build = (env: Record<string, string | undefined> = {}) => {
  const rows = new Map<string, { id: string; name: string; value: any }>();
  const repo = {
    findOne: jest.fn(async ({ where }: any) => rows.get(where.name) ?? null),
    update: jest.fn(async ({ id }: any, patch: any) => {
      for (const row of rows.values())
        if (row.id === id) row.value = patch.value;
    }),
    create: jest.fn((row: any) => row),
    save: jest.fn(async (row: any) =>
      rows.set(row.name, { id: row.name, ...row }),
    ),
    delete: jest.fn(async ({ name }: any) => rows.delete(name)),
  };
  const config = {
    get: (k: string) =>
      ({ MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY: ENCRYPTION_KEY, ...env })[k],
  };
  const service = new ModelRouterKeyService(
    config as any,
    repo as any,
    new CryptoService({} as any),
  );
  return { service, rows };
};

describe('MESH1 OpenRouter key set from Assistants admin', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('stores the key encrypted, shows only its last 4, and uses it', async () => {
    const { service, rows } = build();
    const status = await service.set(KEY, 9);

    expect(status).toMatchObject({ source: 'screen', last4: 'WXYZ', setBy: 9 });
    expect(JSON.stringify(status)).not.toContain(KEY);
    const stored = rows.get(MODEL_ROUTER_KEY_SETTING)!.value;
    expect(stored.enc).toMatch(/^mrenc:v1:/);
    expect(JSON.stringify(stored)).not.toContain(KEY);
    expect(await service.apiKey()).toBe(KEY);

    // A fresh process (no cache) decrypts it from the row.
    const again = new ModelRouterKeyService(
      (service as any).config,
      (service as any).globalSettings,
      new CryptoService({} as any),
    );
    expect(await again.apiKey()).toBe(KEY);
  });

  it('falls back to the server key, then none', async () => {
    expect(
      await build({
        OPENROUTER_API_KEY: 'sk-env-key-0000000000001234',
      }).service.status(),
    ).toMatchObject({
      source: 'env',
      last4: '1234',
    });
    const { service } = build();
    expect(await service.status()).toMatchObject({
      source: 'none',
      last4: null,
    });
    expect(await service.apiKey()).toBeUndefined();
  });

  it('removing the screen key goes back to the server key', async () => {
    const { service } = build({
      OPENROUTER_API_KEY: 'sk-env-key-0000000000001234',
    });
    await service.set(KEY, 1);
    await service.remove(1);
    expect(await service.apiKey()).toBe('sk-env-key-0000000000001234');
  });

  it('refuses a key it cannot store, or one that is not a key', async () => {
    await expect(
      build({
        MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY: '',
        WHATSAPP_CREDENTIALS_ENCRYPTION_KEY: '',
      }).service.set(KEY, 1),
    ).rejects.toThrow(/cannot store keys/);
    await expect(build().service.set('short key', 1)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('tests the key against OpenRouter and returns credit figures only', async () => {
    const { service } = build();
    await service.set(KEY, 1);
    const calls: Array<{ url: string; auth: string }> = [];
    global.fetch = jest.fn(async (url: string, init: any) => {
      calls.push({ url, auth: init.headers.Authorization });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            label: 'mesh1-bench',
            limit: 30,
            usage: 4.5,
            limit_remaining: 25.5,
          },
        }),
      } as Response;
    }) as any;
    const result = await service.test();
    expect(calls).toEqual([
      { url: 'https://openrouter.ai/api/v1/key', auth: `Bearer ${KEY}` },
    ]);
    expect(result).toEqual({
      ok: true,
      limit: 30,
      usage: 4.5,
      remaining: 25.5,
    });
    expect(JSON.stringify(result)).not.toContain(KEY);
  });

  it('says plainly when OpenRouter refuses the key', async () => {
    const { service } = build();
    await service.set(KEY, 1);
    global.fetch = jest.fn(async () => ({ ok: false, status: 401 })) as any;
    expect(await service.test()).toMatchObject({
      ok: false,
      error: 'OpenRouter refused this key.',
    });
  });
});
