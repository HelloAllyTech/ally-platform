import { Injectable } from '@nestjs/common';
import { Repository, DataSource } from 'typeorm';
import { RedisService } from 'src/redis/service/redis.service';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import { RefreshToken } from '../entity/refresh-token.entity';

/**
 * Ends every session a user holds, right now, on every device.
 *
 * Access tokens are stateless JWTs, so deleting refresh tokens alone (what
 * `POST /auth/logout` does) leaves an access token working until it expires.
 * This service also records a "sessions revoked at" moment in Redis, and
 * JwtStrategy refuses any access token issued before it.
 *
 * Used by partner single sign-on (back-channel logout, deactivate by `sub`).
 * Nothing else calls it yet, so existing logout behaviour is unchanged.
 *
 * Fails open on a Redis read error (logged): Redis is already a hard
 * dependency of every request, and a blip must not log the whole platform out.
 */
@Injectable()
export class SessionRevocationService {
  private readonly logger = LoggerService.getInstance(
    SessionRevocationService.name,
  );
  private readonly refreshTokenRepository: Repository<RefreshToken>;

  constructor(
    private readonly cache: RedisService,
    private readonly configService: AppConfigService,
    dataSource: DataSource,
  ) {
    this.refreshTokenRepository = dataSource.getRepository(RefreshToken);
  }

  static key(userId: number): string {
    return `auth:sessions-revoked-at:${userId}`;
  }

  /**
   * Revoke all of a user's sessions issued up to now. Kept in Redis for as long
   * as any token issued before it could still be alive: the refresh lifetime
   * plus a day of margin.
   */
  async revokeAll(userId: number): Promise<void> {
    const ttlDays = Number(this.configService.jwt.refreshToken.ttlDays) || 7;
    const revokedAtMs = Date.now();
    await this.cache.set(
      SessionRevocationService.key(userId),
      String(revokedAtMs),
      (ttlDays + 1) * 24 * 60 * 60,
    );
    await this.refreshTokenRepository.delete({ userId });
    // `iat` is whole seconds and a token from the revocation's own second
    // counts as revoked (see isRevoked). Return only once that second is over,
    // so a sign-in that follows this call (the partner logs someone out and
    // straight back in) gets a later `iat` and is not refused with the old ones.
    const rest = 1000 - (revokedAtMs % 1000);
    await new Promise((resolve) => setTimeout(resolve, rest + 5));
  }

  /**
   * True when a token for this user issued at `issuedAtSeconds` (the JWT `iat`)
   * predates the user's last revocation. `iat` is whole seconds, so a token
   * issued in the same second as the revocation counts as revoked: the safe side.
   */
  async isRevoked(
    userId: number,
    issuedAtSeconds: number | undefined,
  ): Promise<boolean> {
    let raw: string | null;
    try {
      raw = await this.cache.get(SessionRevocationService.key(userId));
    } catch (error) {
      this.logger.error(
        `Session revocation check failed for user ${userId}: ${String(error)}`,
      );
      return false;
    }
    if (!raw) return false;
    const revokedAtMs = Number(raw);
    if (!Number.isFinite(revokedAtMs)) return false;
    if (typeof issuedAtSeconds !== 'number') return true;
    return issuedAtSeconds * 1000 <= revokedAtMs;
  }
}
