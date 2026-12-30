import { Injectable } from '@nestjs/common';
import {
  BUILDER_WIKI_REPO,
  isBuilderReadableRepo,
} from '../constants/builder-repos.constants';
import { BuilderRepoMapRepository } from '../repository/builder-knowledge.repository';
import { BuilderCatalogService } from './builder-catalog.service';
import { BuilderGithubReadService } from './builder-github-read.service';

/** Map lines a `knowledge` lookup returns per repo, so one answer stays small. */
const KNOWLEDGE_LINES_PER_REPO = 12;
const KNOWLEDGE_CATALOG_HITS = 10;

/**
 * The one set of code tools in ally-be (Strategy port plan P8). Every agent that reads Ally's
 * code calls these: Builder's interview (`github_search_code`, `github_read_file`,
 * `github_repo_tree`), the Roadmap copilot and the PM-agent lanes that borrow its tools, the
 * Product Manual's agent, and the Strategy Agent (`code_search`, `code_read`, `code_tree`, and
 * through the agent gateway `code_knowledge`). Each caller keeps its own tool names, descriptions
 * and summaries, because those are prompt text; what they share is this one implementation of
 * what a code lookup does.
 *
 * Two levels. The quick level is `knowledge`: the capability catalogue and the Repo Knowledge
 * Packs `builder-context-refresh` already stores, with no GitHub call, which answers "does X
 * exist, where, what is it called" most of the time. The second is search, read and tree over
 * the GitHub API, through BuilderGithubReadService (line ranges, files over 1 MB, the repo
 * allow-list, fail-soft errors). Deep questions ("what breaks if…") are for a runner job, not
 * these tools.
 *
 * The search, read and tree methods keep BuilderGithubReadService's names and arguments, so a
 * caller (and its tests) moved onto this service sees exactly the calls it made before.
 *
 * Every method answers rather than throws: `{ ok: false, error }` when it could not look.
 */
@Injectable()
export class CodeToolsService {
  constructor(
    private readonly github: BuilderGithubReadService,
    private readonly catalog: BuilderCatalogService,
    private readonly repoMaps: BuilderRepoMapRepository,
  ) {}

  /** Whether the GitHub-backed tools work here (a GitHub token is set). */
  get isConfigured(): boolean {
    return this.github.isConfigured;
  }

  /** Code search across the readable repos, or one of them (BuilderGithubReadService.searchCode). */
  searchCode(
    ...args: Parameters<BuilderGithubReadService['searchCode']>
  ): Promise<Record<string, any>> {
    return this.github.searchCode(...args);
  }

  /** Merged pull requests matching a few words (BuilderGithubReadService.searchMergedPulls). */
  searchMergedPulls(
    ...args: Parameters<BuilderGithubReadService['searchMergedPulls']>
  ): Promise<Record<string, any>> {
    return this.github.searchMergedPulls(...args);
  }

  /** Merged pull requests with a word in the title (BuilderGithubReadService.mergedPullsTitled). */
  mergedPullsTitled(
    ...args: Parameters<BuilderGithubReadService['mergedPullsTitled']>
  ): ReturnType<BuilderGithubReadService['mergedPullsTitled']> {
    return this.github.mergedPullsTitled(...args);
  }

  /** One file, or a range of its lines (BuilderGithubReadService.readFile). */
  readFile(
    ...args: Parameters<BuilderGithubReadService['readFile']>
  ): Promise<Record<string, any>> {
    return this.github.readFile(...args);
  }

  /** Files in a repo, optionally under one folder (BuilderGithubReadService.repoTree). */
  repoTree(
    ...args: Parameters<BuilderGithubReadService['repoTree']>
  ): Promise<Record<string, any>> {
    return this.github.repoTree(...args);
  }

  /** Search the developer wiki (its own repo). */
  wikiSearch(query: string): Promise<Record<string, any>> {
    return this.github.searchCode(query, BUILDER_WIKI_REPO);
  }

  /** Read one developer wiki page by path. */
  wikiRead(
    path: string,
    range?: { startLine?: number; endLine?: number },
  ): Promise<Record<string, any>> {
    return range
      ? this.github.readFile(BUILDER_WIKI_REPO, path, undefined, range)
      : this.github.readFile(BUILDER_WIKI_REPO, path);
  }

  /** Whether a repo name is one the code tools may read (the monorepo apps and the wiki). */
  isReadable(repo: string): boolean {
    return isBuilderReadableRepo(repo);
  }

  /**
   * The quick tool: "does X exist, where, and what is it called", answered from what is already
   * stored. Capability catalogue hits (hand-written capabilities, the AI task registry, connected
   * skills, generated module/table/route/screen catalogues), then the lines of each Repo
   * Knowledge Pack that mention the query's words, with the pack's commit and date so the reader
   * knows how fresh it is. No GitHub call and no model call.
   */
  async knowledge(query: string, repo?: string): Promise<Record<string, any>> {
    const text = String(query ?? '').trim();
    if (!text) return { ok: false, error: 'Give me something to look up.' };
    if (repo && !isBuilderReadableRepo(repo)) {
      return { ok: false, error: 'unknown_repo', repo };
    }
    const words = [
      ...new Set(
        text
          .toLowerCase()
          .split(/[^a-z0-9_/-]+/)
          .filter((word) => word.length >= 3),
      ),
    ].slice(0, 8);
    const [hits, maps] = await Promise.all([
      this.catalog.search(text, KNOWLEDGE_CATALOG_HITS),
      repo
        ? this.repoMaps.findByRepo(repo).then((row) => (row ? [row] : []))
        : this.repoMaps.listAll(),
    ]);
    const catalog = hits
      .filter((hit) => !repo || hit.repo === repo)
      .map((hit) => ({
        kind: hit.kind,
        repo: hit.repo,
        name: hit.name,
        ...(hit.path ? { path: hit.path } : {}),
        ...(hit.detail ? { detail: hit.detail.slice(0, 600) } : {}),
      }));
    const repoMaps = maps
      .map((map) => {
        const lines = (map.mapMd ?? '')
          .split('\n')
          .filter(
            (line) =>
              words.length > 0 &&
              words.some((word) => line.toLowerCase().includes(word)),
          )
          .slice(0, KNOWLEDGE_LINES_PER_REPO)
          .map((line) => line.trim().slice(0, 300));
        return {
          repo: map.repo,
          commitSha: map.commitSha ?? null,
          generatedAt: map.generatedAt ? map.generatedAt.toISOString() : null,
          lines,
        };
      })
      .filter((map) => map.lines.length > 0);
    return {
      ok: true,
      catalog,
      repoMaps,
      ...(catalog.length || repoMaps.length
        ? {}
        : {
            note: 'Nothing stored mentions that. Search the code before concluding it does not exist.',
          }),
    };
  }
}
