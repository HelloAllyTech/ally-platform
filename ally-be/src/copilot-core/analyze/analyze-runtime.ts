import { spawn } from 'child_process';
import type {
  SandboxChart,
  SandboxError,
  SandboxPayload,
  SandboxResult,
  SandboxTable,
} from './analyze.types';

/**
 * AF3-X step 2: where the code runs (SANDBOX-CHOICE.md, SANDBOX.md). One interface; Docker runs
 * it on a laptop and in CI, Incus on our servers, with the same image and the same limits:
 * no network device, a read-only root, /work and /tmp as small tmpfs, non-root, every capability
 * dropped, CPU, memory, process, file and wall-time limits, fresh per run and removed after.
 *
 * The payload goes in on stdin and the result comes out on stdout: nothing is mounted, so there is
 * no host path to escape to and nothing of one run is left for the next.
 */
export interface AnalyzeRuntime {
  readonly name: string;
  readonly image: string;
  run(payload: SandboxPayload, opts: { runId: string }): Promise<SandboxResult>;
}

export const ANALYZE_IMAGE = 'ally-analyze-sandbox:1';
/** The runtime's own wall clock, over the runner's 15 s for the job: start-up and teardown. */
export const RUNTIME_WALL_MS = 30_000;
/** Stdout larger than this is not a result: the run is stopped. */
export const MAX_RESULT_BYTES = 4 * 1024 * 1024;
/** At most this many runs at once on one backend; more wait their turn or are refused. */
export const MAX_PARALLEL = 2;

/** The limits every runtime applies, in Docker's words (SANDBOX.md lists Incus's). */
export const DOCKER_FLAGS = [
  '--rm',
  '-i',
  '--network',
  'none',
  '--read-only',
  '--tmpfs',
  '/work:rw,size=64m,mode=1777,nosuid,nodev,noexec',
  '--tmpfs',
  '/tmp:rw,size=32m,mode=1777,nosuid,nodev,noexec',
  '--user',
  '65534:65534',
  '--cap-drop',
  'ALL',
  '--security-opt',
  'no-new-privileges',
  '--pids-limit',
  '64',
  '--memory',
  '512m',
  '--memory-swap',
  '512m',
  '--cpus',
  '1',
  '--ulimit',
  'nofile=64:64',
  '--label',
  'ally.sandbox=analyze',
] as const;

const ERRORS: readonly SandboxError[] = [
  'timeout',
  'killed',
  'memory',
  'output_too_large',
  'code_failed',
  'bad_request',
  'runtime_unavailable',
  'busy',
  'bad_output',
];

/** Spawns a command, feeds stdin, and collects stdout up to a cap and within a wall clock. */
export type Spawner = (
  cmd: string,
  args: string[],
  input: string,
  opts: { wallMs: number; maxBytes: number; onTimeout: () => void },
) => Promise<{
  stdout: string;
  code: number | null;
  timedOut: boolean;
  tooBig: boolean;
}>;

export const spawnCollect: Spawner = (cmd, args, input, opts) =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    let size = 0;
    let timedOut = false;
    let tooBig = false;
    const timer = setTimeout(() => {
      timedOut = true;
      opts.onTimeout();
      child.kill('SIGKILL');
    }, opts.wallMs);
    child.stdout.on('data', (b: Buffer) => {
      size += b.length;
      if (size > opts.maxBytes) {
        if (!tooBig) {
          tooBig = true;
          opts.onTimeout();
          child.kill('SIGKILL');
        }
        return;
      }
      chunks.push(b);
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ stdout: '', code: null, timedOut, tooBig });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        stdout: Buffer.concat(chunks).toString('utf8'),
        code,
        timedOut,
        tooBig,
      });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });

/**
 * Docker's flags as Incus applies its limits: no read-only root and no tmpfs (an Incus container's
 * root disk is writable but root-owned). The hostile suite runs with these too
 * (`ANALYZE_E2E_INCUS_LIKE=1`), to show the image alone keeps uid 65534 to /work and /tmp.
 */
export const INCUS_LIKE_FLAGS: readonly string[] = DOCKER_FLAGS.filter(
  (f, i, all) =>
    f !== '--read-only' && f !== '--tmpfs' && all[i - 1] !== '--tmpfs',
);

/** A small gate so one backend runs at most `max` sandboxes at once. */
export class RunGate {
  private running = 0;
  constructor(private readonly max = MAX_PARALLEL) {}
  async with<T>(fn: () => Promise<T>): Promise<T | 'busy'> {
    if (this.running >= this.max) return 'busy';
    this.running += 1;
    try {
      return await fn();
    } finally {
      this.running -= 1;
    }
  }
}

export class DockerAnalyzeRuntime implements AnalyzeRuntime {
  readonly name = 'docker';
  private readonly gate = new RunGate();

  constructor(
    readonly image: string = ANALYZE_IMAGE,
    private readonly spawner: Spawner = spawnCollect,
    private readonly docker: string = 'docker',
    private readonly flags: readonly string[] = DOCKER_FLAGS,
  ) {}

  async run(
    payload: SandboxPayload,
    opts: { runId: string },
  ): Promise<SandboxResult> {
    const name = `ally-analyze-${opts.runId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)}`;
    const ran = await this.gate.with(() =>
      this.spawner(
        this.docker,
        ['run', ...this.flags, '--name', name, this.image],
        JSON.stringify(payload),
        {
          wallMs: RUNTIME_WALL_MS,
          maxBytes: MAX_RESULT_BYTES,
          onTimeout: () => {
            spawn(this.docker, ['kill', name], { stdio: 'ignore' }).on(
              'error',
              () => undefined,
            );
          },
        },
      ),
    );
    if (ran === 'busy') return failed('busy');
    if (ran.timedOut) return failed('timeout');
    if (ran.tooBig) return failed('output_too_large');
    if (!ran.stdout)
      return failed(ran.code === null ? 'runtime_unavailable' : 'killed');
    return parseResult(ran.stdout);
  }
}

export function failed(error: SandboxError, log = ''): SandboxResult {
  return { ok: false, error, log, ms: 0, tables: [], charts: [], numbers: {} };
}

const NAME = /^[a-z][a-z0-9_]{0,40}$/;

/** The runner's answer, checked for shape: anything unexpected is dropped, never trusted. */
export function parseResult(stdout: string): SandboxResult {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(stdout) as Record<string, unknown>;
  } catch {
    return failed('bad_output');
  }
  if (!raw || typeof raw !== 'object') return failed('bad_output');
  let error = (ERRORS as readonly string[]).includes(String(raw.error))
    ? (raw.error as SandboxError)
    : null;
  const log = typeof raw.log === 'string' ? raw.log.slice(-4000) : '';
  if (
    error === 'code_failed' &&
    /File too large|over their size limit/.test(log)
  )
    error = 'output_too_large';
  const numbers: Record<string, number> = {};
  if (raw.numbers && typeof raw.numbers === 'object') {
    for (const [k, v] of Object.entries(
      raw.numbers as Record<string, unknown>,
    )) {
      if (NAME.test(k) && typeof v === 'number' && Number.isFinite(v))
        numbers[k] = v;
    }
  }
  const tables: SandboxTable[] = Array.isArray(raw.tables)
    ? (raw.tables as SandboxTable[])
        .filter(
          (t) =>
            t &&
            NAME.test(String(t.name)) &&
            Array.isArray(t.columns) &&
            Array.isArray(t.rows),
        )
        .map((t) => ({
          name: t.name,
          columns: t.columns.map(String),
          rows: t.rows.filter(Array.isArray).slice(0, 500),
          total_rows: Number(t.total_rows) || t.rows.length,
        }))
    : [];
  const charts: SandboxChart[] = Array.isArray(raw.charts)
    ? (raw.charts as SandboxChart[])
        .filter(
          (c) => c && NAME.test(String(c.name)) && typeof c.svg === 'string',
        )
        .map((c) => ({
          name: c.name,
          title: String(c.title ?? '').slice(0, 120),
          svg: safeSvg(c.svg),
          columns: Array.isArray(c.columns) ? c.columns.map(String) : [],
          rows: Array.isArray(c.rows)
            ? c.rows.filter(Array.isArray).slice(0, 500)
            : [],
        }))
    : [];
  const ok = raw.ok === true && error === null;
  return {
    ok,
    error: ok ? null : (error ?? 'code_failed'),
    log,
    ms: Number(raw.ms) || 0,
    tables,
    charts,
    numbers,
  };
}

/**
 * A chart's SVG as the builder's browser may show it: matplotlib's own output carries no script,
 * but the code could write any text, so scripts, event handlers, foreign objects and outside
 * links are taken out.
 */
export function safeSvg(svg: string): string {
  if (!/^\s*(<\?xml[^>]*>\s*)?(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(svg))
    return '';
  return svg
    .replace(/<!DOCTYPE[^>[]*(\[[^\]]*\])?>/gi, '')
    .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script[^>]*\/>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("|')\s*(?!#)[^"']*\2/gi, '$1=$2#$2');
}
