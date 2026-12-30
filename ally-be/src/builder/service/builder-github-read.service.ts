import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { LoggerService } from 'src/logger/logger.service';
import { AppConfigService } from 'src/config/config.service';
import {
  BUILDER_GITHUB_SEARCH_MAX_RESULTS,
  BUILDER_GITHUB_TREE_MAX_ENTRIES,
} from '../constants/builder.constants';
import {
  matchingLines,
  searchTerms,
  SEARCH_HITS_WITH_LINES,
  sliceFileLines,
} from '../util/builder-github-lines.util';
import {
  BUILDER_WIKI_REPO,
  isBuilderReadableRepo,
} from '../constants/builder-repos.constants';
import {
  isMonorepoService,
  pathWithinService,
  serviceForPath,
} from 'src/github/constants/github-repos.constants';
import {
  isRateLimitError,
  sharedCodeSearchPacer,
} from '../util/github-code-search-pacer.util';

/**
 * Where a repo's code is read from. Since the 2026-10-23 cutover the five
 * services live as folders of one monorepo and their own repos are archived:
 * frozen, still readable, and wrong for anything current. A service is read
 * from its folder in the monorepo; anything else (the wiki) from its own repo.
 * Paths stay service-relative either way — the agent asks for
 * `ally-be` + `src/main.ts` exactly as before.
 */
interface ReadLocation {
  /** owner/name to address. */
  fullName: string;
  /** The service's folder in the monorepo, or null when the repo is its own. */
  folder: string | null;
}

/** A GitHub 404: the path, or a `ref:folder` tree, does not exist there. */
const isNotFound = (error: unknown): boolean =>
  (error as { response?: { status?: number } })?.response?.status === 404;

/**
 * Read-only GitHub REST access for the interview agent: search code, read a
 * file, list a tree.
 *
 * Deliberately separate from Bug Hunter's GithubActionsService, which is a
 * *write* client (dispatch, cancel). Same plain-axios approach and the same
 * GITHUB_TOKEN, no Octokit — see that file for why. Extracting a shared
 * `src/github/` module once both exist is a worthwhile cleanup, but it is not
 * a prerequisite for this feature.
 *
 * Every method returns a plain object rather than throwing on a bad request:
 * these are LLM tool implementations, and a structured `{ ok: false }` is
 * something the model can recover from, where an exception ends the turn.
 */
@Injectable()
export class BuilderGithubReadService {
  private readonly logger = LoggerService.getInstance(
    BuilderGithubReadService.name,
  );

  /** Shared by every reader in the process: they all spend the same token's search budget. */
  private readonly pacer = sharedCodeSearchPacer();

  constructor(private readonly configService: AppConfigService) {}

  get isConfigured(): boolean {
    return Boolean(this.configService.githubToken);
  }

  private get headers(): Record<string, string> {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.configService.githubToken}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }

  private get org(): string {
    return this.configService.githubOrg;
  }

  private locate(repo: string): ReadLocation {
    const monorepo = this.configService.githubMonorepo;
    return monorepo && isMonorepoService(repo)
      ? { fullName: `${this.org}/${monorepo}`, folder: repo }
      : { fullName: `${this.org}/${repo}`, folder: null };
  }

  /**
   * A service's tree at `ref`, with paths relative to the service.
   *
   * `ref:folder` asks GitHub for the folder's own tree. A ref from before the
   * cutover — the eval's pinned commits — is a commit of the old service repo,
   * which the monorepo kept in its history: there the service IS the root and
   * `ref:folder` is a 404, so the root tree is the answer. Only an explicit
   * ref can be that old; master never is.
   */
  private async serviceTree(
    location: ReadLocation,
    ref: string,
    explicitRef: boolean,
  ): Promise<{ tree: any[]; truncated: boolean }> {
    const get = (treeRef: string) =>
      axios.get(
        `https://api.github.com/repos/${location.fullName}/git/trees/${treeRef}`,
        {
          headers: this.headers,
          params: { recursive: '1' },
          timeout: 30_000,
        },
      );
    let response;
    try {
      response = await get(location.folder ? `${ref}:${location.folder}` : ref);
    } catch (error) {
      if (!location.folder || !explicitRef || !isNotFound(error)) throw error;
      response = await get(ref);
    }
    return {
      tree: response.data?.tree ?? [],
      truncated: Boolean(response.data?.truncated),
    };
  }

  /**
   * Code search across the org (or one repo). Returns paths and repo names
   * only — GitHub's fragments are noisy and the agent should follow up with
   * readFile on the two or three that look right.
   */
  async searchCode(
    query: string,
    repo?: string,
    /** Line numbers for the top hits: the interview's code search asks; docs and discovery don't. */
    options: { lineNumbers?: boolean } = {},
  ): Promise<Record<string, any>> {
    if (!this.isConfigured) {
      return this.notConfigured();
    }
    if (repo && !isBuilderReadableRepo(repo)) {
      return { ok: false, error: 'unknown_repo', repo };
    }
    const location = repo ? this.locate(repo) : null;
    const scope = location
      ? `repo:${location.fullName}${location.folder ? ` path:${location.folder}/` : ''}`
      : `org:${this.org}`;
    const request = () =>
      axios.get('https://api.github.com/search/code', {
        // text-match: the fragments say WHAT matched, which is what the line numbers are found by.
        headers: {
          ...this.headers,
          Accept: 'application/vnd.github.text-match+json',
        },
        params: {
          q: `${query} ${scope}`,
          per_page: BUILDER_GITHUB_SEARCH_MAX_RESULTS,
        },
        timeout: 20_000,
      });
    let response: Awaited<ReturnType<typeof request>>;
    // GitHub allows about 10 code searches a minute per token, and the agents send several at once:
    // each search waits for a slot, and a rate-limit answer is retried once after the wait GitHub
    // names (or refused, when that wait is too long).
    for (let attempt = 0; ; attempt += 1) {
      const slot = await this.pacer.acquire();
      if (!slot.ok) return this.rateLimited(slot.waitMs);
      try {
        response = await request();
        this.pacer.observe(response?.headers);
        break;
      } catch (error) {
        const answer = (
          error as { response?: { status?: number; headers?: any } }
        )?.response;
        if (isRateLimitError(error)) {
          this.pacer.observe(answer?.headers, answer?.status);
          if (attempt === 0) continue;
          return this.rateLimited(this.pacer.waitFor());
        }
        if (answer?.status === 422) return this.invalidQuery(error);
        return this.failure('search_failed', error);
      }
    }
    try {
      const items: any[] = response.data?.items ?? [];
      const terms = searchTerms(query, items);
      const seen = new Set<string>();
      const results = items
        .map((item) =>
          this.asReadable(String(item?.repository?.name ?? ''), item?.path),
        )
        .filter((hit): hit is { repo: string; path: string } => {
          if (!hit) return false;
          const key = `${hit.repo}:${hit.path}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      return {
        ok: true,
        totalCount: response.data?.total_count ?? items.length,
        results: options.lineNumbers
          ? await this.withLineNumbers(results, terms)
          : results,
      };
    } catch (error) {
      return this.failure('search_failed', error);
    }
  }

  /**
   * Product Hub research (12-15): merged pull requests in the monorepo whose title or description
   * matches `query`, merged in the last `days` days, newest first. Titles, numbers, dates and the
   * first lines of the description only; never a reviewer or an author. The issues search has its
   * own budget (30 a minute), apart from code search's pacer.
   */
  async searchMergedPulls(
    query: string,
    days = 120,
  ): Promise<Record<string, any>> {
    if (!this.isConfigured) return this.notConfigured();
    const words = query.replace(/["\\]/g, ' ').trim();
    if (!words) return { ok: true, totalCount: 0, results: [] };
    const since = new Date(Date.now() - days * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const repo = `${this.org}/${this.configService.githubMonorepo}`;
    try {
      const response = await axios.get('https://api.github.com/search/issues', {
        headers: this.headers,
        params: {
          q: `${words} repo:${repo} is:pr is:merged merged:>=${since}`,
          sort: 'updated',
          order: 'desc',
          per_page: 8,
        },
        timeout: 20_000,
      });
      const items: any[] = response.data?.items ?? [];
      return {
        ok: true,
        totalCount: response.data?.total_count ?? items.length,
        results: items.map((item) => ({
          number: Number(item?.number) || null,
          title: String(item?.title ?? '').slice(0, 200),
          mergedAt:
            String(
              item?.pull_request?.merged_at ?? item?.closed_at ?? '',
            ).slice(0, 10) || null,
          url: String(item?.html_url ?? ''),
          summary: String(item?.body ?? '')
            .replace(/<!--[\s\S]*?-->/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 400),
        })),
      };
    } catch (error) {
      if (isRateLimitError(error)) return this.rateLimited(60_000);
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      if (status === 422) return this.invalidQuery(error);
      return this.failure('search_failed', error);
    }
  }

  /**
   * Product Hub (12-30): pull requests merged in the last `days` days with `word` in the title,
   * newest first: number, title, link and when it merged. Null when GitHub could not say.
   */
  async mergedPullsTitled(
    word: string,
    days: number,
  ): Promise<
    { number: number; title: string; url: string; mergedAt: string }[] | null
  > {
    if (!this.isConfigured || !/^[A-Za-z0-9]+$/.test(word)) return null;
    const since = new Date(Date.now() - days * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const repo = `${this.org}/${this.configService.githubMonorepo}`;
    try {
      const response = await axios.get('https://api.github.com/search/issues', {
        headers: this.headers,
        params: {
          q: `${word} in:title repo:${repo} is:pr is:merged merged:>=${since}`,
          sort: 'updated',
          order: 'desc',
          per_page: 100,
        },
        timeout: 20_000,
      });
      return ((response.data?.items ?? []) as any[]).flatMap((item) => {
        const mergedAt = item?.pull_request?.merged_at;
        return mergedAt && item?.number
          ? [
              {
                number: Number(item.number),
                title: String(item.title ?? '').slice(0, 200),
                url: String(item.html_url ?? ''),
                mergedAt: String(mergedAt),
              },
            ]
          : [];
      });
    } catch (error) {
      this.failure('search_failed', error);
      return null;
    }
  }

  /**
   * Every file path in a service at `master`, service-relative — what the PRD path check looks
   * paths up in. Null when the tree came back truncated: a partial tree cannot say a file is
   * missing. Throws on a failed call; the caller decides what a failure means.
   */
  async serviceFiles(repo: string, ref = 'master'): Promise<string[] | null> {
    if (!this.isConfigured || !isBuilderReadableRepo(repo)) return null;
    const { tree, truncated } = await this.serviceTree(
      this.locate(repo),
      ref,
      ref !== 'master',
    );
    if (truncated) return null;
    return tree
      .filter((entry) => entry?.type === 'blob')
      .map((entry) => String(entry.path));
  }

  /**
   * One file's contents at a ref, optionally a range of its lines.
   *
   * Capped at a byte limit — a 6000-line service read in full would crowd out the reasoning the
   * interview needs. A capped read says the line it stopped at and the file's line count, so the
   * agent can read on with `startLine` instead of never seeing the rest of a large file.
   */
  async readFile(
    repo: string,
    path: string,
    ref?: string,
    lines: { startLine?: number; endLine?: number } = {},
  ): Promise<Record<string, any>> {
    if (!this.isConfigured) {
      return this.notConfigured();
    }
    if (!isBuilderReadableRepo(repo)) {
      return { ok: false, error: 'unknown_repo', repo };
    }
    try {
      const file = await this.fetchText(repo, path, ref);
      if ('error' in file) return { ok: false, ...file };
      return {
        ok: true,
        repo,
        path,
        size: file.size,
        ...sliceFileLines(file.text, lines),
      };
    } catch (error) {
      return this.failure('read_failed', error);
    }
  }

  /** A file's whole text, or why it has none. Throws on a failed call. */
  private async fetchText(
    repo: string,
    path: string,
    ref?: string,
  ): Promise<
    | { text: string; size: number }
    | { error: string; message?: string; path?: string }
  > {
    const location = this.locate(repo);
    const get = (contentPath: string) =>
      axios.get(
        `https://api.github.com/repos/${location.fullName}/contents/${contentPath}`,
        {
          headers: this.headers,
          params: ref ? { ref } : undefined,
          timeout: 20_000,
        },
      );
    let response;
    try {
      response = await get(
        location.folder ? `${location.folder}/${path}` : path,
      );
    } catch (error) {
      // A pinned ref from before the cutover is a commit of the old service
      // repo, where the service is the root (see serviceTree).
      if (!location.folder || !ref || !isNotFound(error)) throw error;
      response = await get(path);
    }
    const data = response.data;
    if (Array.isArray(data)) {
      return {
        error: 'path_is_directory',
        message: `"${path}" is a directory — use github_repo_tree instead.`,
      };
    }
    if (data?.encoding === 'base64' && typeof data?.content === 'string') {
      return {
        text: Buffer.from(data.content, 'base64').toString('utf8'),
        size: Number(data.size ?? 0),
      };
    }
    if (data?.encoding === 'none' && data?.download_url) {
      // Over 1 MB the contents API sends no body; the raw file is a second call.
      const raw = await axios.get(String(data.download_url), {
        headers: this.headers,
        responseType: 'text',
        transformResponse: (body) => body,
        timeout: 20_000,
      });
      return { text: String(raw.data ?? ''), size: Number(data.size ?? 0) };
    }
    return { error: 'unreadable_file', path };
  }

  /**
   * Line numbers for the first few search hits, so the agent can read the part that matched
   * with `startLine` rather than the whole file. Each file is a contents call, so only the top
   * hits get one, in parallel, and a failure leaves that hit without lines.
   */
  private async withLineNumbers(
    results: { repo: string; path: string }[],
    terms: string[],
  ): Promise<
    { repo: string; path: string; lines?: { line: number; text: string }[] }[]
  > {
    const numbered = await Promise.all(
      results.slice(0, SEARCH_HITS_WITH_LINES).map(async (hit) => {
        try {
          const file = await this.fetchText(hit.repo, hit.path);
          if ('error' in file) return hit;
          const lines = matchingLines(file.text, terms);
          return lines.length ? { ...hit, lines } : hit;
        } catch {
          return hit;
        }
      }),
    );
    return [...numbered, ...results.slice(SEARCH_HITS_WITH_LINES)];
  }

  /**
   * Repo file tree, optionally filtered to a subpath. Capped in entry count
   * for the same reason readFile is capped in bytes.
   */
  async repoTree(
    repo: string,
    path?: string,
    requestedRef?: string,
  ): Promise<Record<string, any>> {
    const explicitRef = Boolean(requestedRef);
    const ref = requestedRef || 'master';
    if (!this.isConfigured) {
      return this.notConfigured();
    }
    if (!isBuilderReadableRepo(repo)) {
      return { ok: false, error: 'unknown_repo', repo };
    }
    try {
      const { tree: all, truncated: githubTruncated } = await this.serviceTree(
        this.locate(repo),
        ref,
        explicitRef,
      );
      const prefix = path?.replace(/^\/+|\/+$/g, '');
      const filtered = all
        .filter((entry) => entry?.type === 'blob')
        .map((entry) => entry.path as string)
        .filter((entryPath) => !prefix || entryPath.startsWith(`${prefix}/`));
      const truncated = filtered.length > BUILDER_GITHUB_TREE_MAX_ENTRIES;
      return {
        ok: true,
        repo,
        ref,
        ...(prefix ? { path: prefix } : {}),
        totalCount: filtered.length,
        truncated,
        // GitHub's own truncation flag matters too: a huge repo's tree comes
        // back partial, and a confident "this file does not exist" drawn from
        // a partial tree is worse than no answer.
        githubTruncated,
        files: filtered.slice(0, BUILDER_GITHUB_TREE_MAX_ENTRIES),
      };
    } catch (error) {
      return this.failure('tree_failed', error);
    }
  }

  /**
   * The written documentation in one repo: markdown at its root and anywhere under `docs/`,
   * as paths only.
   *
   * An index rather than a search — the roadmap copilot lists these so it knows which page
   * explains an area before it spends a read on one. Filtered BEFORE the entry cap, unlike
   * `repoTree`: ally-be holds ~3,700 files, and a cap applied first would cut its docs/
   * folder off before a single page was listed. CHANGELOG.md is left out; it is a release
   * log, not a description of anything.
   */
  async listDocs(repo: string, ref = 'master'): Promise<Record<string, any>> {
    if (!this.isConfigured) {
      return this.notConfigured();
    }
    if (!isBuilderReadableRepo(repo)) {
      return { ok: false, error: 'unknown_repo', repo };
    }
    try {
      const { tree: all, truncated: githubTruncated } = await this.serviceTree(
        this.locate(repo),
        ref,
        ref !== 'master',
      );
      const docs = all
        .filter((entry) => entry?.type === 'blob')
        .map((entry) => entry.path as string)
        .filter(
          (entryPath) =>
            /\.md$/i.test(entryPath) &&
            (/^[^/]+$/.test(entryPath) || entryPath.startsWith('docs/')) &&
            !/^CHANGELOG\.md$/i.test(entryPath),
        );
      return {
        ok: true,
        repo,
        ref,
        totalCount: docs.length,
        truncated: docs.length > BUILDER_GITHUB_TREE_MAX_ENTRIES,
        githubTruncated,
        files: docs.slice(0, BUILDER_GITHUB_TREE_MAX_ENTRIES),
      };
    } catch (error) {
      return this.failure('docs_failed', error);
    }
  }

  /**
   * A code-search hit as the agent addresses it: a service plus a
   * service-relative path, the way every other tool here takes them.
   *
   * A monorepo hit becomes the service whose folder holds it (and the wiki's
   * folder becomes the wiki repo, which mirrors it). A hit in an archived
   * service repo is dropped: GitHub still indexes those repos, and their copy
   * of a file is the one frozen at the cutover — the current one is in the
   * monorepo. Root files of the monorepo belong to no readable repo and are
   * dropped too, since nothing could read them back.
   */
  private asReadable(
    repoName: string,
    path: unknown,
  ): { repo: string; path: string } | null {
    if (typeof path !== 'string' || !repoName) return null;
    const monorepo = this.configService.githubMonorepo;
    if (monorepo && repoName === monorepo) {
      const service = serviceForPath(path);
      if (service) return { repo: service, path: pathWithinService(path) };
      if (path.startsWith(`${BUILDER_WIKI_REPO}/`)) {
        return {
          repo: BUILDER_WIKI_REPO,
          path: path.slice(BUILDER_WIKI_REPO.length + 1),
        };
      }
      return null;
    }
    if (monorepo && isMonorepoService(repoName)) return null;
    return { repo: repoName, path };
  }

  private notConfigured(): Record<string, any> {
    return {
      ok: false,
      error: 'github_not_configured',
      message:
        'GITHUB_TOKEN is not set on this environment, so codebase lookups are unavailable. ' +
        'Say so plainly and continue the interview from the repo maps and the admin’s answers.',
    };
  }

  /**
   * GitHub's code-search budget is spent: the search was not sent. Still `search_failed`, so every
   * caller's handling is unchanged; `reason` and the message tell the model what to do instead.
   */
  private rateLimited(waitMs: number): Record<string, any> {
    const seconds = Math.max(1, Math.ceil(waitMs / 1_000));
    this.logger.warn(
      `Builder GitHub search_failed (rate_limited): next search in ${seconds}s`,
    );
    return {
      ok: false,
      error: 'search_failed',
      reason: 'rate_limited',
      retryAfterSeconds: seconds,
      message:
        'GitHub allows about 10 code searches a minute and they are used up, so this search was ' +
        `not run. Read the files you already found, or search again in about ${seconds} seconds. ` +
        'Send searches one or two at a time.',
    };
  }

  /** GitHub refused the query itself (422): the model should rewrite it, not retry it. */
  private invalidQuery(error: unknown): Record<string, any> {
    const data = (error as { response?: { data?: any } })?.response?.data;
    const detail = String(
      data?.errors?.[0]?.message ?? data?.message ?? 'Validation Failed',
    ).slice(0, 200);
    this.logger.warn(`Builder GitHub search_failed (invalid_query): ${detail}`);
    return {
      ok: false,
      error: 'search_failed',
      reason: 'invalid_query',
      message:
        `GitHub could not run that search (${detail}). Search again with a few plain words or ` +
        'one exact identifier.',
    };
  }

  private failure(code: string, error: unknown): Record<string, any> {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.warn(`Builder GitHub ${code}: ${message}`);
    return { ok: false, error: code, message };
  }
}
