import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { FeatureToggleGuard } from 'src/auth/guards/feature-toggle.guard';
import { PermissionsGuard } from 'src/auth/guards/permissions.guard';
import { RequirePermissions } from 'src/auth/decorators/permissions.decorator';
import {
  FEATURE_TOGGLE_KEY,
  FeatureToggleOptions,
} from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { RoadmapRoleService } from 'src/product-planning/service/roadmap-role.service';
import {
  roleAtLeast,
  RoadmapRole,
} from 'src/product-planning/util/roadmap-role.util';

/** Metadata key: the least Roadmap role that opens the route without the Builder toggle. */
export const BUILDER_ROADMAP_MIN_ROLE_KEY = 'builder-roadmap-min-role';

/**
 * US-43: the Roadmap shows an Owner the Builder agent tab and Settings, so the routes behind them
 * must open for the Roadmap role, not only for the separate Builder toggle + EDIT_BUILDER (an Owner
 * is the Manage toggle + EDIT_PRODUCT_ROADMAP and may hold neither).
 *
 * Builder's own gate (permission + toggle) always runs first, so anyone who passes it today is
 * untouched. Only a caller it refuses with a 403 is considered here, and they pass only when their
 * Roadmap role is at least the route's `minRole`. A person with no Roadmap role, a Viewer, and a
 * non-Builder whose role is below the floor keep the original refusal. The role is not tied to the
 * `roadmap_v2` flag: it is derived from the same toggles and permissions, and Settings must stay
 * reachable whatever the flag says.
 */
@Injectable()
export class BuilderOrRoadmapRoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionsGuard,
    private readonly toggles: FeatureToggleGuard,
    private readonly roles: RoadmapRoleService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      return (
        (await this.permissions.canActivate(context)) &&
        (await this.toggles.canActivate(context))
      );
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      if (await this.roleAllows(context)) return true;
      throw error;
    }
  }

  private async roleAllows(context: ExecutionContext): Promise<boolean> {
    const floor = this.reflector.getAllAndOverride<RoadmapRole | undefined>(
      BUILDER_ROADMAP_MIN_ROLE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!floor) return false;
    const userId: number | undefined = context.switchToHttp().getRequest()
      .user?.id;
    if (!userId) return false;
    try {
      return roleAtLeast(await this.roles.roleOf(userId), floor);
    } catch {
      // Fail closed: a failed lookup keeps Builder's own refusal.
      return false;
    }
  }
}

/**
 * Drop-in for `@RequireFeatureToggle(BUILDER, { permissions })` on a route the Roadmap's Builder
 * agent tab or Settings calls: the same gate, plus the Roadmap-role way in above. `minRole` is the
 * least role that may use the route without the Builder toggle: `builder` for reads, `owner` for
 * anything that changes the agent.
 */
export function RequireBuilderOrRoadmapRole(options: {
  permissions: string[];
  minRole: Exclude<RoadmapRole, 'none' | 'viewer'>;
}) {
  return applyDecorators(
    UseGuards(AuthGuard('jwt'), BuilderOrRoadmapRoleGuard),
    RequirePermissions(
      options.permissions ?? [PERMISSIONS.VIEW_BUILDER],
      'AND',
    ),
    SetMetadata(FEATURE_TOGGLE_KEY, {
      featureKey: FeatureToggleKey.BUILDER,
    } as FeatureToggleOptions),
    SetMetadata(BUILDER_ROADMAP_MIN_ROLE_KEY, options.minRole),
  );
}
