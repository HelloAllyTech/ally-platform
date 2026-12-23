import type { AxiosInstance } from 'axios';
import {
  EXEC_COMMAND,
  IncusAnalyzeRuntime,
  instanceSpec,
} from '../incus-runtime';
import { runtimeFromEnv } from '../analyze.service';

/** A fake Incus REST API: records every call, answers as Incus does. */
function fakeIncus(stdout: string, opts: { execFails?: boolean } = {}) {
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];
  const ok = (data: unknown) => Promise.resolve({ status: 200, data });
  const op = (id = 'op') =>
    ok({ operation: `/1.0/operations/${id}`, metadata: { id } });
  const http = {
    post: (url: string, body?: unknown) => {
      calls.push({ method: 'POST', url, body });
      if (url.includes('/exec')) return op('exec1');
      if (url.includes('/files')) return ok({});
      return op('create');
    },
    put: (url: string, body?: unknown) => {
      calls.push({ method: 'PUT', url, body });
      return op('state');
    },
    get: (url: string) => {
      calls.push({ method: 'GET', url });
      if (url.includes('/wait'))
        return ok({
          metadata: {
            status_code: opts.execFails && url.includes('exec1') ? 400 : 200,
          },
        });
      return ok(stdout);
    },
  } as unknown as AxiosInstance;
  return { http, calls };
}

const CFG = {
  url: 'https://incus.local:8443',
  cert: 'c',
  key: 'k',
  project: 'sandbox',
  imageAlias: 'ally-analyze-1',
};

describe('AF3-X the Incus runtime (Stop 1: Incus container)', () => {
  it('makes an ephemeral, unprivileged container with no network device and the same limits', () => {
    const spec = instanceSpec('analyze-x', 'ally-analyze-1');
    expect(spec.ephemeral).toBe(true);
    expect(spec.profiles).toEqual([]);
    expect(
      Object.values(spec.devices).some(
        (d) => (d as { type: string }).type === 'nic',
      ),
    ).toBe(false);
    expect(spec.config).toMatchObject({
      'limits.cpu': '1',
      'limits.memory': '512MiB',
      'limits.processes': '64',
      'security.privileged': 'false',
      'security.nesting': 'false',
    });
  });

  it('runs one request: create, start, push, exec as 65534, read stdout, then stop (delete)', async () => {
    const { http, calls } = fakeIncus(
      JSON.stringify({
        ok: true,
        error: null,
        numbers: { n: 2 },
        tables: [],
        charts: [],
        log: '',
        ms: 5,
      }),
    );
    const rt = new IncusAnalyzeRuntime(CFG, http);
    const r = await rt.run({ code: 'x', files: {} }, { runId: 'run-1' });
    expect(r).toMatchObject({ ok: true, numbers: { n: 2 } });
    const urls = calls.map((c) => `${c.method} ${c.url.split('?')[0]}`);
    expect(urls[0]).toBe('POST /1.0/instances');
    expect(calls.every((c) => c.url.includes('project=sandbox'))).toBe(true);
    const exec = calls.find((c) => c.url.includes('/exec'))!;
    expect(exec.body).toMatchObject({
      command: EXEC_COMMAND,
      user: 65534,
      'record-output': true,
    });
    const last = calls[calls.length - 1];
    expect(last).toMatchObject({
      method: 'PUT',
      body: { action: 'stop', force: true },
    });
  });

  it('calls a run that never finishes a timeout, and still stops the container', async () => {
    const { http, calls } = fakeIncus('', { execFails: true });
    const r = await new IncusAnalyzeRuntime(CFG, http).run(
      { code: 'x', files: {} },
      { runId: 'r2' },
    );
    expect(r.error).toBe('timeout');
    expect(calls[calls.length - 1].body).toMatchObject({ action: 'stop' });
  });

  it('is picked by ANALYZE_RUNTIME=incus only with its certificate; off in production by default', () => {
    expect(
      runtimeFromEnv({ ANALYZE_RUNTIME: 'incus' } as NodeJS.ProcessEnv),
    ).toBeNull();
    const rt = runtimeFromEnv({
      ANALYZE_RUNTIME: 'incus',
      ANALYZE_INCUS_URL: 'https://x:8443',
      ANALYZE_INCUS_CERT: Buffer.from('c').toString('base64'),
      ANALYZE_INCUS_KEY: Buffer.from('k').toString('base64'),
    } as NodeJS.ProcessEnv);
    expect(rt?.name).toBe('incus');
    expect(
      runtimeFromEnv({ NODE_ENV: 'production' } as NodeJS.ProcessEnv),
    ).toBeNull();
    expect(
      runtimeFromEnv({ NODE_ENV: 'development' } as NodeJS.ProcessEnv)?.name,
    ).toBe('docker');
  });
});
