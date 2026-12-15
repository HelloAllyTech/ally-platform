import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  decodeProtectedHeader,
  errors as joseErrors,
  jwtVerify,
  type JWTPayload,
} from 'jose';
import { RedisService } from 'src/redis/service/redis.service';
import { LoggerService } from 'src/logger/logger.service';
import { PartnerSsoConfig } from '../entity/partner-sso-config.entity';
import {
  PARTNER_SSO_ALGORITHMS,
  PARTNER_SSO_API_AUDIENCE,
  PARTNER_SSO_API_TOKEN_MAX_AGE_SECONDS,
  PARTNER_SSO_CLOCK_TOLERANCE_SECONDS,
  PARTNER_SSO_LOGIN_AUDIENCE,
  PARTNER_SSO_LOGIN_TOKEN_MAX_AGE_SECONDS,
  PARTNER_SSO_REDIS,
  PartnerSsoError,
  PartnerSsoLoginClaims,
  PartnerSsoRefusal,
  sanitizeReturnTo,
} from '../constants/partner-sso.constants';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Verifies tokens a partner signs with its private key:
 *  - login tokens (`aud: ally`), posted by the user's browser;
 *  - API tokens (`aud: ally-api`), sent by the partner's servers.
 *
 * Every token must be signed by one of the org's public keys (RS256/ES256),
 * carry this org's `iss`, a short life, and a `jti` Ally has not seen before.
 */
@Injectable()
export class PartnerSsoTokenService {
  private readonly logger = LoggerService.getInstance(
    PartnerSsoTokenService.name,
  );

  constructor(private readonly cache: RedisService) {}

  async verifyLoginToken(
    config: PartnerSsoConfig,
    token: string,
  ): Promise<PartnerSsoLoginClaims> {
    const payload = await this.verify(
      config,
      token,
      PARTNER_SSO_LOGIN_AUDIENCE,
      PARTNER_SSO_LOGIN_TOKEN_MAX_AGE_SECONDS,
    );

    const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    const email = typeof payload.email === 'string' ? payload.email.trim() : '';
    if (!sub || sub.length > 255) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.INVALID_TOKEN,
        'Token has no usable sub',
      );
    }
    if (!EMAIL_RE.test(email) || email.length > 320) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.INVALID_TOKEN,
        'Token has no usable email',
      );
    }
    const name =
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim().slice(0, 255)
        : undefined;

    return {
      sub,
      email,
      name,
      returnTo: sanitizeReturnTo(payload.return_to),
    };
  }

  /** Returns the `sub` an API token is about, when it names one. */
  async verifyApiToken(
    config: PartnerSsoConfig,
    token: string,
  ): Promise<JWTPayload> {
    return this.verify(
      config,
      token,
      PARTNER_SSO_API_AUDIENCE,
      PARTNER_SSO_API_TOKEN_MAX_AGE_SECONDS,
    );
  }

  private async verify(
    config: PartnerSsoConfig,
    token: string,
    audience: string,
    maxAgeSeconds: number,
  ): Promise<JWTPayload> {
    if (!config.enabled) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.NOT_ENABLED,
        'Partner SSO is not enabled for this organisation',
      );
    }
    if (typeof token !== 'string' || !token || token.length > 16_384) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.INVALID_TOKEN,
        'No token in the request',
      );
    }

    let kid: string | undefined;
    try {
      kid = decodeProtectedHeader(token).kid;
    } catch {
      throw new PartnerSsoRefusal(
        PartnerSsoError.INVALID_TOKEN,
        'Token is not a JWT',
      );
    }

    // A `kid` that names one of the org's keys narrows the try to that key;
    // otherwise each active key is tried (at most two).
    const keys = (config.publicKeys ?? []).filter((k) => !kid || k.id === kid);
    const candidates = keys.length ? keys : (config.publicKeys ?? []);
    if (!candidates.length) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.NOT_ENABLED,
        'No public key is registered for this organisation',
      );
    }

    let payload: JWTPayload | undefined;
    let lastError: unknown;
    for (const key of candidates) {
      try {
        const verified = await jwtVerify(
          token,
          crypto.createPublicKey(key.pem),
          {
            algorithms: PARTNER_SSO_ALGORITHMS,
            issuer: config.issuer,
            audience,
            clockTolerance: PARTNER_SSO_CLOCK_TOLERANCE_SECONDS,
            requiredClaims: ['iat', 'exp', 'jti'],
          },
        );
        payload = verified.payload;
        break;
      } catch (error) {
        lastError = error;
      }
    }

    if (!payload) {
      if (lastError instanceof joseErrors.JWTExpired) {
        throw new PartnerSsoRefusal(
          PartnerSsoError.EXPIRED_TOKEN,
          'Token has expired',
        );
      }
      const reason =
        lastError instanceof Error ? lastError.message : 'verification failed';
      throw new PartnerSsoRefusal(
        PartnerSsoError.INVALID_TOKEN,
        `Token rejected: ${reason}`,
      );
    }

    const iat = Number(payload.iat);
    const exp = Number(payload.exp);
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (exp - iat > maxAgeSeconds) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.INVALID_TOKEN,
        `Token lifetime is over ${maxAgeSeconds} seconds`,
      );
    }
    if (iat > nowSeconds + PARTNER_SSO_CLOCK_TOLERANCE_SECONDS) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.INVALID_TOKEN,
        'Token is issued in the future',
      );
    }

    const jti = String(payload.jti);
    if (!jti || jti.length > 255) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.INVALID_TOKEN,
        'Token has no usable jti',
      );
    }
    // Remember the jti until the token could no longer pass the expiry check.
    const ttl = Math.max(
      exp - nowSeconds + PARTNER_SSO_CLOCK_TOLERANCE_SECONDS,
      PARTNER_SSO_CLOCK_TOLERANCE_SECONDS,
    );
    const firstUse = await this.cache.setIfAbsent(
      PARTNER_SSO_REDIS.jti(config.issuer, jti),
      '1',
      ttl,
    );
    if (!firstUse) {
      this.logger.warn(
        `Replayed partner SSO token for issuer ${config.issuer}`,
      );
      throw new PartnerSsoRefusal(
        PartnerSsoError.REPLAYED_TOKEN,
        'Token was already used',
      );
    }

    return payload;
  }
}
