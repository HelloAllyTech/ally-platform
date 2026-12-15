import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { applyLabAudienceFilter } from '../query/lab-audience.query';

describe('applyLabAudienceFilter', () => {
  it('hides a Lab roleplay unless "everyone" or a group was picked in this tenant', () => {
    const query = { andWhere: jest.fn() };
    applyLabAudienceFilter(query as never, {
      alias: 'scenario',
      tenantId: 't-1',
    });
    const [sql, params] = query.andWhere.mock.calls[0];
    expect(params).toEqual({
      labEngine: ScenarioEngine.ROLEPLAY_LAB,
      labAudTenantId: 't-1',
    });
    // Other engines pass untouched.
    expect(sql).toContain('"scenario"."engine" IS DISTINCT FROM :labEngine');
    // Everyone, for this tenant only.
    expect(sql).toMatch(
      /"roleplay_lab_release_audiences"[\s\S]*"lab_aud"\."tenant_id" = :labAudTenantId/,
    );
    // Any live group restriction, for this tenant only (which group is the
    // cohort filter's job).
    expect(sql).toMatch(
      /"scenario_cohort_restrictions"[\s\S]*"lab_cr"\."tenantId" = :labAudTenantId[\s\S]*"lab_cr"\."deletedAt" IS NULL/,
    );
  });
});
