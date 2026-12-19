import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { AppConfigService } from 'src/config/config.service';
import { MANUAL_SYNC_COMPARE_MAX_COMMITS } from '../constants/manual-sync.constants';

export interface MasterCompare {
  /** Commits after `base` up to `head`, oldest first (at most one page). */
  shas: string[];
  /** True when GitHub had more than one page: run the reconcile again to continue. */
  truncated: boolean;
}

/** Read-only GitHub calls the sync needs. Throws on failure: a reconcile that cannot read GitHub must not advance. */
@Injectable()
export class ManualSyncGithubService {
  constructor(private readonly config: AppConfigService) {}

  get repoName(): string {
    return this.config.githubMonorepo;
  }

  private get repoPath(): string {
    return `${this.config.githubOrg}/${this.config.githubMonorepo}`;
  }

  private get headers(): Record<string, string> {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.config.githubToken}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }

  get configured(): boolean {
    return Boolean(this.config.githubToken);
  }

  get backfillDays(): number {
    return this.config.manualSyncBackfillDays;
  }

  /** The newest master commit made at or before `until`, or null when master has none that old. */
  async commitAtOrBefore(until: Date): Promise<string | null> {
    const { data } = await axios.get(
      `https://api.github.com/repos/${this.repoPath}/commits`,
      {
        headers: this.headers,
        params: { sha: 'master', until: until.toISOString(), per_page: 1 },
        timeout: 15_000,
      },
    );
    const sha = data?.[0]?.sha;
    return typeof sha === 'string' ? sha : null;
  }

  async masterHead(): Promise<string> {
    const { data } = await axios.get(
      `https://api.github.com/repos/${this.repoPath}/commits/master`,
      { headers: this.headers, timeout: 15_000 },
    );
    if (typeof data?.sha !== 'string')
      throw new Error('master head unreadable');
    return data.sha;
  }

  async compare(base: string, head: string): Promise<MasterCompare> {
    const { data } = await axios.get(
      `https://api.github.com/repos/${this.repoPath}/compare/${base}...${head}`,
      {
        headers: this.headers,
        params: { per_page: MANUAL_SYNC_COMPARE_MAX_COMMITS, page: 1 },
        timeout: 20_000,
      },
    );
    const shas: string[] = (data?.commits ?? [])
      .map((c: { sha?: string }) => c.sha)
      .filter((s: unknown): s is string => typeof s === 'string');
    const total = Number(data?.total_commits ?? shas.length);
    return { shas, truncated: total > shas.length };
  }

  /** Paths a commit changed (renames count under both names). GitHub lists up to 300 files per commit. */
  async commitFiles(sha: string): Promise<string[]> {
    const out = new Set<string>();
    for (let page = 1; page <= 3; page += 1) {
      const { data } = await axios.get(
        `https://api.github.com/repos/${this.repoPath}/commits/${sha}`,
        {
          headers: this.headers,
          params: { per_page: 100, page },
          timeout: 20_000,
        },
      );
      const files: Array<{ filename?: string; previous_filename?: string }> =
        data?.files ?? [];
      for (const f of files) {
        if (f.filename) out.add(f.filename);
        if (f.previous_filename) out.add(f.previous_filename);
      }
      if (files.length < 100) break;
    }
    return [...out];
  }

  /** The commit's first message line and each changed file's patch (GitHub omits patches of huge or binary files). */
  async commitDiff(
    sha: string,
  ): Promise<{ title: string; files: Array<{ path: string; patch: string }> }> {
    const { data } = await axios.get(
      `https://api.github.com/repos/${this.repoPath}/commits/${sha}`,
      { headers: this.headers, params: { per_page: 100 }, timeout: 30_000 },
    );
    const title = String(data?.commit?.message ?? '')
      .split('\n')[0]
      .slice(0, 300);
    const files = (data?.files ?? [])
      .filter(
        (f: { filename?: string; patch?: string }) => f.filename && f.patch,
      )
      .map((f: { filename: string; patch: string }) => ({
        path: f.filename,
        patch: f.patch,
      }));
    return { title, files };
  }
}
