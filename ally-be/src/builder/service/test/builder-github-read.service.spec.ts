import axios from 'axios';
import { BuilderGithubReadService } from '../builder-github-read.service';
import { BUILDER_GITHUB_TREE_MAX_ENTRIES } from '../../constants/builder.constants';
import { GithubCodeSearchPacer } from '../../util/github-code-search-pacer.util';

jest.mock('axios');
const mockedGet = axios.get as jest.MockedFunction<typeof axios.get>;

describe('BuilderGithubReadService.listDocs', () => {
  const build = (githubToken: string | undefined = 'ghp_x') =>
    new BuilderGithubReadService({
      githubToken,
      githubOrg: 'helloallytech',
    } as never);

  const tree = (paths: string[], extra: Record<string, any> = {}) =>
    ({
      data: {
        tree: paths.map((path) => ({
          path,
          type: path.endsWith('/') ? 'tree' : 'blob',
        })),
        ...extra,
      },
    }) as never;

  beforeEach(() => jest.clearAllMocks());

  it('lists root markdown and everything under docs/, and nothing else', async () => {
    mockedGet.mockResolvedValue(
      tree([
        'README.md',
        'CLAUDE.md',
        'CHANGELOG.md',
        'package.json',
        'docs/ai-task-registry.md',
        'docs/adr/0001-queues.md',
        'docs/diagram.png',
        'src/prompts/README.md',
        'scripts/builder/review/common.md',
      ]),
    );

    const result = await build().listDocs('ally-be');

    expect(mockedGet.mock.calls[0][0]).toBe(
      'https://api.github.com/repos/helloallytech/ally-be/git/trees/master',
    );
    expect(result).toMatchObject({ ok: true, repo: 'ally-be' });
    expect(result.files).toEqual([
      'README.md',
      'CLAUDE.md',
      'docs/ai-task-registry.md',
      'docs/adr/0001-queues.md',
    ]);
  });

  /**
   * The reason this is not `repoTree(repo, 'docs')` plus a root listing: `repoTree` caps the
   * whole repo before a caller can filter it, and in a 3,700-file repo the docs go first.
   */
  it('filters before it caps, so a large repo still lists its docs', async () => {
    const noise = Array.from(
      { length: BUILDER_GITHUB_TREE_MAX_ENTRIES + 50 },
      (_, i) => `src/module-${i}/index.ts`,
    );
    mockedGet.mockResolvedValue(tree([...noise, 'docs/late-page.md']));

    const result = await build().listDocs('ally-be');

    expect(result.files).toEqual(['docs/late-page.md']);
    expect(result.truncated).toBe(false);
  });

  it('reads the wiki repo too', async () => {
    mockedGet.mockResolvedValue(tree(['README.md']));

    const result = await build().listDocs('helloallytech.github.io');

    expect(result.ok).toBe(true);
  });

  it('refuses a repo outside the readable set without calling GitHub', async () => {
    const result = await build().listDocs('infra');

    expect(result).toEqual({ ok: false, error: 'unknown_repo', repo: 'infra' });
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it('says plainly when there is no token, rather than returning an empty list', async () => {
    const result = await build('').listDocs('ally-be');

    expect(result).toMatchObject({ ok: false, error: 'github_not_configured' });
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it('returns a failure the caller can read when GitHub errors', async () => {
    mockedGet.mockRejectedValue(new Error('Request failed with status 403'));

    const result = await build().listDocs('ally-web');

    expect(result).toMatchObject({
      ok: false,
      error: 'docs_failed',
      message: 'Request failed with status 403',
    });
  });
});

/**
 * Reading code after the 2026-10-23 cutover: a service lives as a folder of
 * the monorepo and its own repo is archived (frozen at the move). The agent
 * still asks for `ally-be` + `src/main.ts`; the reader finds it in
 * `ally-platform/ally-be/`, and hands back service-relative paths.
 */
describe('BuilderGithubReadService in the monorepo', () => {
  const service = new BuilderGithubReadService({
    githubToken: 'ghp_x',
    githubOrg: 'helloallytech',
    githubMonorepo: 'ally-platform',
  } as never);
  const API = 'https://api.github.com/repos/helloallytech';
  const notFound = Object.assign(new Error('Not Found'), {
    response: { status: 404 },
  });
  const file = (text: string) =>
    ({
      data: {
        encoding: 'base64',
        content: Buffer.from(text).toString('base64'),
        size: text.length,
      },
    }) as never;
  const tree = (paths: string[]) =>
    ({
      data: { tree: paths.map((path) => ({ path, type: 'blob' })) },
    }) as never;

  beforeEach(() => jest.clearAllMocks());

  it('reads a service file from its folder of the monorepo', async () => {
    mockedGet.mockResolvedValueOnce(file('export {}'));

    const result = await service.readFile('ally-be', 'src/main.ts');

    expect(mockedGet).toHaveBeenCalledWith(
      `${API}/ally-platform/contents/ally-be/src/main.ts`,
      expect.anything(),
    );
    expect(result).toMatchObject({
      ok: true,
      repo: 'ally-be',
      path: 'src/main.ts',
    });
  });

  /** The eval pins commits from before the move, where the service is the root. */
  it('reads a pinned pre-move commit from the root of its tree', async () => {
    mockedGet
      .mockRejectedValueOnce(notFound)
      .mockResolvedValueOnce(file('export {}'));

    const result = await service.readFile('ally-be', 'src/main.ts', 'b5b8160');

    expect(mockedGet).toHaveBeenLastCalledWith(
      `${API}/ally-platform/contents/src/main.ts`,
      expect.objectContaining({ params: { ref: 'b5b8160' } }),
    );
    expect(result).toMatchObject({ ok: true });
  });

  it('does not guess a root path for a file missing on master', async () => {
    mockedGet.mockRejectedValueOnce(notFound);

    const result = await service.readFile('ally-be', 'src/gone.ts');

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: false, error: 'read_failed' });
  });

  it("lists a service's tree as that folder alone", async () => {
    mockedGet.mockResolvedValueOnce(tree(['apps/a.ts', 'libs/b.ts']));

    const result = await service.repoTree('ally-web', 'apps');

    expect(mockedGet).toHaveBeenCalledWith(
      `${API}/ally-platform/git/trees/master:ally-web`,
      expect.anything(),
    );
    expect(result).toMatchObject({ ok: true, files: ['apps/a.ts'] });
  });

  it('falls back to the root tree for a pinned pre-move commit', async () => {
    mockedGet
      .mockRejectedValueOnce(notFound)
      .mockResolvedValueOnce(tree(['src/main.ts']));

    const result = await service.repoTree('ally-be', undefined, 'b5b8160');

    expect(mockedGet).toHaveBeenLastCalledWith(
      `${API}/ally-platform/git/trees/b5b8160`,
      expect.anything(),
    );
    expect(result).toMatchObject({ ok: true, files: ['src/main.ts'] });
  });

  it('searches one service inside its folder of the monorepo', async () => {
    mockedGet.mockResolvedValueOnce({
      data: {
        total_count: 1,
        items: [
          { repository: { name: 'ally-platform' }, path: 'ally-be/src/a.ts' },
        ],
      },
    } as never);

    const result = await service.searchCode('prUrl', 'ally-be');

    expect(mockedGet).toHaveBeenCalledWith(
      'https://api.github.com/search/code',
      expect.objectContaining({
        params: expect.objectContaining({
          q: 'prUrl repo:helloallytech/ally-platform path:ally-be/',
        }),
      }),
    );
    expect(result.results).toEqual([{ repo: 'ally-be', path: 'src/a.ts' }]);
  });

  /**
   * GitHub still indexes the archived repos, whose copy of every file is the
   * one frozen at the move; the current one is in the monorepo.
   */
  it('maps org-wide hits to services and drops the archived and unreadable ones', async () => {
    mockedGet.mockResolvedValueOnce({
      data: {
        total_count: 6,
        items: [
          { repository: { name: 'ally-platform' }, path: 'ally-be/src/a.ts' },
          { repository: { name: 'ally-be' }, path: 'src/a.ts' },
          {
            repository: { name: 'ally-platform' },
            path: 'helloallytech.github.io/wiki/memory.md',
          },
          {
            repository: { name: 'helloallytech.github.io' },
            path: 'wiki/memory.md',
          },
          { repository: { name: 'ally-platform' }, path: '.docs-map.yml' },
          { repository: { name: 'infra' }, path: 'README.md' },
        ],
      },
    } as never);

    const result = await service.searchCode('memory');

    expect(result.results).toEqual([
      { repo: 'ally-be', path: 'src/a.ts' },
      { repo: 'helloallytech.github.io', path: 'wiki/memory.md' },
      { repo: 'infra', path: 'README.md' },
    ]);
  });
});

describe('BuilderGithubReadService.searchCode and the code-search rate limit', () => {
  let now = 1_700_000_000_000;
  let slept: number[] = [];
  const build = () => {
    const service = new BuilderGithubReadService({
      githubToken: 'ghp_x',
      githubOrg: 'helloallytech',
    } as never);
    // A pacer on a hand-moved clock: waits are instant but recorded.
    (service as any).pacer = new GithubCodeSearchPacer({
      perMinute: 9,
      maxWaitMs: 20_000,
      now: () => now,
      sleep: async (ms) => {
        slept.push(ms);
        now += ms;
      },
    });
    return service;
  };
  const rateLimited = (status: number, headers: Record<string, string>) =>
    Object.assign(new Error(`Request failed with status code ${status}`), {
      response: {
        status,
        headers,
        data: { message: 'API rate limit exceeded' },
      },
    });
  const hits = { data: { total_count: 0, items: [] } } as never;

  beforeEach(() => {
    jest.clearAllMocks();
    now = 1_700_000_000_000;
    slept = [];
  });

  it('retries a rate-limited search once, after the reset GitHub names, and returns its answer', async () => {
    const reset = String(Math.floor(now / 1_000) + 5);
    mockedGet
      .mockRejectedValueOnce(
        rateLimited(403, {
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': reset,
        }),
      )
      .mockResolvedValueOnce(hits);

    const result = await build().searchCode('prUrl');

    expect(result).toMatchObject({ ok: true, totalCount: 0 });
    expect(mockedGet).toHaveBeenCalledTimes(2);
    expect(slept).toEqual([6_000]);
  });

  it('does not send the retry when GitHub asks for a longer wait than allowed, and says when to search again', async () => {
    mockedGet.mockRejectedValueOnce(rateLimited(429, { 'retry-after': '300' }));

    const result = await build().searchCode('prUrl');

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(slept).toEqual([]);
    expect(result).toMatchObject({
      ok: false,
      error: 'search_failed',
      reason: 'rate_limited',
      retryAfterSeconds: 300,
    });
    expect(result.message).toMatch(/Read the files you already found/);
  });

  it('retries only once', async () => {
    mockedGet
      .mockRejectedValueOnce(rateLimited(429, { 'retry-after': '2' }))
      .mockRejectedValueOnce(rateLimited(429, { 'retry-after': '2' }));

    const result = await build().searchCode('prUrl');

    expect(mockedGet).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      error: 'search_failed',
      reason: 'rate_limited',
      retryAfterSeconds: 2,
    });
  });

  it('holds the next search when a successful answer says the budget is spent', async () => {
    const service = build();
    mockedGet.mockResolvedValueOnce({
      data: { total_count: 0, items: [] },
      headers: {
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': String(Math.floor(now / 1_000) + 10),
      },
    } as never);
    mockedGet.mockResolvedValueOnce(hits);

    await service.searchCode('a');
    const second = await service.searchCode('b');

    expect(second.ok).toBe(true);
    expect(slept).toEqual([11_000]);
  });

  it('tells the model to rewrite a query GitHub refused (422), without retrying it', async () => {
    mockedGet.mockRejectedValueOnce(
      Object.assign(new Error('Request failed with status code 422'), {
        response: {
          status: 422,
          headers: {},
          data: {
            message: 'Validation Failed',
            errors: [{ message: 'The search is longer than 256 characters.' }],
          },
        },
      }),
    );

    const result = await build().searchCode('x'.repeat(300));

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      ok: false,
      error: 'search_failed',
      reason: 'invalid_query',
    });
    expect(result.message).toMatch(/longer than 256 characters/);
  });

  it('does not retry a 403 that is not a rate limit', async () => {
    mockedGet.mockRejectedValueOnce(
      Object.assign(new Error('Request failed with status code 403'), {
        response: { status: 403, headers: {}, data: { message: 'Forbidden' } },
      }),
    );

    const result = await build().searchCode('prUrl');

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: false, error: 'search_failed' });
    expect(result.reason).toBeUndefined();
  });
});

describe('BuilderGithubReadService.searchMergedPulls (Product Hub research, 12-15)', () => {
  const build = (githubToken: string | undefined = 'ghp_x') =>
    new BuilderGithubReadService({
      githubToken,
      githubOrg: 'helloallytech',
      githubMonorepo: 'ally-platform',
    } as never);

  beforeEach(() => jest.clearAllMocks());

  it('asks for merged pull requests in the monorepo and keeps titles, numbers, dates and a summary', async () => {
    mockedGet.mockResolvedValue({
      data: {
        total_count: 1,
        items: [
          {
            number: 42,
            title: 'feat: roleplay report export',
            html_url: 'https://github.com/x/pull/42',
            pull_request: { merged_at: '2026-12-01T10:00:00Z' },
            body: '<!-- template -->Adds   CSV\nexport.',
            user: { login: 'someone' },
          },
        ],
      },
    } as never);
    const out = await build().searchMergedPulls('report "export"', 30);
    const params = (mockedGet.mock.calls[0][1] as any).params;
    expect(mockedGet.mock.calls[0][0]).toBe(
      'https://api.github.com/search/issues',
    );
    expect(params.q).toMatch(
      /^report {2}export {1}repo:helloallytech\/ally-platform is:pr is:merged merged:>=\d{4}-\d{2}-\d{2}$/,
    );
    expect(out).toEqual({
      ok: true,
      totalCount: 1,
      results: [
        {
          number: 42,
          title: 'feat: roleplay report export',
          mergedAt: '2026-12-01',
          url: 'https://github.com/x/pull/42',
          summary: 'Adds CSV export.',
        },
      ],
    });
    // No person reaches the answer.
    expect(JSON.stringify(out)).not.toContain('someone');
  });

  it('12-30: finds the pull requests merged with a word in the title, or null when it cannot', async () => {
    mockedGet.mockResolvedValue({
      data: {
        items: [
          {
            number: 7,
            title: 'feat: signs (OPP-0142)',
            html_url: 'https://github.com/x/pull/7',
            pull_request: { merged_at: '2026-12-01T10:00:00Z' },
            user: { login: 'someone' },
          },
          { number: 8, title: 'OPP-0142 closed', pull_request: {} },
        ],
      },
    } as never);
    expect(await build().mergedPullsTitled('OPP', 30)).toEqual([
      {
        number: 7,
        title: 'feat: signs (OPP-0142)',
        url: 'https://github.com/x/pull/7',
        mergedAt: '2026-12-01T10:00:00Z',
      },
    ]);
    expect((mockedGet.mock.calls[0][1] as any).params.q).toMatch(
      /^OPP in:title repo:\S+ is:pr is:merged merged:>=\d{4}-\d{2}-\d{2}$/,
    );
    mockedGet.mockRejectedValue(new Error('down'));
    expect(await build().mergedPullsTitled('OPP', 30)).toBeNull();
    expect(await build('').mergedPullsTitled('OPP', 30)).toBeNull();
  });

  it('answers not configured without a token, and nothing for no words', async () => {
    expect((await build('').searchMergedPulls('x')).ok).toBe(false);
    expect(await build().searchMergedPulls('  ')).toEqual({
      ok: true,
      totalCount: 0,
      results: [],
    });
    expect(mockedGet).not.toHaveBeenCalled();
  });
});
