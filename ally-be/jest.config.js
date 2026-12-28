/**
 * Jest configuration, moved out of package.json so the worker pool can be
 * sized conditionally.
 *
 * Everything below `maxWorkers` is verbatim what the `jest` key in
 * package.json held; only the resource limits are new.
 *
 * `workerIdleMemoryLimit` applies everywhere. See the note beside it.
 *
 * Overrides: JEST_MAX_WORKERS=8 to raise it, =1 to serialise for debugging.
 * Applies in CI too, if a pipeline ever needs to pin the pool.
 */
const requested = Number.parseInt(process.env.JEST_MAX_WORKERS ?? '', 10);
const explicit = Number.isFinite(requested) && requested > 0 ? requested : null;
// 3, not 4: measured on a 10-core / 16 GB machine, `npx jest src/learn` peaked at
// 7.65 GB with 4 workers (161s). That fits, but leaves little room for an editor,
// Chrome and Docker alongside it — and this suite is the memory-hungry one, since
// every worker runs ts-jest over the whole project's types.
const maxWorkers = explicit ?? 4;

module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  // ESM-only packages ts-jest has to transform. `@octokit/auth-app` (the Analytics Agent's
  // GitHub App auth) and the ESM-only packages it pulls in.
  transformIgnorePatterns: [
    'node_modules/(?!(uuid|@octokit|universal-user-agent|universal-github-app-jwt|before-after-hook|toad-cache|fast-content-type-parse|json-with-bigint|content-type)/)',
  ],
  collectCoverageFrom: ['**/*.(t|j)s'],
  coverageDirectory: '../coverage',
  testEnvironment: 'node',
  // FX21 (TA-9): the Good Bots switches start off in tests (see the file).
  setupFiles: ['<rootDir>/jest.good-bots-switches.setup.ts'],
  moduleNameMapper: {
    '^src/(.*)$': '<rootDir>/$1',
  },
  // `npm run start:dev` compiles into ../dist. With a dev server running, the rate-limit
  // route spec failed locally (404 where 429 was due) and blocked the pre-commit hook,
  // while CI (no dist) passed. Never resolve modules from the build output.
  modulePathIgnorePatterns: ['<rootDir>/../dist/'],
  maxWorkers,

  // The memory valve applies EVERYWHERE, including CI, and that is a correction.
  //
  // It was bundled with maxWorkers under the "CI is exempt" reasoning, but the two
  // are not the same kind of setting. Sizing the pool is about sharing a developer's
  // machine. Recycling a worker that has ballooned is about a leak this suite already
  // warns about on every run ("a worker process has failed to exit gracefully"), and a
  // runner is not immune to it: CI died with "Ineffective mark-compacts near heap
  // limit" at ~3.9GB, exit 134, after every suite it had reported PASSED. It passed on
  // re-run, which is the worst version of the problem — a red master and a red release
  // that both clear on a retry teach everyone to retry rather than look.
  //
  // Not a throttle. A worker is recycled BETWEEN test files once it exceeds the limit,
  // so the only cost is process startup on a worker that was about to die anyway.
  workerIdleMemoryLimit: '1GB',
  testTimeout: 300000,
};
