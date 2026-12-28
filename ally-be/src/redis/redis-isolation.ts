/**
 * Dev-only startup check: a worktree's backend must not write into the main
 * stack's Redis (FX21).
 *
 * The main client reads REDIS_HOST / REDIS_PORT (port defaults to 6379, the
 * main Docker stack's Redis). A worktree `.env` that sets only
 * `REDIS_URL=redis://localhost:64xx` therefore still sends locks, presence,
 * caches and counters to :6379 under its own prefix. This check makes that
 * case stop the backend at startup with a clear message.
 *
 * It runs only on a laptop: NODE_ENV `development` or `local`, and a Redis
 * host that is this machine. Production, CI (the `CI` variable, set by GitHub
 * Actions), tests and any deployed server (whose Redis host is not localhost)
 * are never checked.
 * `REDIS_ISOLATION_CHECK=off` turns it off.
 */

export const MAIN_STACK_REDIS_PORT = 6379;

/** Prefixes the main stack uses on :6379 (the code default and the local Docker stack's). */
export const MAIN_STACK_REDIS_PREFIXES = ['ally', 'ally_local'];

const LOCAL_HOSTS = new Set(['', 'localhost', '127.0.0.1', '::1', '[::1]']);

export type RedisIsolationEnv = Partial<
  Record<
    | 'NODE_ENV'
    | 'REDIS_HOST'
    | 'REDIS_PORT'
    | 'REDIS_PREFIX'
    | 'REDIS_URL'
    | 'REDIS_ISOLATION_CHECK'
    | 'CI',
    string
  >
>;

function portOfUrl(url: string): number | null {
  try {
    const parsed = new URL(url);
    if (!/^rediss?:$/.test(parsed.protocol)) return null;
    return parsed.port ? Number(parsed.port) : MAIN_STACK_REDIS_PORT;
  } catch {
    return null;
  }
}

/** The problems found, as plain sentences; empty when the settings are fine or the check does not apply. */
export function findRedisIsolationProblems(env: RedisIsolationEnv): string[] {
  const nodeEnv = (env.NODE_ENV ?? 'development').trim().toLowerCase();
  if (nodeEnv !== 'development' && nodeEnv !== 'local') return [];
  const ci = (env.CI ?? '').trim().toLowerCase();
  if (ci && ci !== 'false' && ci !== '0') return [];
  if ((env.REDIS_ISOLATION_CHECK ?? '').trim().toLowerCase() === 'off') {
    return [];
  }
  const host = (env.REDIS_HOST ?? '').trim().toLowerCase();
  if (!LOCAL_HOSTS.has(host)) return [];

  const rawPort = (env.REDIS_PORT ?? '').trim();
  const port = rawPort ? Number(rawPort) : MAIN_STACK_REDIS_PORT;
  const prefix = (env.REDIS_PREFIX ?? '').trim() || 'ally';
  const problems: string[] = [];

  const url = (env.REDIS_URL ?? '').trim();
  if (url) {
    const urlPort = portOfUrl(url);
    if (urlPort !== null && urlPort !== port) {
      problems.push(
        `REDIS_URL uses port ${urlPort} but REDIS_PORT is ${rawPort || `not set (so ${MAIN_STACK_REDIS_PORT})`}. ` +
          `The main Redis client reads REDIS_HOST/REDIS_PORT, so it would connect to port ${port}. ` +
          `Set REDIS_PORT=${urlPort} (and REDIS_HOST) in this .env.`,
      );
    }
  }

  if (
    port === MAIN_STACK_REDIS_PORT &&
    !MAIN_STACK_REDIS_PREFIXES.includes(prefix)
  ) {
    problems.push(
      `REDIS_PREFIX is "${prefix}" but Redis is the main stack's (localhost:${MAIN_STACK_REDIS_PORT}). ` +
        `A worktree must use its own Redis: set REDIS_HOST=localhost and REDIS_PORT to its own port.`,
    );
  }

  return problems;
}

/** Throws with every problem listed, so `npm run start:dev` stops before anything touches Redis. */
export function assertRedisIsolation(env: RedisIsolationEnv): void {
  const problems = findRedisIsolationProblems(env);
  if (problems.length === 0) return;
  throw new Error(
    [
      "Redis settings would write into the main stack's Redis:",
      ...problems.map((p) => `  - ${p}`),
      'If this is intended, set REDIS_ISOLATION_CHECK=off.',
    ].join('\n'),
  );
}
