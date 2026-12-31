import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import type { TokenUser } from 'src/auth/type/auth.types';
import { StorypotAccessService } from '../service/storypot-access.service';
import {
  STORYPOT_CAN,
  STORYPOT_ERROR,
  StorypotAbility,
  StorypotRole,
} from '../storypot.constants';

/** Set on every organisation route by `StorypotAccess`. Exported for the route guard test. */
export const STORYPOT_ABILITY_KEY = 'storypot-ability';
const ABILITY_KEY = STORYPOT_ABILITY_KEY;

/** Who is calling, on which organisation's team, in which role. Built by the guard, never by the client. */
export interface StorypotCaller {
  userId: number;
  tenantId: string;
  role: StorypotRole;
  memberId: string;
}

/**
 * Runs on every organisation route. The caller must be signed in, be on the Storypot team
 * of their own organisation, and that organisation must have Storypot switched on. The
 * route's ability, when it names one, must be one their role holds.
 *
 * The organisation always comes from the sign-in token. No route takes an organisation ID
 * from the address or the body.
 */
@Injectable()
export class StorypotAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: StorypotAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as TokenUser | undefined;
    if (!user?.id || !user.tenantId) throw new UnauthorizedException();

    const caller = await this.access.callerFor(Number(user.id), user.tenantId);
    const ability = this.reflector.getAllAndOverride<
      StorypotAbility | undefined
    >(ABILITY_KEY, [context.getHandler(), context.getClass()]);
    if (
      ability &&
      !(STORYPOT_CAN[ability] as readonly string[]).includes(caller.role)
    ) {
      throw new ForbiddenException({
        message: 'Your role on this team cannot do that.',
        error: 'Forbidden',
        statusCode: 403,
        errorCode: STORYPOT_ERROR.roleCannot,
      });
    }
    request.storypot = caller;
    return true;
  }
}

/** Organisation route: signed in, on the team, Storypot on, and (when given) a role that holds the ability. */
export const StorypotAccess = (ability?: StorypotAbility) =>
  applyDecorators(
    SetMetadata(ABILITY_KEY, ability),
    UseGuards(JwtAuthGuard, StorypotAccessGuard),
  );

export const Caller = createParamDecorator(
  (_data: unknown, context: ExecutionContext): StorypotCaller =>
    context.switchToHttp().getRequest().storypot,
);
