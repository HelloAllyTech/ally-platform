import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserRole } from 'src/common/constants/user.constants';
import { GroupService } from 'src/authorization/service/group.service';
import { AuditLoggerService } from 'src/audit/service/audit-logger.service';
import { AUDIT_EVENTS } from 'src/audit/constants/audit-event.constants';
import { LoggerService } from 'src/logger/logger.service';
import { UserRepository } from '../repository/user.repository';
import { UserService } from '../service/user.service';
import { limitNewAdmin } from './limit-new-admin';

/**
 * Add an Ally admin who is limited to a few features (formerly "custom logins"). One system: the
 * account is an ordinary Ally admin (PLATFORM_ADMIN) whose feature toggles are what Ally ticked,
 * so "Assistants only" is just every other toggle off. Because a toggle only narrows the routes
 * that check one, the new admin is also restricted to their own organisation (an `admin_tenants`
 * row), so they can't reach other organisations' data. Accounts made under the old
 * ASSISTANT_OWNER role are moved over by `npm run custom-logins:to-admins`.
 */
@Injectable()
export class CustomLoginService {
  private readonly logger = LoggerService.getInstance(CustomLoginService.name);
  private readonly auditLogger = AuditLoggerService.getInstance();

  constructor(
    private readonly users: UserRepository,
    private readonly groups: GroupService,
    private readonly dataSource: DataSource,
    private readonly userService: UserService,
  ) {}

  async list(search?: string) {
    const { users } = await this.users.getUsersWithRole(
      UserRole.ASSISTANT_OWNER,
      search,
    );
    if (!users.length) return { data: [], count: 0 };
    const ids = users.map((user: { id: number }) => user.id);
    const extra: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT u.id, t.name AS "organisation",
              (SELECT array_agg(f."featureKey" ORDER BY f."featureKey") FROM admin_feature_toggles f
                WHERE f."userId" = u.id AND f.enabled) AS features,
              (SELECT count(*) FROM chatbots c WHERE c.created_by = u.id) AS assistants
         FROM users u LEFT JOIN tenants t ON t.id::text = u.tenant_id::text
        WHERE u.id = ANY($1)`,
      [ids],
    );
    const byId = new Map(extra.map((row) => [Number(row.id), row]));
    const data = users.map((user: { id: number }) => {
      const row = byId.get(user.id) ?? {};
      return {
        ...user,
        organisation: row.organisation ?? null,
        features: row.features ?? [],
        assistants: Number(row.assistants ?? 0),
      };
    });
    return { data, count: data.length };
  }

  /** Make an existing user a custom login. Refused for a platform admin: move them with the script. */
  async assign(userId: number, actingUserId: number) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const roles = await this.groups.getUserGroupNames(userId);
    if (roles.includes(UserRole.ASSISTANT_OWNER)) {
      throw new ConflictException('This user is already a custom login.');
    }
    if (roles.includes(UserRole.PLATFORM_ADMIN)) {
      throw new BadRequestException(
        'This user is already an Ally admin. Change what they can use from Ally admins.',
      );
    }
    if (!user.tenantId) {
      // An Ally admin with no organisation pin reaches every organisation: never make one here.
      throw new BadRequestException(
        'This user has no organisation. Give them one first.',
      );
    }
    await this.groups.assignRole({ role: UserRole.PLATFORM_ADMIN, userId });
    try {
      await this.dataSource.transaction((manager) =>
        limitNewAdmin(manager, userId, user.tenantId as string),
      );
    } catch (error) {
      // Don't leave an unrestricted admin behind.
      await this.groups.removeRole({ role: UserRole.PLATFORM_ADMIN, userId });
      throw error;
    }
    this.logger.info(
      `User ${userId} made a custom login by user ${actingUserId}`,
    );
    await this.auditLogger.log({
      eventType: AUDIT_EVENTS.CUSTOM_LOGIN_CREATED,
      userId: actingUserId,
      details: { targetUserId: userId },
    });
    return { success: true };
  }

  /**
   * Create a brand-new user directly as a custom login (Assistant owner). The
   * user and the role are written in one transaction by
   * `UserService.createCustomLoginUser`, which applies the same tenant and
   * duplicate-email checks as `POST /v1/users`.
   */
  async create(
    input: { name: string; email: string; tenantId: string },
    actingUserId: number,
  ) {
    const user = await this.userService.createCustomLoginUser(input);
    this.logger.info(`Custom login ${user.id} created by user ${actingUserId}`);
    await this.auditLogger.log({
      eventType: AUDIT_EVENTS.CUSTOM_LOGIN_CREATED,
      userId: actingUserId,
      details: { targetUserId: user.id },
    });
    return user;
  }

  async remove(userId: number, actingUserId: number) {
    const roles = await this.groups.getUserGroupNames(userId);
    if (!roles.includes(UserRole.ASSISTANT_OWNER)) {
      throw new NotFoundException('This user is not a custom login.');
    }
    await this.groups.removeRole({ role: UserRole.ASSISTANT_OWNER, userId });
    await this.auditLogger.log({
      eventType: AUDIT_EVENTS.CUSTOM_LOGIN_REMOVED,
      userId: actingUserId,
      details: { targetUserId: userId },
    });
    return { success: true };
  }
}
