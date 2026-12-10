import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { HubAgentSourceAccess } from './hub-agent-sources';

function access(o: {
  toggles?: string[];
  perms?: string[];
  role?: string;
  orgOnly?: boolean;
  fail?: boolean;
}) {
  const toggles = {
    hasToggle: jest.fn(async (_u: number, k: string) => {
      if (o.fail) throw new Error('down');
      return (o.toggles ?? []).includes(k);
    }),
    isLimitedToOrgScopedRoutes: jest.fn(async () => !!o.orgOnly),
  };
  const permissions = {
    getUserPermissions: jest.fn(async () => o.perms ?? []),
  };
  const roles = { roleOf: jest.fn(async () => o.role ?? 'none') };
  return new HubAgentSourceAccess(
    toggles as never,
    permissions as never,
    roles as never,
  );
}

describe('HubAgentSourceAccess (hub-qa 12-11)', () => {
  const ALL = [
    FeatureToggleKey.PRODUCT_MANUAL,
    FeatureToggleKey.ANALYTICS,
  ] as string[];
  const PERMS = [PERMISSIONS.VIEW_PRODUCT_ROADMAP, PERMISSIONS.SYSTEM_ACCESS];

  it('a platform admin with both screens gets the Manual and Analytics tools', async () => {
    const a = access({ toggles: ALL, perms: PERMS, role: 'owner' });
    expect(await a.allowed(1)).toEqual([
      'manual_search',
      'manual_read',
      'analytics_usage',
      'analytics_language_quality',
      'analytics_ai_spend',
    ]);
  });

  it('the Manual needs its toggle, the Roadmap view permission and a Roadmap role', async () => {
    expect(
      await access({ toggles: ALL, perms: PERMS, role: 'none' }).allowed(1),
    ).not.toContain('manual_search');
    expect(
      await access({
        toggles: [FeatureToggleKey.PRODUCT_MANUAL],
        perms: [],
        role: 'owner',
      }).allowed(1),
    ).toEqual([]);
  });

  it('analytics needs its toggle and SYSTEM_ACCESS, and refuses an organization-restricted admin', async () => {
    expect(
      await access({
        toggles: [FeatureToggleKey.ANALYTICS],
        perms: [PERMISSIONS.SYSTEM_ACCESS],
        orgOnly: true,
      }).allowed(1),
    ).toEqual([]);
    expect(
      await access({
        toggles: [FeatureToggleKey.ANALYTICS],
        perms: [],
      }).allowed(1),
    ).toEqual([]);
  });

  it('a failed read is no access', async () => {
    const a = access({ toggles: ALL, perms: PERMS, role: 'owner', fail: true });
    expect(await a.allowed(1)).toEqual([]);
    expect(await a.may(1, 'manual_search')).toBe(false);
  });
});
