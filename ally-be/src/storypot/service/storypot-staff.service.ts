import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, ILike, In, MoreThan, Not } from 'typeorm';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { User } from 'src/user/entity/user.entity';
import { StorypotMember } from '../entity/storypot-member.entity';
import { StorypotOrgSettings } from '../entity/storypot-org-settings.entity';
import { StorypotStaffAccessLog } from '../entity/storypot-staff-access-log.entity';
import { storypotConfig } from '../storypot.config';
import { STORYPOT_LIMITS } from '../storypot.constants';
import { StorypotCreditsService } from './storypot-credits.service';
import { StorypotSettingsService } from './storypot-settings.service';
import { StorypotTeamService } from './storypot-team.service';

export type StorypotOrgState = 'on' | 'waiting' | 'off';

/**
 * What Ally staff can do: switch Storypot on for an organisation, invite its first Owner,
 * manage credits and platform settings, and see status. Staff cannot approve or share a video,
 * and cannot read an organisation's scripts or videos without first giving a reason, which is
 * recorded (`openContent`).
 */
@Injectable()
export class StorypotStaffService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly team: StorypotTeamService,
    private readonly credits: StorypotCreditsService,
    private readonly settings: StorypotSettingsService,
  ) {}

  private async tenantOrThrow(tenantId: string): Promise<Tenant> {
    if (!/^[0-9a-f-]{36}$/i.test(tenantId))
      throw new NotFoundException('Organisation not found.');
    const tenant = await this.dataSource
      .getRepository(Tenant)
      .findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Organisation not found.');
    return tenant;
  }

  async listOrganisations(search?: string) {
    const term = (search ?? '').trim().slice(0, 80);
    const tenants = await this.dataSource.getRepository(Tenant).find({
      where: term
        ? { name: ILike(`%${term.replace(/[%_\\]/g, '\\$&')}%`) }
        : {},
      select: ['id', 'name'],
      order: { name: 'ASC' },
      take: 500,
    });
    if (tenants.length === 0) return [];
    const ids = tenants.map((t) => t.id);
    const [settings, owners] = await Promise.all([
      this.dataSource
        .getRepository(StorypotOrgSettings)
        .find({ where: { tenantId: In(ids) } }),
      this.dataSource.getRepository(StorypotMember).find({
        where: { tenantId: In(ids), role: 'owner', status: Not('removed') },
      }),
    ]);
    const enabled = new Map(settings.map((s) => [s.tenantId, s.enabled]));
    return tenants
      .map((tenant) => {
        const mine = owners.filter((o) => o.tenantId === tenant.id);
        const on = enabled.get(tenant.id) === true;
        const state: StorypotOrgState = !on
          ? 'off'
          : mine.some((o) => o.status === 'active')
            ? 'on'
            : 'waiting';
        return {
          id: tenant.id,
          name: tenant.name,
          state,
          ownerInvited: mine.length > 0,
          // Counted from finished videos once stage 4 lands.
          videosThisMonth: 0,
        };
      })
      .sort((a, b) => {
        const rank = { on: 0, waiting: 1, off: 2 } as const;
        return rank[a.state] - rank[b.state] || a.name.localeCompare(b.name);
      });
  }

  async getOrganisation(tenantId: string) {
    const tenant = await this.tenantOrThrow(tenantId);
    const [settings, team, credits, prices] = await Promise.all([
      this.dataSource
        .getRepository(StorypotOrgSettings)
        .findOne({ where: { tenantId } }),
      this.team.list(tenantId),
      this.credits.summary(tenantId),
      this.settings.get('prices'),
    ]);
    return {
      id: tenant.id,
      name: tenant.name,
      enabled: settings?.enabled === true,
      strictChecks: settings?.strictChecks ?? true,
      hasCredits: await this.credits.hasAccount(tenantId),
      credits: { balance: credits.balance, reserved: credits.reserved },
      defaultStartingCredits: prices.startingCredits,
      owners: team
        .filter((m) => m.role === 'owner')
        .map((m) => ({
          id: m.id,
          email: m.email,
          name: m.name,
          status: m.status,
        })),
      // Status only: how many people, never who made what.
      teamSize: team.length,
    };
  }

  /** "Save and send invitation": switch, starting credits (first time only) and the first Owner. */
  async saveOrganisation(
    tenantId: string,
    input: {
      enabled: boolean;
      strictChecks?: boolean;
      startingCredits?: number;
      ownerEmail?: string;
    },
    staffUserId: number,
  ) {
    await this.tenantOrThrow(tenantId);
    const repo = this.dataSource.getRepository(StorypotOrgSettings);
    const existing = await repo.findOne({ where: { tenantId } });
    await repo.save(
      repo.create({
        tenantId,
        enabled: input.enabled,
        strictChecks: input.strictChecks ?? existing?.strictChecks ?? true,
        updatedBy: staffUserId,
      }),
    );

    if (input.enabled && !(await this.credits.hasAccount(tenantId))) {
      const starting =
        input.startingCredits ??
        (await this.settings.get('prices')).startingCredits;
      if (starting > 0) {
        await this.credits.grant(
          tenantId,
          starting,
          'Starting credits',
          staffUserId,
        );
      }
    }

    let invitation: { email: string; emailSent: boolean } | null = null;
    const ownerEmail = (input.ownerEmail ?? '').trim();
    if (ownerEmail) {
      if (!input.enabled) {
        throw new BadRequestException(
          'Switch Storypot on for this organisation before inviting its Owner.',
        );
      }
      const result = await this.team.invite({
        tenantId,
        email: ownerEmail,
        role: 'owner',
        invitedBy: staffUserId,
        byStaff: true,
      });
      invitation = { email: result.member.email, emailSent: result.emailSent };
    }
    return { organisation: await this.getOrganisation(tenantId), invitation };
  }

  async resendOwnerInvitation(tenantId: string, memberId: string) {
    await this.tenantOrThrow(tenantId);
    return this.team.resend(tenantId, memberId);
  }

  async grantCredits(
    tenantId: string,
    amount: number,
    note: string,
    staffUserId: number,
  ) {
    await this.tenantOrThrow(tenantId);
    const reason = (note ?? '').trim();
    if (reason.length < 3)
      throw new BadRequestException('Say why the credits are being added.');
    await this.credits.grant(tenantId, amount, reason, staffUserId);
    return this.credits.summary(tenantId);
  }

  async creditsOverview() {
    const rows: {
      tenant_id: string;
      name: string;
      balance: number;
      reserved: number;
    }[] = await this.dataSource.query(
      `SELECT a.tenant_id, t.name, a.balance, a.reserved
           FROM storypot_credit_accounts a
           JOIN tenants t ON t.id = a.tenant_id
          ORDER BY t.name ASC`,
    );
    return rows.map((r) => ({
      id: r.tenant_id,
      name: r.name,
      balance: Number(r.balance),
      reserved: Number(r.reserved),
    }));
  }

  /**
   * Staff give a reason before opening an organisation's scripts or videos. The reason is
   * written down first; the returned window is what lets later content routes answer.
   */
  async openContent(
    tenantId: string,
    input: { reason: string; opened: string },
    staffUserId: number,
  ) {
    await this.tenantOrThrow(tenantId);
    const reason = (input.reason ?? '').trim();
    if (reason.length < STORYPOT_LIMITS.reasonMinChars) {
      throw new BadRequestException(
        `Give a reason of at least ${STORYPOT_LIMITS.reasonMinChars} letters. It is recorded.`,
      );
    }
    const opened = /^(scripts|videos|[0-9a-f-]{36})$/i.test(input.opened ?? '')
      ? input.opened
      : 'videos';
    const repo = this.dataSource.getRepository(StorypotStaffAccessLog);
    const row = await repo.save(
      repo.create({
        tenantId,
        staffUserId,
        reason: reason.slice(0, STORYPOT_LIMITS.reasonMaxChars),
        opened,
        expiresAt: new Date(
          Date.now() + storypotConfig.staffAccessMinutes() * 60 * 1000,
        ),
      }),
    );
    return { id: row.id, expiresAt: row.expiresAt };
  }

  /** True while this staff member has an open, recorded window on the organisation. */
  async hasOpenContent(
    tenantId: string,
    staffUserId: number,
  ): Promise<boolean> {
    return (
      (await this.dataSource.getRepository(StorypotStaffAccessLog).count({
        where: { tenantId, staffUserId, expiresAt: MoreThan(new Date()) },
      })) > 0
    );
  }

  async accessLog(tenantId?: string) {
    const repo = this.dataSource.getRepository(StorypotStaffAccessLog);
    const rows = await repo.find({
      where: tenantId ? { tenantId } : {},
      order: { createdAt: 'DESC' },
      take: 200,
    });
    if (rows.length === 0) return [];
    const [tenants, staff] = await Promise.all([
      this.dataSource.getRepository(Tenant).find({
        where: { id: In([...new Set(rows.map((r) => r.tenantId))]) },
        select: ['id', 'name'],
      }),
      this.dataSource.getRepository(User).find({
        where: { id: In([...new Set(rows.map((r) => r.staffUserId))]) },
        select: ['id', 'name'],
      }),
    ]);
    const tenantName = new Map(tenants.map((t) => [t.id, t.name]));
    const staffName = new Map(staff.map((u) => [u.id, u.name]));
    return rows.map((r) => ({
      id: r.id,
      organisation: tenantName.get(r.tenantId) ?? 'Removed organisation',
      staff: staffName.get(r.staffUserId) ?? 'Ally staff',
      reason: r.reason,
      opened: r.opened,
      createdAt: r.createdAt,
    }));
  }
}
