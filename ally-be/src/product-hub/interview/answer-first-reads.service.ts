import { Inject, Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { RoadmapStrategyContextService } from 'src/product-opportunities/service/roadmap-strategy-context.service';
import {
  RoadmapGoalImpactRepository,
  RoadmapStrategyGoalRepository,
} from 'src/product-opportunities/repository/roadmap-strategy.repository';
import { RoadmapProductGoalRepository } from 'src/product-opportunities/repository/roadmap-taxonomy.repository';
import { StrategyTargetOrgType } from 'src/strategy-agent/enum/strategy-agent.enum';
import type { OptionCatalog } from './answer-first.rules';
import type { StrategyStatement } from './interview.rules';
import { STRATEGY_LINK, type StrategyLinkPort } from './strategy-link.service';

/** Roles that only test or run the platform: never an audience for an idea. */
const NOT_AN_AUDIENCE = /^(E2E_|SUPER_DUPER_ADMIN$)/;
const SUMMARY_MAX = 6000;

/** `HELPLINE_SUPERVISOR` → `Helpline supervisor`; `crisis_line` → `Crisis line`. */
export const humanise = (name: string): string => {
  const s = String(name ?? '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : s;
};

/** A strategy section's statements, by the Strategy Agent's section key. */
const section = (all: StrategyStatement[], key: string) =>
  all
    .filter((s) => s.sectionKey === key)
    .map((s) => ({ id: s.id, text: s.statement, status: s.status }));

/**
 * Chunk 10q: what the idea agent reads to propose answers instead of asking.
 *
 *  - `catalog()`: names only. Ally's roles (the `groups` table, which is global) with how many
 *    people hold each, and the organisation types Ally serves with how many target orgs are of
 *    each. No person, no tenant, no organisation name.
 *  - `strategyOverview()`: the strategy as the old Roadmap copilot read it (`renderForCopilot`:
 *    the Strategy Agent's document, else the strategy page), its bets, won't-dos and who we serve
 *    from the Strategy Agent's statements, the strategy and product goals, and the stored goal
 *    impact when the idea came from the old Roadmap.
 *
 * Read-only. Every read degrades to empty rather than failing the run.
 */
@Injectable()
export class HubAnswerFirstReads {
  private readonly logger = LoggerService.getInstance(HubAnswerFirstReads.name);

  constructor(
    private readonly db: DataSource,
    @Inject(STRATEGY_LINK) private readonly strategy: StrategyLinkPort,
    @Optional()
    private readonly strategyContext?: RoadmapStrategyContextService,
    @Optional() private readonly strategyGoals?: RoadmapStrategyGoalRepository,
    @Optional() private readonly productGoals?: RoadmapProductGoalRepository,
    @Optional() private readonly goalImpact?: RoadmapGoalImpactRepository,
  ) {}

  async catalog(): Promise<{
    roles: { name: string; people: number }[];
    orgTypes: { name: string; targetOrgs: number }[];
  }> {
    const roles: { name: string; people: string }[] = await this.db
      .query(
        `SELECT g."name", COUNT(ug."id") AS "people"
           FROM "groups" g LEFT JOIN "user_groups" ug ON ug."groupId" = g."id"
          GROUP BY g."name" ORDER BY COUNT(ug."id") DESC, g."name"`,
      )
      .catch(() => []);
    const counts: { orgType: string; n: string }[] = await this.db
      .query(
        `SELECT "orgType", COUNT(*) AS "n" FROM "strategy_target_orgs"
          WHERE "orgType" IS NOT NULL GROUP BY "orgType"`,
      )
      .catch(() => []);
    const byType = new Map(counts.map((c) => [c.orgType, Number(c.n)]));
    return {
      roles: roles
        .filter((r) => !NOT_AN_AUDIENCE.test(r.name))
        .map((r) => ({ name: humanise(r.name), people: Number(r.people) })),
      orgTypes: Object.values(StrategyTargetOrgType)
        .filter((t) => t !== StrategyTargetOrgType.OTHER)
        .map((t) => ({ name: humanise(t), targetOrgs: byType.get(t) ?? 0 }))
        .sort((a, b) => b.targetOrgs - a.targetOrgs),
    };
  }

  /**
   * Chunk 10q: the Skills Store's edits in the last `days`, counts only. Per product area (the
   * prompt's category): prompts, edits people made (Skills Store page or CLI, not syncs or
   * imports) and how many people made them; per role, how many editors hold it. No person.
   */
  async promptEdits(days = 90): Promise<{
    days: number;
    areas: { area: string; prompts: number; edits: number; editors: number }[];
    roles: { role: string; editors: number }[];
  }> {
    const since = `${Math.max(1, Math.min(365, Math.round(days)))} days`;
    const areas: Record<string, string>[] = await this.db
      .query(
        `SELECT COALESCE(NULLIF(p."category", ''), 'Uncategorised') AS "area",
                COUNT(DISTINCT p."id") AS "prompts",
                COUNT(v."id") FILTER (WHERE v."source" IN ('dashboard', 'cli')) AS "edits",
                COUNT(DISTINCT v."createdBy")
                  FILTER (WHERE v."source" IN ('dashboard', 'cli') AND v."createdBy" > 0) AS "editors"
           FROM "prompts" p
           LEFT JOIN "prompts_versions" v
             ON v."promptId" = p."id" AND v."createdAt" > now() - $1::interval
          WHERE NOT COALESCE(p."isObsolete", false)
          GROUP BY 1 ORDER BY 3 DESC, 2 DESC`,
        [since],
      )
      .catch(() => []);
    const roles: Record<string, string>[] = await this.db
      .query(
        `SELECT g."name" AS "role", COUNT(DISTINCT v."createdBy") AS "editors"
           FROM "prompts_versions" v
           JOIN "user_groups" ug ON ug."userId" = v."createdBy"
           JOIN "groups" g ON g."id" = ug."groupId"
          WHERE v."source" IN ('dashboard', 'cli') AND v."createdAt" > now() - $1::interval
          GROUP BY g."name" ORDER BY 2 DESC, 1`,
        [since],
      )
      .catch(() => []);
    return {
      days: Number.parseInt(since, 10),
      areas: areas.map((a) => ({
        area: a.area,
        prompts: Number(a.prompts),
        edits: Number(a.edits),
        editors: Number(a.editors),
      })),
      roles: roles
        .filter((r) => !NOT_AN_AUDIENCE.test(r.role))
        .map((r) => ({ role: humanise(r.role), editors: Number(r.editors) })),
    };
  }

  async statements(): Promise<StrategyStatement[]> {
    return (
      (await this.strategy.statements().catch(() => null))?.statements ?? []
    );
  }

  /** The option catalog the card rules use (roles and org types in use first, decided bets first). */
  async optionCatalog(): Promise<OptionCatalog> {
    const [cat, statements, strategyGoals, productGoals] = await Promise.all([
      this.catalog(),
      this.statements(),
      this.strategyGoals?.findAllOrdered().catch(() => []) ??
        Promise.resolve([]),
      this.productGoals?.findAllOrdered().catch(() => []) ??
        Promise.resolve([]),
    ]);
    return {
      roles: cat.roles.filter((r) => r.people > 0).map((r) => r.name),
      orgTypes: cat.orgTypes.map((o) => o.name),
      bets: statements
        .filter((s) => s.sectionKey === 'bets' && s.status !== 'unknown')
        .map((s) => ({ text: s.statement, decided: s.status === 'decided' })),
      goals: [
        ...new Set([...strategyGoals, ...productGoals].map((g) => g.name)),
      ].filter(Boolean),
    };
  }

  async strategyOverview(ideaId: string) {
    const [summary, statements, strategyGoals, productGoals, impact] =
      await Promise.all([
        this.strategyContext?.renderForCopilot().catch(() => '') ??
          Promise.resolve(''),
        this.statements(),
        this.strategyGoals?.findAllOrdered().catch(() => []) ??
          Promise.resolve([]),
        this.productGoals?.findAllOrdered().catch(() => []) ??
          Promise.resolve([]),
        this.oldRoadmapImpact(ideaId),
      ]);
    return {
      ok: true,
      summary: String(summary ?? '').slice(0, SUMMARY_MAX),
      bets: section(statements, 'bets'),
      wontDo: section(statements, 'non_goals'),
      whoWeServe: section(statements, 'where_to_play'),
      measures: section(statements, 'measures'),
      strategyGoals: strategyGoals.map((g) => g.name),
      productGoals: productGoals.map((g) => g.name),
      /** The old Roadmap's stored verdicts, when the idea was imported from it. */
      goalImpact: impact,
    };
  }

  private async oldRoadmapImpact(ideaId: string) {
    if (!this.goalImpact) return [];
    try {
      const [row]: { oldItemId: string }[] = await this.db.query(
        `SELECT "oldItemId" FROM "product_hub_old_roadmap_imports" WHERE "ideaId" = $1`,
        [ideaId],
      );
      if (!row) return [];
      const verdicts = await this.goalImpact.findForOpportunity(row.oldItemId);
      return verdicts.map((v) => ({
        goal: v.goalName,
        helped: v.helped,
        reason: v.reason,
      }));
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_INTERVIEW] goal impact read failed idea=${ideaId}: ${(e as Error)?.message}`,
      );
      return [];
    }
  }
}
