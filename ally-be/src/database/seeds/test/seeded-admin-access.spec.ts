/**
 * FX21 TA-31: the admin the seed prints (admin@example.com) must reach the whole Good Bots admin:
 * Costs/Models/Credits (`manage_costs` toggle) and Safety packs (`manage:safety-packs`).
 * Both come from the SUPER_DUPER_ADMIN group: seedUsers adds the membership, seedAdminAccess turns
 * the legacy group into toggles, and migration 1987500000000 grants the permission to that group.
 */
describe('seeded admin access (TA-31)', () => {
  // The seed config refuses to load without a database name; nothing here connects.
  process.env.DB_DATABASE ??= 'seed_spec_unused';

  const { users } = require('../fixtures') as typeof import('../fixtures');
  const { ADMIN_EMAIL } = require('../config') as typeof import('../config');
  const { UserRole } =
    require('../../../common/constants/user.constants') as typeof import('../../../common/constants/user.constants');
  const { FEATURE_TOGGLES, FeatureToggleKey } =
    require('../../../authorization/constants/admin-feature-toggle.constants') as typeof import('../../../authorization/constants/admin-feature-toggle.constants');
  const { PERMISSIONS, SUPER_DUPER_ADMIN_PERMISSIONS } =
    require('../../../authorization/constants/permissions.constants') as typeof import('../../../authorization/constants/permissions.constants');

  const admin = users.find((u) => u.email === ADMIN_EMAIL);

  it('seeds the printed admin as SUPER_DUPER_ADMIN (and still SUPER_ADMIN)', () => {
    expect(admin).toBeDefined();
    expect(admin!.roles).toEqual(
      expect.arrayContaining([
        UserRole.SUPER_ADMIN,
        UserRole.SUPER_DUPER_ADMIN,
      ]),
    );
  });

  it('so seedAdminAccess gives it the costs toggle', () => {
    const costs = FEATURE_TOGGLES.find(
      (t) => t.key === FeatureToggleKey.MANAGE_COSTS,
    );
    expect(costs?.legacyGrants.superDuperAdmin).toBe(true);
  });

  it('and its group carries the safety-pack curator permission', () => {
    expect(SUPER_DUPER_ADMIN_PERMISSIONS).toContain(
      PERMISSIONS.MANAGE_SAFETY_PACKS,
    );
  });
});
