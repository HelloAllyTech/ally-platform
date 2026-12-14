import {
  Controller,
  ForbiddenException,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from 'src/auth/decorators/auth.metadata';
import { PartnerSsoConfigService } from '../service/partner-sso-config.service';
import { PartnerSsoTokenService } from '../service/partner-sso-token.service';
import { PartnerSsoLoginService } from '../service/partner-sso-login.service';
import { PartnerSsoConfig } from '../entity/partner-sso-config.entity';
import { User } from 'src/user/entity/user.entity';
import {
  PartnerSsoError,
  PartnerSsoRefusal,
} from '../constants/partner-sso.constants';

/**
 * The partner's servers calling Ally (docs/partner-sso.md → Partner API).
 *
 * Authenticated with a JWT the partner signs with the same private key as its
 * login tokens, but `aud: ally-api`, at most 5 minutes long and single use.
 * The token's `sub` is the partner user the call is about — signed, so it
 * cannot be swapped in transit. Only users of the partner's own organisation
 * are reachable.
 */
// Public: no Ally session. Each request proves itself with a token signed by
// the partner's own key (or, for exchange, a single-use code).
@Public()
@ApiTags('Partner SSO (partner API)')
@Controller('v1/partner-sso/:issuer/users')
export class PartnerSsoPartnerApiController {
  constructor(
    private readonly configs: PartnerSsoConfigService,
    private readonly tokens: PartnerSsoTokenService,
    private readonly logins: PartnerSsoLoginService,
  ) {}

  @Post('end-sessions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "End every Ally session of the token's sub (logout)",
  })
  async endSessions(
    @Param('issuer') issuer: string,
    @Headers('authorization') authorization?: string,
  ) {
    const { config, user } = await this.authorise(issuer, authorization);
    if (user) await this.logins.endSessions(config, user);
    // A user Ally has never seen has no sessions: nothing to end, not an error.
    return { ok: true, found: Boolean(user) };
  }

  @Post('deactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Suspend the token's sub and end their sessions" })
  async deactivate(
    @Param('issuer') issuer: string,
    @Headers('authorization') authorization?: string,
  ) {
    const { config, user } = await this.authorise(issuer, authorization);
    if (!user) throw new NotFoundException('No Ally account for this sub');
    await this.logins.deactivate(config, user);
    return { ok: true };
  }

  @Post('reactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Reactivate the token's sub" })
  async reactivate(
    @Param('issuer') issuer: string,
    @Headers('authorization') authorization?: string,
  ) {
    const { config, user } = await this.authorise(issuer, authorization);
    if (!user) throw new NotFoundException('No Ally account for this sub');
    await this.logins.reactivate(config, user);
    return { ok: true };
  }

  private async authorise(
    issuer: string,
    authorization?: string,
  ): Promise<{ config: PartnerSsoConfig; user: User | null }> {
    const token = /^Bearer\s+(.+)$/i.exec(authorization ?? '')?.[1]?.trim();
    if (!token) throw new UnauthorizedException('Bearer token required');

    const config = await this.configs.findByIssuer(issuer);
    if (!config) throw new UnauthorizedException('Unknown issuer');

    let sub: string;
    try {
      const payload = await this.tokens.verifyApiToken(config, token);
      sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    } catch (error) {
      if (error instanceof PartnerSsoRefusal) {
        if (error.code === PartnerSsoError.NOT_ENABLED) {
          throw new ForbiddenException('Partner sign-on is not enabled');
        }
        throw new UnauthorizedException({
          message: error.detail,
          code: error.code,
        });
      }
      throw error;
    }
    if (!sub) throw new UnauthorizedException('Token has no sub');
    return { config, user: await this.logins.findBySub(config, sub) };
  }
}
