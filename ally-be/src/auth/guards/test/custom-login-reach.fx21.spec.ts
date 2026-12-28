import { ForbiddenException } from '@nestjs/common';
import { PERMISSIONS } from '../../../authorization/constants/permissions.constants';
import { isAllyStaffFrom } from '../../../authorization/util/ally-staff';
import { PLATFORM_ADMIN_ONLY_KEY } from '../../decorators/platform-admin-only.decorator';
import { STAFF_ONLY_OPTIONS_KEY } from '../staff-only.guard';
import { PlatformAdminOnlyGuard } from '../platform-admin-only.guard';
import { UserController } from '../../../user/controller/user.controller';
import { SuperDuperAdminController } from '../../../user/controller/super-duper-admin.controller';
import { AppVersionController } from '../../../app-version/controller/app-version.controller';
import { LearnController } from '../../../learn/controller/learn.controller';
import { QueueController } from '../../../queue/controller/queue.controller';

/**
 * FX21 H2 (TA-2): a custom login is a platform admin pinned to its own organisation
 * (`admin_tenants`), so it holds `system:access`, `impersonate:user`, `edit:user:role`,
 * `edit:super-duper-admins` and `edit:global-settings`. Every route that checked one of these and
 * nothing else let it act across organisations (FX21-PERMISSIONS-AUDIT.md). Each is now behind
 * `PlatformAdminOnly`, which admits unrestricted Ally staff only.
 */
const CUSTOM_LOGIN = 7;
const STAFF = 8;

const guard = () =>
  new PlatformAdminOnlyGuard({
    async isAllyStaff(id: number) {
      return isAllyStaffFrom([PERMISSIONS.SYSTEM_ACCESS], id === CUSTOM_LOGIN);
    },
  } as never);
const context = (id: number) =>
  ({ switchToHttp: () => ({ getRequest: () => ({ user: { id } }) }) }) as never;

describe('FX21 H2: what a custom login can no longer reach', () => {
  it('PlatformAdminOnly refuses an organisation-pinned admin and admits staff', async () => {
    await expect(
      guard().canActivate(context(CUSTOM_LOGIN)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(guard().canActivate(context(STAFF))).resolves.toBe(true);
  });

  const marked = (target: object) =>
    Reflect.getMetadata(PLATFORM_ADMIN_ONLY_KEY, target) === true;

  it.each([
    ['POST /v1/users/assign-role', UserController.prototype, 'assignRole'],
    ['DELETE /v1/users/role', UserController.prototype, 'removeRole'],
    [
      'POST /v1/app-version/app-version',
      AppVersionController.prototype,
      'createAppVersionSettings',
    ],
    [
      'PUT /v1/app-version/app-version',
      AppVersionController.prototype,
      'updateAppVersionSettings',
    ],
    [
      'POST learn/scenarios/stage-director/bulk-switch',
      LearnController.prototype,
      'stageDirectorBulkSwitch',
    ],
    ['GET /v1/queue/stats', QueueController.prototype, 'getStats'],
  ] as const)('%s is staff only', (_, proto, handler) => {
    expect(marked((proto as unknown as Record<string, object>)[handler])).toBe(
      true,
    );
  });

  it('every /v1/super-duper-admins route is staff only (class level)', () => {
    expect(marked(SuperDuperAdminController)).toBe(true);
  });

  it('StaffOnly is still read from its own key (unchanged)', () => {
    expect(STAFF_ONLY_OPTIONS_KEY).toBe('staff-only-options');
  });
});
