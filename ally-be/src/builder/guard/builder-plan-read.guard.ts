import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleGuard } from 'src/auth/guards/feature-toggle.guard';
import { PermissionsGuard } from 'src/auth/guards/permissions.guard';
import { RequirePermissions } from 'src/auth/decorators/permissions.decorator';
import {
  FEATURE_TOGGLE_KEY,
  FeatureToggleOptions,
} from 'src/auth/decorators/feature-toggle.decorator';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { PlanSettingsService } from 'src/product-planning/service/plan-settings.service';
import { RoadmapRoleService } from 'src/product-planning/service/roadmap-role.service';
import {
  roleAtLeast,
  RoadmapRole,
} from 'src/product-planning/util/roadmap-role.util';
import {
  BuilderSessionKind,
  BuilderSessionVisibility,
} from '../enum/builder.enum';
import { BuilderBuildRunRepository } from '../repository/builder-build.repository';
import { BuilderSessionRepository } from '../repository/builder-session.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The least Roadmap role that may read a shared plan session (D2). */
const READ_FLOOR: RoadmapRole = 'idea';

/**
 * Metadata: this write route is one the idea page calls on the idea's plan session (editing the
 * PRD, dismissing a review finding). An Owner plans every idea, and an Owner is the Manage toggle
 * plus edit Roadmap, not the Builder toggle, so these must open for the Owner role (part A,
 * US-43 follow-up). BuilderSessionVisibilityInterceptor still decides who may change the plan.
 */
export const BUILDER_PLAN_OWNER_WRITE_KEY = 'builder-plan-owner-write';
const WRITE_FLOOR: RoadmapRole = 'owner';

/**
 * Roadmap v2 (D2: Idea people see everything, read-only). Wraps Builder's own
 * gate (permission + toggle) on a session's read routes and adds one narrow
 * way in: with `roadmap_v2` on, a GET on a SHARED `kind='plan'` session passes
 * for any caller whose Roadmap role is Idea or above.
 *
 * Builder's own gate always runs first, so a Builder user is untouched; only a
 * caller it refuses is considered here. A private draft, a non-plan session,
 * any write, a Viewer (tenant-restricted) and a flag-off request all keep the
 * original refusal. Run ids are resolved to their session, so the events feed
 * follows the same rule.
 */
@Injectable()
export class BuilderPlanReadGuard implements CanActivate {
  constructor(
    private readonly permissions: PermissionsGuard,
    private readonly toggles: FeatureToggleGuard,
    private readonly sessions: BuilderSessionRepository,
    private readonly runs: BuilderBuildRunRepository,
    @Optional() private readonly settings?: PlanSettingsService,
    @Optional() private readonly roles?: RoadmapRoleService,
    @Optional() private readonly reflector?: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      return (
        (await this.permissions.canActivate(context)) &&
        (await this.toggles.canActivate(context))
      );
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      if (await this.planReadAllowed(context)) return true;
      throw error;
    }
  }

  private async planReadAllowed(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const write = String(request.method ?? 'GET').toUpperCase() !== 'GET';
    if (write && !this.ownerWriteRoute(context)) return false;
    const userId: number | undefined = request.user?.id;
    if (!userId) return false;
    try {
      if (!(await this.settings?.getRoadmapV2())?.enabled) return false;
      const role = (await this.roles?.roleOf(userId)) ?? 'none';
      if (!roleAtLeast(role, write ? WRITE_FLOOR : READ_FLOOR)) return false;

      let sessionId: unknown = request.params?.sessionId;
      if (!sessionId && typeof request.params?.runId === 'string') {
        if (!UUID.test(request.params.runId)) return false;
        sessionId = (
          await this.runs.findOne({
            where: { id: request.params.runId },
            select: { id: true, sessionId: true },
          })
        )?.sessionId;
      }
      if (typeof sessionId !== 'string' || !UUID.test(sessionId)) return false;
      const facts = await this.sessions.findVisibilityFacts(sessionId);
      if (!facts || facts.visibility === BuilderSessionVisibility.PRIVATE) {
        return false;
      }
      if (facts.kind === BuilderSessionKind.PLAN) return true;
      // US-21: a Builder interview an idea links to is that idea's plan, read like one.
      return await this.linkedToIdea(sessionId);
    } catch {
      // Fail closed: a failed lookup keeps Builder's own refusal.
      return false;
    }
  }

  private ownerWriteRoute(context: ExecutionContext): boolean {
    const handler =
      typeof context.getHandler === 'function' ? context.getHandler() : null;
    if (!handler || !this.reflector) return false;
    return (
      this.reflector.get<boolean | undefined>(
        BUILDER_PLAN_OWNER_WRITE_KEY,
        handler,
      ) === true
    );
  }

  private async linkedToIdea(sessionId: string): Promise<boolean> {
    const rows: unknown = await this.sessions.manager.query(
      `SELECT 1 FROM "roadmap_opportunities"
        WHERE "builderSessionId" = $1 AND "deletedAt" IS NULL LIMIT 1`,
      [sessionId],
    );
    return Array.isArray(rows) && rows.length > 0;
  }
}

/**
 * Drop-in for `@RequireFeatureToggle(BUILDER, …)` on a session read route:
 * same permission, toggle and alternate-toggle rules, plus the Roadmap v2
 * read-only path above. Use on GET routes only.
 */
export function RequireBuilderOrPlanRead(options: {
  permissions: string[];
  alsoAllowedBy?: FeatureToggleKey;
}) {
  return applyDecorators(
    UseGuards(AuthGuard('jwt'), BuilderPlanReadGuard),
    RequirePermissions(
      options.permissions ?? [PERMISSIONS.VIEW_BUILDER],
      'AND',
    ),
    SetMetadata(FEATURE_TOGGLE_KEY, {
      featureKey: FeatureToggleKey.BUILDER,
      alsoAllowedBy: options.alsoAllowedBy,
    } as FeatureToggleOptions),
  );
}

/**
 * Drop-in for `@RequireFeatureToggle(BUILDER, …)` on a session WRITE route the idea page calls:
 * Builder's own gate, plus the same narrow way in for an Owner (roadmap_v2 on, a shared plan or
 * an idea's linked session). Who may change the plan is still the visibility interceptor's call.
 */
export function RequireBuilderOrPlanOwnerWrite(options: {
  permissions: string[];
}) {
  return applyDecorators(
    RequireBuilderOrPlanRead(options),
    SetMetadata(BUILDER_PLAN_OWNER_WRITE_KEY, true),
  );
}
