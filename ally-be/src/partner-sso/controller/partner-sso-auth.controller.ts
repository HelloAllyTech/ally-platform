import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from 'src/auth/decorators/auth.metadata';
import type { Response } from 'express';
import { RateLimit } from 'src/rate-limit/decorator/rate-limit.decorator';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import { AuditLoggerService } from 'src/audit/service/audit-logger.service';
import { AUDIT_EVENTS } from 'src/audit/constants/audit-event.constants';
import { PartnerSsoConfigService } from '../service/partner-sso-config.service';
import { PartnerSsoTokenService } from '../service/partner-sso-token.service';
import { PartnerSsoLoginService } from '../service/partner-sso-login.service';
import {
  PARTNER_SSO_COMPLETE_PATH,
  PartnerSsoError,
  PartnerSsoRefusal,
} from '../constants/partner-sso.constants';
import { PartnerSsoExchangeDto } from '../dto/partner-sso-config.dto';

const PARTNER_SSO_RATE_LIMIT = 60;
const PARTNER_SSO_RATE_WINDOW_MS = 10 * 60 * 1000;

/**
 * The browser side of partner single sign-on (docs/partner-sso.md).
 *
 * 1. The partner's page auto-submits a form: POST `:issuer/login`, field `token`.
 * 2. Ally verifies it, finds or creates the learner, and answers 303 to the
 *    web app's complete page with a one-time `code` (or an `error` code).
 * 3. The web app (or the mobile app, through the same app link) POSTs
 *    `exchange` with that code and gets Ally session tokens.
 *
 * The session never travels in a URL; only the 60-second, single-use code does.
 */
// Public: no Ally session. Each request proves itself with a token signed by
// the partner's own key (or, for exchange, a single-use code).
@Public()
@ApiTags('Partner SSO')
@Controller('v1/auth/partner-sso')
export class PartnerSsoAuthController {
  private readonly logger = LoggerService.getInstance(
    PartnerSsoAuthController.name,
  );
  private readonly auditLogger = AuditLoggerService.getInstance();

  constructor(
    private readonly configs: PartnerSsoConfigService,
    private readonly tokens: PartnerSsoTokenService,
    private readonly logins: PartnerSsoLoginService,
    private readonly appConfig: AppConfigService,
  ) {}

  @Post(':issuer/login')
  @RateLimit({
    name: 'otp',
    key: 'ip',
    // Higher than OTP's 5: a partner's whole office can share one IP, and the
    // token itself is the proof (signed, 60 seconds, single use).
    limit: PARTNER_SSO_RATE_LIMIT,
    ttl: PARTNER_SSO_RATE_WINDOW_MS,
    errorMessage: 'Too many sign-in attempts. Please try again later.',
  })
  @ApiOperation({
    summary: "Partner sign-in: the partner's page posts its signed token here",
  })
  async login(
    @Param('issuer') issuer: string,
    @Body() body: { token?: string },
    @Res() res: Response,
  ): Promise<void> {
    let target: URLSearchParams;
    const config = await this.configs.findByIssuer(issuer);
    try {
      if (!config) {
        throw new PartnerSsoRefusal(
          PartnerSsoError.NOT_ENABLED,
          `No partner sign-on for issuer ${issuer}`,
        );
      }
      const claims = await this.tokens.verifyLoginToken(
        config,
        String(body?.token ?? ''),
      );
      const { code } = await this.logins.login(config, claims);
      target = new URLSearchParams({ code });
    } catch (error) {
      const refusal =
        error instanceof PartnerSsoRefusal
          ? error
          : new PartnerSsoRefusal(
              PartnerSsoError.SERVER_ERROR,
              error instanceof Error ? error.message : String(error),
            );
      if (!(error instanceof PartnerSsoRefusal)) {
        this.logger.error(`Partner sign-on failed: ${refusal.detail}`);
      }
      this.auditLogger.log({
        eventType: AUDIT_EVENTS.PARTNER_SSO_LOGIN_REFUSED,
        tenantId: config?.tenantId,
        details: { issuer, reason: refusal.code, detail: refusal.detail },
      });
      target = new URLSearchParams({ error: refusal.code });
      if (config?.loginStartUrl) target.set('org', config.issuer);
    }
    res.redirect(
      HttpStatus.SEE_OTHER,
      `${this.appBase()}${PARTNER_SSO_COMPLETE_PATH}?${target}`,
    );
  }

  @Post('exchange')
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    name: 'otp',
    key: 'ip',
    // Higher than OTP's 5: a partner's whole office can share one IP, and the
    // token itself is the proof (signed, 60 seconds, single use).
    limit: PARTNER_SSO_RATE_LIMIT,
    ttl: PARTNER_SSO_RATE_WINDOW_MS,
    errorMessage: 'Too many sign-in attempts. Please try again later.',
  })
  @ApiOperation({
    summary: 'Swap a one-time partner sign-on code for a session',
  })
  async exchange(@Body() dto: PartnerSsoExchangeDto) {
    try {
      return await this.logins.exchange(dto.code);
    } catch (error) {
      if (error instanceof PartnerSsoRefusal) {
        throw new UnauthorizedException({
          message:
            error.code === PartnerSsoError.EXPIRED_TOKEN
              ? 'This sign-in link has expired. Please sign in again.'
              : 'You cannot sign in with this account.',
          code: error.code,
        });
      }
      throw error;
    }
  }

  @Get('login-start')
  @ApiOperation({
    summary:
      'Where to send a signed-out visitor of an organisation that uses partner sign-on',
  })
  async loginStart(@Query('org') org?: string) {
    const found = await this.configs.loginStartForOrgCode(String(org ?? ''));
    return { loginStartUrl: found?.loginStartUrl ?? null };
  }

  private appBase(): string {
    return (this.appConfig.app.baseUrl ?? '').replace(/\/+$/, '');
  }
}
