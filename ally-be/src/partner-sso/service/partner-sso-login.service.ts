import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { DataSource, Not, Repository } from 'typeorm';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { User } from 'src/user/entity/user.entity';
import { UserStatus } from 'src/user/constants/user-status.constants';
import { Group } from 'src/authorization/entity/group.entity';
import { UserGroup } from 'src/authorization/entity/user-group.entity';
import { GroupService } from 'src/authorization/service/group.service';
import { AuthService } from 'src/auth/service/auth.service';
import { SessionRevocationService } from 'src/auth/service/session-revocation.service';
import { AuthenticationResponseDto } from 'src/auth/dto/login.dto';
import { RedisService } from 'src/redis/service/redis.service';
import { AuditLoggerService } from 'src/audit/service/audit-logger.service';
import { AUDIT_EVENTS } from 'src/audit/constants/audit-event.constants';
import { LoggerService } from 'src/logger/logger.service';
import { PartnerSsoConfig } from '../entity/partner-sso-config.entity';
import {
  PARTNER_SSO_BLOCKED_ROLES,
  PARTNER_SSO_EXCHANGE_CODE_TTL_SECONDS,
  PARTNER_SSO_REDIS,
  PARTNER_SSO_REQUIRED_ROLE,
  PartnerSsoError,
  PartnerSsoLoginClaims,
  PartnerSsoRefusal,
  sanitizeReturnTo,
} from '../constants/partner-sso.constants';

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const hash = (value: string) =>
  crypto.createHash('sha256').update(value).digest('hex');

interface ExchangeEntry {
  userId: number;
  tenantId: string;
  returnTo?: string;
}

/**
 * Turns a verified partner login into an Ally account and a one-time code.
 *
 * Account rules (docs/partner-sso.md):
 *  1. Match on the partner's user id (`sub`, stored as `users.externalId`) in
 *     the partner's organisation.
 *  2. Otherwise match on email, in the partner's organisation only, and link
 *     the `sub` to it. An email that belongs to another organisation is
 *     refused, never moved.
 *  3. Otherwise create a learner in the partner's organisation, when the org
 *     allows it.
 * The account must be active, hold LEARNER, and hold no admin role.
 */
@Injectable()
export class PartnerSsoLoginService {
  private readonly logger = LoggerService.getInstance(
    PartnerSsoLoginService.name,
  );
  private readonly auditLogger = AuditLoggerService.getInstance();
  private readonly userRepository: Repository<User>;

  constructor(
    private readonly dataSource: DataSource,
    private readonly groupService: GroupService,
    private readonly authService: AuthService,
    private readonly sessionRevocation: SessionRevocationService,
    private readonly cache: RedisService,
  ) {
    this.userRepository = dataSource.getRepository(User);
  }

  /** Resolve (or create) the account and return a one-time exchange code. */
  async login(
    config: PartnerSsoConfig,
    claims: PartnerSsoLoginClaims,
  ): Promise<{ code: string; userId: number }> {
    const user = await this.resolveUser(config, claims);
    await this.assertAllowed(user);
    await this.refreshProfile(user, claims);

    const code = crypto.randomBytes(32).toString('hex');
    const entry: ExchangeEntry = {
      userId: user.id,
      tenantId: user.tenantId,
      returnTo: claims.returnTo,
    };
    await this.cache.set(
      PARTNER_SSO_REDIS.exchange(hash(code)),
      JSON.stringify(entry),
      PARTNER_SSO_EXCHANGE_CODE_TTL_SECONDS,
    );

    this.auditLogger.log({
      eventType: AUDIT_EVENTS.PARTNER_SSO_LOGIN,
      tenantId: user.tenantId,
      userId: user.id,
      details: { issuer: config.issuer },
    });
    return { code, userId: user.id };
  }

  /** Swap a one-time code for Ally session tokens. The code works once. */
  async exchange(
    code: string,
  ): Promise<
    AuthenticationResponseDto & { returnTo?: string; orgCode?: string }
  > {
    const raw =
      typeof code === 'string' && /^[0-9a-f]{64}$/.test(code)
        ? await this.cache.take(PARTNER_SSO_REDIS.exchange(hash(code)))
        : null;
    if (!raw) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.EXPIRED_TOKEN,
        'Sign-in link is invalid or has expired',
      );
    }
    const entry = JSON.parse(raw) as ExchangeEntry;
    const user = await this.userRepository.findOne({
      where: { id: entry.userId, tenantId: entry.tenantId },
    });
    if (!user) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.NO_ACCOUNT,
        'Account no longer exists',
      );
    }
    // Re-check: the account may have been suspended in the last minute.
    await this.assertAllowed(user);

    const tokens = await this.authService.generateTokens(user);
    // The org's code, so the web app can send this person back to the
    // partner's own login when they log out or their session ends.
    const tenant = await this.dataSource
      .getRepository(Tenant)
      .findOne({ where: { id: user.tenantId }, select: ['id', 'code'] });
    return {
      user: { id: user.id, username: user.username },
      ...tokens,
      tokenType: 'bearer',
      returnTo: sanitizeReturnTo(entry.returnTo),
      orgCode: tenant?.code ?? undefined,
    };
  }

  /** Find the partner's user by `sub`, in the partner's organisation only. */
  async findBySub(config: PartnerSsoConfig, sub: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { tenantId: config.tenantId, externalId: sub },
    });
  }

  async deactivate(config: PartnerSsoConfig, user: User): Promise<void> {
    if (user.status !== UserStatus.SUSPENDED) {
      await this.userRepository.update(
        { id: user.id, tenantId: config.tenantId },
        { status: UserStatus.SUSPENDED },
      );
    }
    await this.sessionRevocation.revokeAll(user.id);
    this.auditLogger.log({
      eventType: AUDIT_EVENTS.PARTNER_SSO_USER_DEACTIVATED,
      tenantId: config.tenantId,
      userId: user.id,
      details: { issuer: config.issuer },
    });
  }

  async reactivate(config: PartnerSsoConfig, user: User): Promise<void> {
    await this.userRepository.update(
      { id: user.id, tenantId: config.tenantId },
      { status: UserStatus.ACTIVE },
    );
    this.auditLogger.log({
      eventType: AUDIT_EVENTS.PARTNER_SSO_USER_REACTIVATED,
      tenantId: config.tenantId,
      userId: user.id,
      details: { issuer: config.issuer },
    });
  }

  async endSessions(config: PartnerSsoConfig, user: User): Promise<void> {
    await this.sessionRevocation.revokeAll(user.id);
    this.auditLogger.log({
      eventType: AUDIT_EVENTS.PARTNER_SSO_SESSIONS_ENDED,
      tenantId: config.tenantId,
      userId: user.id,
      details: { issuer: config.issuer },
    });
  }

  private async resolveUser(
    config: PartnerSsoConfig,
    claims: PartnerSsoLoginClaims,
  ): Promise<User> {
    const bySub = await this.findBySub(config, claims.sub);
    if (bySub) return bySub;

    const email = normalizeEmail(claims.email);
    // Same match as every other login (the stored address, normalised), in the
    // partner's organisation only: an account with this email in another
    // organisation is that organisation's, and stays apart
    // (docs/multi-org-login.md). The person gets their own account here.
    const byEmail = await this.userRepository.findOne({
      where: { email, tenantId: config.tenantId },
    });

    if (byEmail) {
      if (byEmail.externalId && byEmail.externalId !== claims.sub) {
        throw new PartnerSsoRefusal(
          PartnerSsoError.EXTERNAL_ID_CONFLICT,
          `Account ${byEmail.id} is linked to a different partner user id`,
        );
      }
      // Refuse before linking: a refused account (an admin, a suspended
      // learner) must not be left linked to the partner's user id.
      await this.assertAllowed(byEmail);
      await this.userRepository.update(
        { id: byEmail.id, tenantId: config.tenantId },
        { externalId: claims.sub },
      );
      byEmail.externalId = claims.sub;
      this.auditLogger.log({
        eventType: AUDIT_EVENTS.PARTNER_SSO_ACCOUNT_LINKED,
        tenantId: config.tenantId,
        userId: byEmail.id,
        details: { issuer: config.issuer },
      });
      return byEmail;
    }

    if (!config.autoCreateUsers) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.NO_ACCOUNT,
        'No account, and this organisation does not create accounts on first login',
      );
    }
    return this.createLearner(config, claims, email);
  }

  private async createLearner(
    config: PartnerSsoConfig,
    claims: PartnerSsoLoginClaims,
    email: string,
  ): Promise<User> {
    const group = await this.dataSource
      .getRepository(Group)
      .findOne({ where: { name: PARTNER_SSO_REQUIRED_ROLE } });
    if (!group) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.SERVER_ERROR,
        `The ${PARTNER_SSO_REQUIRED_ROLE} role does not exist`,
      );
    }

    // `username` is unique in the organisation; the email is the convention.
    // An old account here whose username is this address (its email since
    // changed) keeps it, and the new one is told apart by the partner's id.
    const usernameTaken = await this.userRepository.exists({
      where: { username: email, tenantId: config.tenantId },
    });
    const username = usernameTaken ? `${email}#${claims.sub}` : email;

    const created = await this.dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const user = await userRepo.save(
        userRepo.create({
          email,
          username,
          name: claims.name ?? '',
          status: UserStatus.ACTIVE,
          metadata: { createdVia: 'partner_sso', partnerIssuer: config.issuer },
          tenantId: config.tenantId,
          externalId: claims.sub,
          // The partner sends the name, so there is nothing to ask on first login.
          profileCompleted: Boolean(claims.name),
        }),
      );
      await manager
        .getRepository(UserGroup)
        .save({ userId: user.id, groupId: group.id });
      return user;
    });

    this.auditLogger.log({
      eventType: AUDIT_EVENTS.USER_CREATED,
      tenantId: created.tenantId,
      userId: created.id,
      details: { username: created.username, createdVia: 'partner_sso' },
    });
    return created;
  }

  private async assertAllowed(user: User): Promise<void> {
    if (user.status === UserStatus.SUSPENDED) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.USER_SUSPENDED,
        `Account ${user.id} is suspended`,
      );
    }
    const roles = await this.groupService.getUserGroupNames(user.id);
    if (
      !roles.includes(PARTNER_SSO_REQUIRED_ROLE) ||
      roles.some((role) => PARTNER_SSO_BLOCKED_ROLES.includes(role))
    ) {
      throw new PartnerSsoRefusal(
        PartnerSsoError.ROLE_NOT_ALLOWED,
        `Account ${user.id} is not a learner-only account`,
      );
    }
  }

  /**
   * Keep name and email in step with the partner, the source of truth. An email
   * already used by another account is left unchanged (and logged).
   */
  private async refreshProfile(
    user: User,
    claims: PartnerSsoLoginClaims,
  ): Promise<void> {
    const patch: Partial<User> = {};
    if (claims.name && claims.name !== user.name) patch.name = claims.name;

    const email = normalizeEmail(claims.email);
    if (email !== normalizeEmail(user.email)) {
      const taken = await this.userRepository.exists({
        where: { email, tenantId: user.tenantId, id: Not(user.id) },
      });
      if (taken) {
        this.logger.warn(
          `Partner SSO email change for user ${user.id} skipped: address in use`,
        );
      } else {
        patch.email = email;
      }
    }
    if (Object.keys(patch).length) {
      await this.userRepository.update(
        { id: user.id, tenantId: user.tenantId },
        patch,
      );
      Object.assign(user, patch);
    }
  }
}
