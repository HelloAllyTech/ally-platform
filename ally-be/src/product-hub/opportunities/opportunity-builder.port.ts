import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { PermissionsService } from 'src/authorization/service/permissions.service';
import { BUILDER_REPOS } from 'src/builder/constants/builder-repos.constants';
import { BuilderSessionService } from 'src/builder/service/builder-session.service';

import type { HubStage } from './opportunity-stage.rules';

export const HUB_BUILDER = Symbol('HUB_BUILDER');

/** One pull request a linked Builder session opened. */
export interface HubBuildPr {
  repo: string;
  number: number;
  url: string;
  /** open / closed, as GitHub last said; merged when it has a merge time. */
  state: string | null;
  merged: boolean;
  mergedAt?: Date | null;
}

/** What the Hub shows of a linked Builder session. */
export interface HubBuildState {
  sessionId: string;
  /** Builder's own status: INTERVIEWING, PRD_READY, BUILDING, COMPLETED, FAILED, … */
  status: string;
  /** A build run was dispatched at least once: the Opportunity reads as Building. */
  started: boolean;
  prs: HubBuildPr[];
}

/**
 * The Hub's one seam into Builder (12-15, "Send to Builder"). Builder is used as it is: a session
 * created the way the old Roadmap's "Open in Builder" creates one (a hand-off context the
 * interview reads first), then Builder's own planning, design approval and build. The Hub only
 * reads what came of it. A port so the Hub's specs fake it.
 */
export interface HubBuilderPort {
  /** The repos Builder can work in, for the leader to pick from. */
  repos(): { repo: string; description: string }[];
  /** Builder's own gate: the Builder toggle and the Builder edit permission. */
  mayBuild(userId: number): Promise<boolean>;
  open(
    userId: number,
    input: { title: string; handoff: string; ref: string },
  ): Promise<string>;
  /** A session a lost race left behind: archived, never deleted. */
  archive(sessionId: string, userId: number): Promise<void>;
  states(sessionIds: string[]): Promise<Map<string, HubBuildState>>;
}

/** An accepted Opportunity reads as Building once its Builder session has dispatched a build. */
export function withBuild(stage: HubStage, build: HubBuildState | undefined) {
  return stage === 'accepted' && build?.started ? 'building' : stage;
}

/**
 * Its PRs are all merged: the page asks whether to Mark released. Never moves it by itself
 * (Released is a person's click, as on the old Roadmap).
 */
export const releaseReady = (
  stage: HubStage,
  build: HubBuildState | undefined,
) =>
  (stage === 'building' || stage === 'accepted') &&
  !!build?.prs.length &&
  build.prs.every((p) => p.merged || p.state === 'closed') &&
  build.prs.some((p) => p.merged);

const firstSentence = (text: string) =>
  text.split(/(?<=\.)\s/)[0]?.trim() ?? text;

@Injectable()
export class HubBuilderAdapter implements HubBuilderPort {
  constructor(
    private readonly sessions: BuilderSessionService,
    private readonly permissions: PermissionsService,
    private readonly toggles: FeatureToggleService,
    private readonly db: DataSource,
  ) {}

  repos() {
    return BUILDER_REPOS.map((r) => ({
      repo: r.repo,
      description: firstSentence(r.description),
    }));
  }

  async mayBuild(userId: number): Promise<boolean> {
    const [permissions, toggle] = await Promise.all([
      this.permissions.getUserPermissions(userId),
      this.toggles.hasToggle(userId, FeatureToggleKey.BUILDER),
    ]);
    return toggle && permissions.includes(PERMISSIONS.EDIT_BUILDER);
  }

  async open(
    userId: number,
    input: { title: string; handoff: string; ref: string },
  ): Promise<string> {
    // 12-15: no repos are saved on the session. Builder's own plan names the repos it changes and
    // its design run takes them from there; a person confirms them in the start-build dialog.
    const session = await this.sessions.createSession(userId, {
      title: input.title,
      handoffContext: input.handoff,
      requestRef: input.ref,
    });
    return session.id;
  }

  async archive(sessionId: string, userId: number): Promise<void> {
    await this.sessions.archiveSession(sessionId, userId);
  }

  async states(sessionIds: string[]): Promise<Map<string, HubBuildState>> {
    const out = new Map<string, HubBuildState>();
    const ids = [...new Set(sessionIds.filter(Boolean))];
    if (!ids.length) return out;
    const [sessions, prs] = await Promise.all([
      this.db.query(
        `SELECT s."id", s."status",
                EXISTS (SELECT 1 FROM "builder_build_runs" r WHERE r."sessionId" = s."id") AS "started"
           FROM "builder_sessions" s
          WHERE s."id" = ANY($1::uuid[])`,
        [ids],
      ),
      this.db.query(
        `SELECT "sessionId", "repo", "prNumber", "prUrl", "state", "mergedAt"
           FROM "builder_pull_requests"
          WHERE "sessionId" = ANY($1::uuid[])
          ORDER BY "createdAt" ASC`,
        [ids],
      ),
    ]);
    for (const s of sessions as {
      id: string;
      status: string;
      started: boolean;
    }[]) {
      out.set(s.id, {
        sessionId: s.id,
        status: s.status,
        started: !!s.started,
        prs: [],
      });
    }
    for (const p of prs as {
      sessionId: string;
      repo: string;
      prNumber: number;
      prUrl: string;
      state: string | null;
      mergedAt: Date | null;
    }[]) {
      out.get(p.sessionId)?.prs.push({
        repo: p.repo,
        number: Number(p.prNumber),
        url: p.prUrl,
        state: p.state ?? null,
        merged: !!p.mergedAt,
        mergedAt: p.mergedAt,
      });
    }
    return out;
  }
}
