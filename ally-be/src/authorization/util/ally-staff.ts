import { PERMISSIONS } from '../constants/permissions.constants';

/**
 * FX21 H2 (TA-2): the rule for "is this Ally staff?", from what the user holds. `system:access` is
 * the coarse admin permission every platform admin carries, including a custom login (an admin
 * pinned to their own organisation by `admin_tenants`); only an unrestricted holder is staff.
 * `PermissionsService.isAllyStaff` reads the two answers; kept apart so a test can run the rule.
 */
export function isAllyStaffFrom(
  permissions: readonly string[],
  restricted: boolean,
): boolean {
  return permissions.includes(PERMISSIONS.SYSTEM_ACCESS) && !restricted;
}
