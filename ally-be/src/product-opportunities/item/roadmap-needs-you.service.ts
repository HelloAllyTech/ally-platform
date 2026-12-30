import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { DEBRIEF_AGENT_KEY } from 'src/common/constants/debrief-agent.constants';
import { RoadmapRoleService } from 'src/product-planning/service/roadmap-role.service';
import {
  RoadmapRole,
  roleAtLeast,
} from 'src/product-planning/util/roadmap-role.util';
import { RoadmapItemReadService } from './roadmap-item-read.service';
import type { ItemRow } from './roadmap-item.types';

/**
 * Agent work that waits on a person and is not an idea yet (US-40, US-54, US-58):
 *
 * - `suggestedDrafts`: PM Agent cards waiting for review (Suggested drafts). Owners.
 * - `pmCardStuck`: a PM Agent card whose filing stopped and needs a decision. Owners.
 * - `lessonsProposed`: lessons the PM Agent proposed, from its unread notices. Owners.
 * - `debriefHandoff`: Debrief hand-offs (needs code, or a defect) waiting for approval. Builders and Owners.
 * - `debriefHandoffFailed`: a Debrief hand-off whose filing failed. Builders and Owners.
 */
export type NeedsYouAgentKey =
  | 'suggestedDrafts'
  | 'pmCardStuck'
  | 'lessonsProposed'
  | 'debriefHandoff'
  | 'debriefHandoffFailed';

export interface NeedsYouAgentEntry {
  key: NeedsYouAgentKey;
  count: number;
  /** When the oldest of them started waiting (ISO), when known. */
  since: string | null;
  /** The unread notices this line stands for, to mark read when it is opened. */
  noticeIds?: string[];
}

/** `GET /v1/roadmap/notifications?view=needs-you`: what the badge and the Needs-you view read. */
export interface RoadmapNeedsYouSummary {
  /** The badge: one per idea, plus one per agent line. */
  count: number;
  /** Ideas waiting on you, oldest wait first, each with its `whyHere`. */
  items: ItemRow[];
  agents: NeedsYouAgentEntry[];
  /** Unread notice groups in the inbox (`roadmap_notifications`). */
  unread: number;
}

/** PM Agent card statuses that wait for a decision (PM_NEEDS_YOU_STATUSES). */
const PM_STUCK = ['failed', 'needs_attention', 'merged_not_released'];

const iso = (value: unknown): string | null => {
  if (!value) return null;
  const d = new Date(value as string);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/**
 * The one Needs-you read (US-40). Ideas come from the read model's why-here rules; agent work
 * that is not an idea yet is counted live from its own tables, so a line goes away the moment
 * the work is done, wherever it was done. Every agent count is best effort: a table that cannot
 * be read leaves its line out and never fails the badge.
 */
@Injectable()
export class RoadmapNeedsYouService {
  private readonly logger = LoggerService.getInstance(
    RoadmapNeedsYouService.name,
  );

  constructor(
    private readonly reader: RoadmapItemReadService,
    private readonly roles: RoadmapRoleService,
    private readonly dataSource: DataSource,
  ) {}

  async summary(userId: number): Promise<RoadmapNeedsYouSummary> {
    const role = await this.roles.roleOf(userId);
    if (role === 'none') return { count: 0, items: [], agents: [], unread: 0 };
    const [items, agents, unread] = await Promise.all([
      this.reader.needsYou(userId),
      this.agents(userId, role),
      this.unread(userId),
    ]);
    return { count: items.length + agents.length, items, agents, unread };
  }

  /** Agent lines for this person's role, empty ones left out. */
  async agents(
    userId: number,
    role: RoadmapRole,
  ): Promise<NeedsYouAgentEntry[]> {
    const out: NeedsYouAgentEntry[] = [];
    const push = (entry: NeedsYouAgentEntry | null) => {
      if (entry && entry.count > 0) out.push(entry);
    };
    if (role === 'owner') {
      push(
        await this.count(
          'suggestedDrafts',
          `SELECT count(*)::int AS n, min("createdAt") AS since
             FROM "pm_agent_cards" WHERE status = 'open'`,
        ),
      );
      push(
        await this.count(
          'pmCardStuck',
          `SELECT count(*)::int AS n, min("updatedAt") AS since
             FROM "pm_agent_cards"
            WHERE status = ANY($1::text[]) AND "needsYouDismissedAt" IS NULL`,
          [PM_STUCK],
        ),
      );
      push(await this.lessonNotices(userId));
    }
    if (roleAtLeast(role, 'builder')) {
      const handoffs = `SELECT count(*)::int AS n,
                min(COALESCE(evidence->'handoff'->>'at', "createdAt"::text)) AS since
           FROM "agent_lessons"
          WHERE "agentKey" = $1 AND status = 'proposed'
            AND change->>'ideaKind' IN ('needs_code', 'defect')
            AND evidence->'handoff'->>'status' = 'waiting'
            AND NOT (COALESCE(evidence, '{}'::jsonb) ? 'stopped')`;
      push(
        await this.count(
          'debriefHandoff',
          `${handoffs} AND evidence->'handoff'->'lastError'->>'message' IS NULL`,
          [DEBRIEF_AGENT_KEY],
        ),
      );
      push(
        await this.count(
          'debriefHandoffFailed',
          `${handoffs} AND evidence->'handoff'->'lastError'->>'message' IS NOT NULL`,
          [DEBRIEF_AGENT_KEY],
        ),
      );
    }
    return out;
  }

  private async count(
    key: NeedsYouAgentKey,
    sql: string,
    params: unknown[] = [],
  ): Promise<NeedsYouAgentEntry | null> {
    try {
      const rows: { n: number | string; since: unknown }[] =
        await this.dataSource.query(sql, params);
      const n = Number(rows?.[0]?.n ?? 0) || 0;
      return { key, count: n, since: iso(rows?.[0]?.since) };
    } catch (error) {
      this.logger.warn(
        `Needs you could not count ${key}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  /** Proposed lessons: the PM Agent's unread `lesson_proposed` notices to this Owner. */
  private async lessonNotices(
    userId: number,
  ): Promise<NeedsYouAgentEntry | null> {
    try {
      const rows: { id: string; createdAt: unknown }[] =
        await this.dataSource.query(
          `SELECT id, "createdAt" FROM "roadmap_notifications"
            WHERE "recipientUserId" = $1 AND "readAt" IS NULL AND kind = 'activity'
              AND payload->>'source' = 'pm_agent'
              AND payload->>'sourceKind' = 'lesson_proposed'
            ORDER BY "createdAt" ASC LIMIT 50`,
          [userId],
        );
      if (!rows?.length) return null;
      return {
        key: 'lessonsProposed',
        count: rows.length,
        since: iso(rows[0].createdAt),
        noticeIds: rows.map((r) => String(r.id)),
      };
    } catch {
      return null;
    }
  }

  private async unread(userId: number): Promise<number> {
    try {
      const rows: { n: number | string }[] = await this.dataSource.query(
        `SELECT count(DISTINCT "groupKey")::int AS n FROM "roadmap_notifications"
          WHERE "recipientUserId" = $1 AND "readAt" IS NULL`,
        [userId],
      );
      return Number(rows?.[0]?.n ?? 0) || 0;
    } catch {
      return 0;
    }
  }
}
