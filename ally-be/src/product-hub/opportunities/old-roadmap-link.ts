import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { RoadmapItemReadService } from 'src/product-opportunities/item/roadmap-item-read.service';
import { titleOf } from 'src/product-opportunities/item/roadmap-item-query.util';
import {
  MANUAL_IDEA_STAGES,
  type IdeaStage,
} from 'src/product-planning/util/plan-stage.util';
import { hubStageOf, type HubStage } from './opportunity-stage.rules';

/**
 * An imported Opportunity as its old Roadmap item has it (chunk 10d). The old
 * `roadmap_opportunities` row is the one source of truth for every field both systems hold: the
 * Hub reads it here and writes it through the old Roadmap's own routes.
 */
export interface OldItemView {
  oldId: string;
  code: string;
  title: string;
  ideaStage: IdeaStage;
  stage: HubStage;
  /** Who builds it on the old Roadmap; else the old row's owner, read-only (`leadFromOwner`). */
  lead: { userId: number; name: string | null } | null;
  leadFromOwner: boolean;
  goal: { id: string; name: string } | null;
  plannedMonth: string | null;
  size: string | null;
  releasedAt: string | null;
  /** `read_model`: the old Roadmap's own read (the viewer has an old Roadmap role); `row`: the row alone. */
  source: 'read_model' | 'row';
}

export interface OldRoadmapLinkPort {
  /** The old items behind these codes, by upper-case code. Codes with no live old row are left out. */
  views(userId: number, codes: string[]): Promise<Map<string, OldItemView>>;
}

export const OLD_ROADMAP_LINK = Symbol('OLD_ROADMAP_LINK');

interface OldRow {
  id: string;
  code: string;
  description: string | null;
  stage: string | null;
  stageOverride: string | null;
  reviewState: string | null;
  ownerUserId: number | null;
  ownerName: string | null;
  releasedAt: Date | null;
  plannedMonth: string | null;
  effort: string | null;
  goalId: string | null;
  goalName: string | null;
}

/**
 * The stage from the row alone, for a Hub holder the old read model refuses. Same order as the
 * old Roadmap's: a hand-set stage, then declined, archived, released; anything else is still to build.
 */
export function rowIdeaStage(r: {
  stage: string | null;
  stageOverride: string | null;
  reviewState: string | null;
}): IdeaStage {
  if (
    r.stageOverride &&
    (MANUAL_IDEA_STAGES as readonly string[]).includes(r.stageOverride)
  ) {
    return r.stageOverride as IdeaStage;
  }
  if (r.reviewState === 'declined') return 'not_pursuing';
  if (r.stage === 'archived') return 'archived';
  if (r.stage === 'released') return 'released';
  return 'planned';
}

const iso = (d: Date | string | null | undefined) =>
  d == null ? null : new Date(d).toISOString();

@Injectable()
export class OldRoadmapLink implements OldRoadmapLinkPort {
  private readonly logger = LoggerService.getInstance(OldRoadmapLink.name);

  constructor(
    private readonly db: DataSource,
    private readonly reader: RoadmapItemReadService,
  ) {}

  async views(userId: number, codes: string[]) {
    const out = new Map<string, OldItemView>();
    const wanted = [...new Set(codes.map((c) => c.toUpperCase()))];
    if (!wanted.length) return out;
    const rows: OldRow[] = await this.db.query(
      `SELECT o."id", o."code", o."description", o."stage", o."stageOverride", o."reviewState",
              o."ownerUserId", u."name" AS "ownerName", o."releasedAt", o."plannedMonth",
              o."effort", g."id" AS "goalId", g."name" AS "goalName"
         FROM "roadmap_opportunities" o
         LEFT JOIN "users" u ON u."id" = o."ownerUserId"
         LEFT JOIN "roadmap_product_goals" g ON g."name" = o."productGoal"
        WHERE upper(o."code") = ANY($1) AND o."deletedAt" IS NULL`,
      [wanted],
    );
    for (const r of rows) {
      const ideaStage = rowIdeaStage(r);
      const owner =
        r.ownerUserId == null
          ? null
          : { userId: Number(r.ownerUserId), name: r.ownerName ?? null };
      out.set(String(r.code).toUpperCase(), {
        oldId: r.id,
        code: String(r.code),
        title: titleOf(r.description),
        ideaStage,
        stage: hubStageOf(ideaStage),
        lead: owner,
        leadFromOwner: !!owner,
        goal: r.goalId ? { id: r.goalId, name: String(r.goalName) } : null,
        plannedMonth: r.plannedMonth ?? null,
        size: r.effort ?? null,
        releasedAt: iso(r.releasedAt),
        source: 'row',
      });
    }
    if (!out.size) return out;

    // The old Roadmap's own read wins: the same stage, builder and details its board shows.
    let items: Awaited<ReturnType<RoadmapItemReadService['rowsFor']>> = [];
    try {
      items = await this.reader.rowsFor(
        userId,
        [...out.values()].map((v) => v.oldId),
      );
    } catch (err) {
      // No old Roadmap role, or the read failed: the row alone still answers.
      this.logger.info(
        `[PRODUCT_HUB_OLD_LINK] old read model unavailable for user=${userId}: ${(err as Error).message}`,
      );
      return out;
    }
    for (const item of items) {
      const key = item.code.toUpperCase();
      const base = out.get(key);
      if (!base) continue;
      const lead = item.lead
        ? { userId: item.lead.id, name: item.lead.name ?? null }
        : null;
      out.set(key, {
        ...base,
        title: item.title,
        ideaStage: item.ideaStage,
        stage: hubStageOf(item.ideaStage),
        lead: lead ?? base.lead,
        leadFromOwner: !lead && !!base.lead,
        goal: item.goal ?? null,
        plannedMonth: item.plannedMonth,
        size: item.size ?? null,
        releasedAt: item.releasedAt,
        source: 'read_model',
      });
    }
    return out;
  }
}
