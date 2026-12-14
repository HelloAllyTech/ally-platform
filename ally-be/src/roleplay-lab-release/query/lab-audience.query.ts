import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';

/**
 * Decision 5, for the learner Simulations list: a Lab roleplay offered to an
 * organization is seen by nobody there until Ally staff pick at least one group
 * (a live `scenario_cohort_restrictions` row) or "everyone" (a
 * `roleplay_lab_release_audiences` row). Applied beside
 * `applyCohortVisibilityFilter`, which still decides WHICH groups see it once
 * groups are picked; every other engine passes untouched.
 *
 * Pure SQL on the query (no DI) so LearnModule can use it without importing
 * the release module.
 */
export function applyLabAudienceFilter<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  options: { alias: string; tenantId: string },
): SelectQueryBuilder<T> {
  const { alias, tenantId } = options;
  query.andWhere(
    `("${alias}"."engine" IS DISTINCT FROM :labEngine
      OR EXISTS (SELECT 1 FROM "roleplay_lab_release_audiences" "lab_aud"
                  WHERE "lab_aud"."scenario_id" = "${alias}"."id"
                    AND "lab_aud"."tenant_id" = :labAudTenantId)
      OR EXISTS (SELECT 1 FROM "scenario_cohort_restrictions" "lab_cr"
                  WHERE "lab_cr"."scenarioId" = "${alias}"."id"
                    AND "lab_cr"."tenantId" = :labAudTenantId
                    AND "lab_cr"."deletedAt" IS NULL))`,
    { labEngine: ScenarioEngine.ROLEPLAY_LAB, labAudTenantId: tenantId },
  );
  return query;
}
