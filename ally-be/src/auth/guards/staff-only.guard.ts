import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { PermissionsService } from '../../authorization/service/permissions.service';
import { SWITCHES, switchOn } from '../../chatbot/safety/switches';

export const STAFF_ONLY_OPTIONS_KEY = 'staff-only-options';

export interface StaffOnlyOptions {
  /**
   * A query parameter that, when present, scopes the request to one chatbot, so the route's own
   * membership check applies instead. Used where one route serves both the global defaults (no
   * parameter) and one chatbot's own data.
   */
  unlessQuery?: string;
}

/**
 * Ally staff (`PermissionsService.isAllyStaff`: `system:access` and no organisation restriction) only; everyone else gets 404, as if the route did
 * not exist (assistants build, stage 1b). Unlike `PlatformAdminOnlyGuard` (403) this does not
 * reveal that the route is there. Switch off with `STAFF_DENY_GUARD_ENABLED=false`.
 */
@Injectable()
export class StaffOnlyGuard implements CanActivate {
  constructor(
    private readonly permissions: PermissionsService,
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!switchOn(this.config, SWITCHES.staffGuard)) return true;
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user) throw new UnauthorizedException();
    const options = this.reflector.getAllAndOverride<
      StaffOnlyOptions | undefined
    >(STAFF_ONLY_OPTIONS_KEY, [context.getHandler(), context.getClass()]);
    if (options?.unlessQuery && request.query?.[options.unlessQuery]) {
      return true;
    }
    // FX21 H2: staff, not `system:access` alone (an organisation-restricted admin holds it too).
    if (!(await this.permissions.isAllyStaff(Number(user.id)))) {
      throw new NotFoundException();
    }
    return true;
  }
}
