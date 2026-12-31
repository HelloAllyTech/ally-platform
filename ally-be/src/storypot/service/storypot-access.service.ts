import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { StorypotMember } from '../entity/storypot-member.entity';
import { StorypotOrgSettings } from '../entity/storypot-org-settings.entity';
import type { StorypotCaller } from '../guard/storypot-access.guard';
import {
  STORYPOT_CAN,
  STORYPOT_ERROR,
  StorypotAbility,
} from '../storypot.constants';

/** Answers the one question every organisation route asks: may this person use Storypot here? */
@Injectable()
export class StorypotAccessService {
  constructor(
    @InjectRepository(StorypotMember)
    private readonly members: Repository<StorypotMember>,
    @InjectRepository(StorypotOrgSettings)
    private readonly orgSettings: Repository<StorypotOrgSettings>,
  ) {}

  async isEnabled(tenantId: string): Promise<boolean> {
    const row = await this.orgSettings.findOne({ where: { tenantId } });
    return row?.enabled === true;
  }

  private findMember(userId: number, tenantId: string) {
    return this.members.findOne({
      where: { userId, tenantId, status: Not('removed') },
    });
  }

  /** For the web app's "where does this person belong?" check. Never throws. */
  async peek(userId: number, tenantId: string | undefined) {
    if (!tenantId) return { member: false, enabled: false, role: null };
    const [member, enabled] = await Promise.all([
      this.findMember(userId, tenantId),
      this.isEnabled(tenantId),
    ]);
    return { member: !!member, enabled, role: member?.role ?? null };
  }

  /** Throws 403 unless the person is on their organisation's team and Storypot is on for it. */
  async callerFor(userId: number, tenantId: string): Promise<StorypotCaller> {
    const member = await this.findMember(userId, tenantId);
    if (!member) {
      throw new ForbiddenException({
        message: 'You are not on a Storypot team.',
        error: 'Forbidden',
        statusCode: 403,
        errorCode: STORYPOT_ERROR.notOnTeam,
      });
    }
    if (!(await this.isEnabled(tenantId))) {
      throw new ForbiddenException({
        message: 'Storypot is switched off for your organisation.',
        error: 'Forbidden',
        statusCode: 403,
        errorCode: STORYPOT_ERROR.notEnabled,
      });
    }
    if (member.status === 'invited') {
      // The first request after signing in is the moment the invitation is taken up.
      member.status = 'active';
      member.joinedAt = new Date();
      await this.members.save(member);
    }
    return { userId, tenantId, role: member.role, memberId: member.id };
  }

  abilities(role: StorypotCaller['role']): Record<StorypotAbility, boolean> {
    const out = {} as Record<StorypotAbility, boolean>;
    for (const ability of Object.keys(STORYPOT_CAN) as StorypotAbility[]) {
      out[ability] = (STORYPOT_CAN[ability] as readonly string[]).includes(
        role,
      );
    }
    return out;
  }
}
