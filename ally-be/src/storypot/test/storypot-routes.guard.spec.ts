import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { FEATURE_TOGGLE_KEY } from '../../auth/decorators/feature-toggle.decorator';
import { PLATFORM_ADMIN_ONLY_KEY } from '../../auth/decorators/platform-admin-only.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { StorypotAdminController } from '../controller/storypot-admin.controller';
import { StorypotPublicController } from '../controller/storypot-public.controller';
import { StorypotWorkerController } from '../controller/storypot-worker.controller';
import { StorypotController } from '../controller/storypot.controller';
import {
  STORYPOT_ABILITY_KEY,
  StorypotAccessGuard,
} from '../guard/storypot-access.guard';
import { StorypotWorkerGuard } from '../guard/storypot-worker.guard';

/**
 * Storypot's organisation routes carry no platform permission and no feature toggle: they are
 * closed by Storypot's own guard (signed in, on that organisation's team, Storypot switched on,
 * a role that holds the ability). The platform's route censuses therefore count them as
 * "no permission, no toggle". This test is what makes that safe: a Storypot route that lands
 * without its guard fails here.
 */
type Handler = (...args: unknown[]) => unknown;

function routesOf(controller: { prototype: object }): [string, Handler][] {
  const proto = controller.prototype as Record<string, Handler>;
  return Object.getOwnPropertyNames(proto)
    .filter(
      (name) =>
        name !== 'constructor' &&
        typeof proto[name] === 'function' &&
        Reflect.hasMetadata(PATH_METADATA, proto[name]),
    )
    .map((name) => [name, proto[name]]);
}
const guardsOf = (target: object): unknown[] =>
  (Reflect.getMetadata(GUARDS_METADATA, target) as unknown[]) ?? [];

describe('Storypot routes are all guarded', () => {
  it('every organisation route needs a Storypot team member, except the one that says whether you are one', () => {
    const routes = routesOf(StorypotController);
    expect(routes.length).toBeGreaterThan(40);
    const unguarded = routes
      .filter(
        ([, fn]) =>
          !Reflect.hasMetadata(STORYPOT_ABILITY_KEY, fn) ||
          !guardsOf(fn).includes(StorypotAccessGuard) ||
          !guardsOf(fn).includes(JwtAuthGuard),
      )
      .map(([name]) => name);
    // `getAccess` answers "do I belong in Storypot?" for anyone signed in, and nothing else.
    expect(unguarded).toEqual(['getAccess']);
    expect(guardsOf(StorypotController.prototype.getAccess)).toContain(
      JwtAuthGuard,
    );
  });

  it('every staff route needs a platform admin with the STORYPOT toggle', () => {
    expect(routesOf(StorypotAdminController).length).toBeGreaterThan(5);
    expect(
      Reflect.getMetadata(PLATFORM_ADMIN_ONLY_KEY, StorypotAdminController),
    ).toBeTruthy();
    expect(
      Reflect.getMetadata(FEATURE_TOGGLE_KEY, StorypotAdminController),
    ).toMatchObject({ featureKey: FeatureToggleKey.STORYPOT });
  });

  it('every worker route needs the worker secret', () => {
    expect(routesOf(StorypotWorkerController).length).toBeGreaterThan(0);
    expect(guardsOf(StorypotWorkerController)).toContain(StorypotWorkerGuard);
  });

  it('the only route with no sign-in is the signed, expiring video link', () => {
    expect(routesOf(StorypotPublicController).map(([name]) => name)).toEqual([
      'video',
    ]);
  });
});
