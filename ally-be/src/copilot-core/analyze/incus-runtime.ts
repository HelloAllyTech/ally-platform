import axios, { AxiosInstance } from 'axios';
import { Agent } from 'https';
import {
  AnalyzeRuntime,
  failed,
  MAX_RESULT_BYTES,
  parseResult,
  RunGate,
  RUNTIME_WALL_MS,
} from './analyze-runtime';
import type { SandboxPayload, SandboxResult } from './analyze.types';

/**
 * AF3-X step 2, Stop 1's pick (23 Dec 2026): the servers' runtime, an Incus container
 * (SANDBOX-CHOICE.md, SANDBOX.md "On our servers").
 *
 * Each run is a fresh **ephemeral** container in the `sandbox` project, made from the same image
 * Docker runs (an OCI image added to Incus under the alias `ally-analyze-1`), with the same
 * limits: no network device, 1 CPU, 512 MiB, 64 processes, a small root disk, unprivileged (the
 * project refuses privileged containers and NICs). The request goes in as a file, the runner
 * reads it on stdin, its answer comes back as the exec's recorded stdout, and the container is
 * deleted. ally-be reaches Incus over HTTPS with a client certificate restricted to that project.
 */
export interface IncusConfig {
  url: string;
  cert: string;
  key: string;
  ca?: string;
  project: string;
  imageAlias: string;
}

export function incusConfigFromEnv(env = process.env): IncusConfig | null {
  const url = env.ANALYZE_INCUS_URL;
  const cert = env.ANALYZE_INCUS_CERT;
  const key = env.ANALYZE_INCUS_KEY;
  if (!url || !cert || !key) return null;
  return {
    url,
    cert: Buffer.from(cert, 'base64').toString('utf8'),
    key: Buffer.from(key, 'base64').toString('utf8'),
    ca: env.ANALYZE_INCUS_CA
      ? Buffer.from(env.ANALYZE_INCUS_CA, 'base64').toString('utf8')
      : undefined,
    project: env.ANALYZE_INCUS_PROJECT || 'sandbox',
    imageAlias: env.ANALYZE_INCUS_IMAGE || 'ally-analyze-1',
  };
}

/** The container each run gets: the same limits Docker's flags set (DOCKER_FLAGS). */
export function instanceSpec(name: string, imageAlias: string) {
  return {
    name,
    type: 'container',
    ephemeral: true,
    source: { type: 'image', alias: imageAlias },
    profiles: [],
    config: {
      'limits.cpu': '1',
      'limits.memory': '512MiB',
      'limits.memory.swap': 'false',
      'limits.processes': '64',
      'security.privileged': 'false',
      'security.idmap.isolated': 'true',
      'security.nesting': 'false',
      'security.syscalls.intercept.mknod': 'false',
      'boot.autostart': 'false',
    },
    devices: {
      // No eth0: the container has no network device at all.
      root: { type: 'disk', path: '/', pool: 'sandbox', size: '256MiB' },
    },
  };
}

/** The command each run executes: the request file on the runner's stdin, as user 65534. */
export const EXEC_COMMAND = [
  'sh',
  '-c',
  'exec python -I -B /opt/runner/runner.py < /work/request.json',
];

export class IncusAnalyzeRuntime implements AnalyzeRuntime {
  readonly name = 'incus';
  readonly image: string;
  private readonly gate = new RunGate();
  private readonly http: AxiosInstance;

  constructor(
    private readonly cfg: IncusConfig,
    http?: AxiosInstance,
  ) {
    this.image = cfg.imageAlias;
    this.http =
      http ??
      axios.create({
        baseURL: cfg.url,
        timeout: RUNTIME_WALL_MS,
        maxContentLength: MAX_RESULT_BYTES,
        httpsAgent: new Agent({ cert: cfg.cert, key: cfg.key, ca: cfg.ca }),
        validateStatus: () => true,
      });
  }

  private get q() {
    return `project=${encodeURIComponent(this.cfg.project)}`;
  }

  /** Waits for an Incus background operation; true when it succeeded. */
  private async waitFor(op: string, seconds: number): Promise<boolean> {
    const r = await this.http.get(`${op}/wait?timeout=${seconds}&${this.q}`);
    return r.status === 200 && r.data?.metadata?.status_code === 200;
  }

  async run(
    payload: SandboxPayload,
    opts: { runId: string },
  ): Promise<SandboxResult> {
    const ran = await this.gate.with(() => this.once(payload, opts.runId));
    return ran === 'busy' ? failed('busy') : ran;
  }

  private async once(
    payload: SandboxPayload,
    runId: string,
  ): Promise<SandboxResult> {
    const name =
      `analyze-${runId.replace(/[^a-z0-9-]/gi, '').slice(0, 40)}`.toLowerCase();
    const started = Date.now();
    try {
      const made = await this.http.post(
        `/1.0/instances?${this.q}`,
        instanceSpec(name, this.cfg.imageAlias),
      );
      if (made.status >= 300 || !(await this.waitFor(made.data.operation, 30)))
        return failed('runtime_unavailable');
      const start = await this.http.put(
        `/1.0/instances/${name}/state?${this.q}`,
        { action: 'start', timeout: 10 },
      );
      if (
        start.status >= 300 ||
        !(await this.waitFor(start.data.operation, 15))
      )
        return failed('runtime_unavailable');
      const put = await this.http.post(
        `/1.0/instances/${name}/files?path=/work/request.json&${this.q}`,
        JSON.stringify(payload),
        {
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Incus-uid': '65534',
            'X-Incus-gid': '65534',
            'X-Incus-mode': '0400',
          },
        },
      );
      if (put.status >= 300) return failed('runtime_unavailable');
      const left = Math.max(
        5,
        Math.floor((RUNTIME_WALL_MS - (Date.now() - started)) / 1000),
      );
      const exec = await this.http.post(
        `/1.0/instances/${name}/exec?${this.q}`,
        {
          command: EXEC_COMMAND,
          environment: { HOME: '/tmp' },
          user: 65534,
          group: 65534,
          'record-output': true,
          interactive: false,
          'wait-for-websocket': false,
        },
      );
      if (exec.status >= 300) return failed('runtime_unavailable');
      if (!(await this.waitFor(exec.data.operation, left)))
        return failed('timeout');
      const out = await this.http.get(
        `/1.0/instances/${name}/logs/exec-output/exec_${exec.data.metadata?.id}.stdout?${this.q}`,
        { responseType: 'text', transformResponse: (x: unknown) => x },
      );
      const text = typeof out.data === 'string' ? out.data : '';
      if (Buffer.byteLength(text) > MAX_RESULT_BYTES)
        return failed('output_too_large');
      return text ? parseResult(text) : failed('killed');
    } catch {
      return failed('runtime_unavailable');
    } finally {
      // Ephemeral: stopping deletes it. Force, so a stuck run is gone too.
      await this.http
        .put(`/1.0/instances/${name}/state?${this.q}`, {
          action: 'stop',
          force: true,
        })
        .catch(() => undefined);
    }
  }
}
