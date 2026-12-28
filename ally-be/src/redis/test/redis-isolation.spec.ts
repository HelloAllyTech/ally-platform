import {
  assertRedisIsolation,
  findRedisIsolationProblems,
} from '../redis-isolation';

/** FX21: a worktree's backend must not write into the main stack's Redis. */
describe('Redis isolation check', () => {
  const dev = { NODE_ENV: 'development' };

  it('flags a worktree .env that sets only REDIS_URL (the AF1 test case)', () => {
    const problems = findRedisIsolationProblems({
      ...dev,
      REDIS_URL: 'redis://localhost:6455',
      REDIS_PREFIX: 'ally_taf',
    });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('REDIS_URL uses port 6455');
    expect(problems[1]).toContain('REDIS_PREFIX is "ally_taf"');
    expect(() =>
      assertRedisIsolation({
        ...dev,
        REDIS_URL: 'redis://localhost:6455',
        REDIS_PREFIX: 'ally_taf',
      }),
    ).toThrow(/main stack's Redis/);
  });

  it('flags REDIS_URL and REDIS_PORT that disagree', () => {
    expect(
      findRedisIsolationProblems({
        ...dev,
        REDIS_URL: 'redis://localhost:6441',
        REDIS_HOST: 'localhost',
        REDIS_PORT: '6442',
        REDIS_PREFIX: 'ally_fx21',
      }),
    ).toEqual([expect.stringContaining('REDIS_URL uses port 6441')]);
  });

  it('flags a sandbox prefix on the main Redis port even without REDIS_URL', () => {
    expect(
      findRedisIsolationProblems({
        ...dev,
        REDIS_HOST: 'localhost',
        REDIS_PREFIX: 'ally_mesh5',
      }),
    ).toEqual([expect.stringContaining('REDIS_PREFIX is "ally_mesh5"')]);
  });

  it('accepts a worktree with its own port set everywhere', () => {
    expect(() =>
      assertRedisIsolation({
        ...dev,
        REDIS_URL: 'redis://localhost:6441',
        REDIS_HOST: 'localhost',
        REDIS_PORT: '6441',
        REDIS_PREFIX: 'ally_fx21',
      }),
    ).not.toThrow();
  });

  it.each([
    [
      'main checkout off Docker',
      { REDIS_URL: 'redis://localhost:6379', REDIS_PREFIX: 'ally_local' },
    ],
    ['code defaults', {}],
    ['default prefix on 6379', { REDIS_HOST: '127.0.0.1', REDIS_PORT: '6379' }],
  ])('accepts the main stack (%s)', (_label, env) => {
    expect(findRedisIsolationProblems({ ...dev, ...env })).toEqual([]);
  });

  it.each([
    ['production', { NODE_ENV: 'production' }],
    ['test', { NODE_ENV: 'test' }],
    ['staging', { NODE_ENV: 'staging' }],
    [
      'a Redis host that is not this machine',
      { NODE_ENV: 'development', REDIS_HOST: 'redis' },
    ],
    ['the opt-out', { NODE_ENV: 'development', REDIS_ISOLATION_CHECK: 'off' }],
    // The compiled-app smoke job runs NODE_ENV=development, localhost:6379, prefix "smoke".
    [
      'CI',
      {
        NODE_ENV: 'development',
        REDIS_HOST: 'localhost',
        REDIS_PORT: '6379',
        CI: 'true',
      },
    ],
  ])('never checks %s', (_label, env) => {
    expect(
      findRedisIsolationProblems({
        REDIS_URL: 'redis://localhost:6455',
        REDIS_PREFIX: 'ally_taf',
        ...env,
      }),
    ).toEqual([]);
  });

  it('also checks NODE_ENV=local', () => {
    expect(
      findRedisIsolationProblems({ NODE_ENV: 'local', REDIS_PREFIX: 'ally_x' }),
    ).toHaveLength(1);
  });

  it('reads a REDIS_URL without a port as 6379 and ignores one it cannot parse', () => {
    expect(
      findRedisIsolationProblems({
        ...dev,
        REDIS_URL: 'redis://localhost',
        REDIS_PORT: '6441',
        REDIS_PREFIX: 'ally_fx21',
      }),
    ).toEqual([expect.stringContaining('REDIS_URL uses port 6379')]);
    expect(
      findRedisIsolationProblems({
        ...dev,
        REDIS_URL: 'not a url',
        REDIS_PORT: '6441',
        REDIS_PREFIX: 'ally_fx21',
      }),
    ).toEqual([]);
  });
});
