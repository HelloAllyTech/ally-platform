import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, Not } from 'typeorm';
import { Group } from 'src/authorization/entity/group.entity';
import { UserGroup } from 'src/authorization/entity/user-group.entity';
import { UserRole } from 'src/common/constants/user.constants';
import { RedisService } from 'src/redis/service/redis.service';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { UserStatus } from 'src/user/constants/user-status.constants';
import { User } from 'src/user/entity/user.entity';
import { StorypotMember } from '../entity/storypot-member.entity';
import { STORYPOT_LIMITS, StorypotRole } from '../storypot.constants';
import { StorypotMailService } from './storypot-mail.service';

export interface StorypotTeamRow {
  id: string;
  name: string;
  email: string;
  role: StorypotRole;
  status: 'invited' | 'active';
  isYou: boolean;
}

function nameFromEmail(email: string): string {
  const local = email.split('@')[0].split(/[._+-]/)[0] || 'Member';
  return local.charAt(0).toUpperCase() + local.slice(1);
}

/**
 * An organisation's Storypot team. Being on it gives access to Storypot for that organisation
 * and to nothing else in Ally: an invited person who has no Ally account gets one that holds
 * only the STORYPOT_MEMBER group, which carries no permissions.
 */
@Injectable()
export class StorypotTeamService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly redis: RedisService,
    private readonly mail: StorypotMailService,
  ) {}

  async list(
    tenantId: string,
    viewerUserId?: number,
  ): Promise<StorypotTeamRow[]> {
    const members = await this.dataSource.getRepository(StorypotMember).find({
      where: { tenantId, status: Not('removed') },
      order: { createdAt: 'ASC' },
    });
    if (members.length === 0) return [];
    const users = await this.dataSource.getRepository(User).find({
      where: members.map((m) => ({ id: m.userId, tenantId })),
      select: ['id', 'name'],
    });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return members.map((m) => ({
      id: m.id,
      name: names.get(m.userId) || nameFromEmail(m.email),
      email: m.email,
      role: m.role,
      status: m.status as 'invited' | 'active',
      isYou: m.userId === viewerUserId,
    }));
  }

  /**
   * Put someone on the team and email them. Used by an Owner for their own organisation and by
   * Ally staff for an organisation's first Owner.
   */
  async invite(input: {
    tenantId: string;
    email: string;
    role: StorypotRole;
    invitedBy: number;
    byStaff: boolean;
  }): Promise<{ member: StorypotMember; emailSent: boolean }> {
    const email = input.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) {
      throw new BadRequestException('Enter a full email address.');
    }
    const tenant = await this.dataSource
      .getRepository(Tenant)
      .findOne({ where: { id: input.tenantId } });
    if (!tenant) throw new NotFoundException('Organisation not found.');

    const member = await this.dataSource.transaction(async (manager) => {
      const members = manager.getRepository(StorypotMember);
      const count = await members.count({
        where: { tenantId: input.tenantId, status: Not('removed') },
      });
      if (count >= STORYPOT_LIMITS.teamSize) {
        throw new BadRequestException(
          `A team can have up to ${STORYPOT_LIMITS.teamSize} people.`,
        );
      }

      const group = await manager
        .getRepository(Group)
        .findOne({ where: { name: UserRole.STORYPOT_MEMBER } });
      if (!group) {
        throw new Error(
          'The STORYPOT_MEMBER group is missing: run the migrations',
        );
      }

      const users = manager.getRepository(User);
      let user = await users.findOne({
        where: { email, tenantId: input.tenantId },
      });
      if (!user) {
        user = await users.save(
          users.create({
            email,
            username: email,
            name: nameFromEmail(email),
            status: UserStatus.ACTIVE,
            metadata: {},
            tenantId: input.tenantId,
            createdBy: input.invitedBy,
            updatedBy: input.invitedBy,
          }),
        );
      }
      const userGroups = manager.getRepository(UserGroup);
      const holds = await userGroups.findOne({
        where: { userId: user.id, groupId: group.id },
      });
      if (!holds) {
        await userGroups.save(
          userGroups.create({ userId: user.id, groupId: group.id }),
        );
      }

      const existing = await members.findOne({
        where: { tenantId: input.tenantId, userId: user.id },
      });
      if (existing && existing.status !== 'removed') {
        throw new ConflictException('This person is already on the team.');
      }
      return members.save(
        members.create({
          ...(existing ? { id: existing.id } : {}),
          tenantId: input.tenantId,
          userId: user.id,
          email,
          role: input.role,
          status: 'invited',
          invitedBy: input.invitedBy,
          invitedByStaff: input.byStaff,
          joinedAt: null,
        }),
      );
    });

    // Role lookups are cached; a new group must be visible at the next sign-in.
    await Promise.all([
      this.redis.del(`user:groups:${member.userId}`),
      this.redis.del(`user:roles:${member.userId}`),
    ]).catch(() => undefined);

    const emailSent = await this.mail.sendInvitation({
      to: email,
      organisationName: tenant.name,
      role: input.role,
    });
    return { member, emailSent };
  }

  async resend(
    tenantId: string,
    memberId: string,
  ): Promise<{ emailSent: boolean }> {
    const member = await this.dataSource.getRepository(StorypotMember).findOne({
      where: { id: memberId, tenantId, status: 'invited' },
    });
    if (!member) throw new NotFoundException('That invitation was not found.');
    const tenant = await this.dataSource
      .getRepository(Tenant)
      .findOneOrFail({ where: { id: tenantId } });
    return {
      emailSent: await this.mail.sendInvitation({
        to: member.email,
        organisationName: tenant.name,
        role: member.role,
      }),
    };
  }

  private async assertNotLastOwner(tenantId: string, member: StorypotMember) {
    if (member.role !== 'owner') return;
    const owners = await this.dataSource.getRepository(StorypotMember).count({
      where: { tenantId, role: 'owner', status: Not('removed') },
    });
    if (owners <= 1) {
      throw new BadRequestException(
        'A team needs at least one Owner. Make someone else an Owner first.',
      );
    }
  }

  async changeRole(tenantId: string, memberId: string, role: StorypotRole) {
    const repo = this.dataSource.getRepository(StorypotMember);
    const member = await repo.findOne({
      where: { id: memberId, tenantId, status: Not('removed') },
    });
    if (!member) throw new NotFoundException('That person is not on the team.');
    if (member.role === role) return member;
    if (role !== 'owner') await this.assertNotLastOwner(tenantId, member);
    member.role = role;
    return repo.save(member);
  }

  async remove(tenantId: string, memberId: string) {
    const repo = this.dataSource.getRepository(StorypotMember);
    const member = await repo.findOne({
      where: { id: memberId, tenantId, status: Not('removed') },
    });
    if (!member) throw new NotFoundException('That person is not on the team.');
    await this.assertNotLastOwner(tenantId, member);
    member.status = 'removed';
    await repo.save(member);
  }
}
