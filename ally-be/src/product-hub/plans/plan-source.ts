import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { AppConfigService } from 'src/config/config.service';
import { PLAN_SOURCE, isPlanPath } from './plans.rules';

/** One plan file on the plans branch. `sha` is its content's: it changes when the file does. */
export interface PlanFile {
  path: string;
  sha: string;
  size: number;
}

/**
 * Where saved plans are read from. A port, so specs fake it: the real one calls GitHub.
 */
export interface PlanSourcePort {
  /**
   * Every plan file there is. Empty when the branch is not there yet; null when this environment
   * has no token to read the private repository with (nothing to do, and nothing wrong).
   */
  list(): Promise<PlanFile[] | null>;
  /** One file's text. */
  read(file: PlanFile): Promise<string>;
}

export const PLAN_SOURCE_PORT = Symbol('PLAN_SOURCE_PORT');

const API = 'https://api.github.com';
const TIMEOUT_MS = 20_000;

/**
 * Plans on the `plans` branch of the private repository, read with the token that already reads
 * the changelog from it (`Contents: read`; ally-be never writes there). One call lists the branch's
 * files (the Git trees API, which has no 1,000-file folder limit), then one call per new file.
 */
@Injectable()
export class GithubPlanSource implements PlanSourcePort {
  constructor(private readonly config: AppConfigService) {}

  private get repo(): string {
    return `${API}/repos/${this.config.githubOrg}/${PLAN_SOURCE.REPO}`;
  }

  private headers(token: string, accept: string) {
    return {
      Accept: accept,
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }

  async list(): Promise<PlanFile[] | null> {
    const token = this.config.changelogSourceToken;
    if (!token) return null;
    let tree: { path?: string; type?: string; sha?: string; size?: number }[];
    try {
      const res = await axios.get<{ tree?: typeof tree }>(
        `${this.repo}/git/trees/${PLAN_SOURCE.BRANCH}`,
        {
          params: { recursive: 1 },
          headers: this.headers(token, 'application/vnd.github+json'),
          timeout: TIMEOUT_MS,
        },
      );
      tree = res.data?.tree ?? [];
    } catch (error) {
      // No plans branch yet: nobody has saved a plan. (A token that cannot see the private
      // repository answers 404 too; the changelog reader warns about that one at boot.)
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      if (status === 404) return [];
      throw error;
    }
    return tree
      .filter(
        (f): f is { path: string; type: string; sha: string; size?: number } =>
          f.type === 'blob' &&
          typeof f.path === 'string' &&
          typeof f.sha === 'string' &&
          isPlanPath(f.path),
      )
      .map((f) => ({ path: f.path, sha: f.sha, size: f.size ?? 0 }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async read(file: PlanFile): Promise<string> {
    const token = this.config.changelogSourceToken;
    const path = file.path.split('/').map(encodeURIComponent).join('/');
    const res = await axios.get<string>(`${this.repo}/contents/${path}`, {
      params: { ref: PLAN_SOURCE.BRANCH },
      headers: this.headers(token, 'application/vnd.github.raw'),
      // Markdown, as text: never parsed as anything else.
      responseType: 'text',
      transformResponse: [(data: string) => data],
      timeout: TIMEOUT_MS,
    });
    return String(res.data ?? '');
  }
}
