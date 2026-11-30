import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, MoreThan } from 'typeorm';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import { can } from 'src/chatbot/access/chatbot-roles';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { Chatbot } from 'src/chatbot/entity/chatbot.entity';
import { AssistantCopilotAccessGrant } from '../entity/assistant-copilot-access-grant.entity';
import { ASSISTANT_COPILOT_LIMITS } from '../constants/assistant-copilot.constants';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
} from '../enum/assistant-copilot.enum';
import { ChangeEventService } from './change-event.service';

export interface CopilotReader {
  chatbot: Chatbot;
  /** An Author (Owner): may delete messages and grant support access. */
  isAuthor: boolean;
  /** Ally staff on a support grant: read only, never a turn. */
  viaGrant: boolean;
}

/**
 * Who may open an assistant's copilot (C1, X2): its members with the build capability — Owners
 * (Authors) and Editors. Responders and Viewers never. Ally staff only while an Author's
 * time-limited grant is live, and only to read; every grant and revoke is in the History.
 */
@Injectable()
export class AssistantCopilotAccessService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly changes: ChangeEventService,
  ) {}

  /** A member who may talk to the copilot and change things through it. */
  async assertMember(
    chatbotId: string,
    userId: number,
  ): Promise<CopilotReader> {
    const { chatbot, roles } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      userId,
    );
    return {
      chatbot,
      isAuthor: can(roles, ChatbotCapability.MANAGE_PEOPLE),
      viaGrant: false,
    };
  }

  /** A member as above, or Ally staff holding a live grant (read only). */
  async assertReader(
    chatbotId: string,
    userId: number,
  ): Promise<CopilotReader> {
    try {
      return await this.assertMember(chatbotId, userId);
    } catch (error) {
      const grant = await this.liveGrant(chatbotId, userId);
      if (!grant || !(await this.access.isPlatformAdmin(userId))) throw error;
      const chatbot = await this.dataSource
        .getRepository(Chatbot)
        .findOne({ where: { id: chatbotId } });
      if (!chatbot) throw new NotFoundException('Chatbot not found');
      return { chatbot, isAuthor: false, viaGrant: true };
    }
  }

  async liveGrant(
    chatbotId: string,
    staffUserId: number,
    now = new Date(),
  ): Promise<AssistantCopilotAccessGrant | null> {
    return this.dataSource.getRepository(AssistantCopilotAccessGrant).findOne({
      where: {
        chatbotId,
        staffUserId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(now),
      },
      order: { expiresAt: 'DESC' },
    });
  }

  async listGrants(chatbotId: string, userId: number) {
    await this.access.assertCan(
      chatbotId,
      ChatbotCapability.MANAGE_PEOPLE,
      userId,
    );
    const grants = await this.dataSource
      .getRepository(AssistantCopilotAccessGrant)
      .find({ where: { chatbotId }, order: { createdAt: 'DESC' }, take: 50 });
    const names = await this.changes.namesOf(grants.map((g) => g.staffUserId));
    const now = Date.now();
    return grants.map((grant) => ({
      id: grant.id,
      staffUserId: grant.staffUserId,
      staffName: names.get(grant.staffUserId) ?? null,
      reason: grant.reason,
      expiresAt: grant.expiresAt,
      live: !grant.revokedAt && new Date(grant.expiresAt).getTime() > now,
      revokedAt: grant.revokedAt ?? null,
    }));
  }

  /** An Author grants one Ally staff member read access for a support case. */
  async grant(
    chatbotId: string,
    userId: number,
    input: { staffUserId: number; hours: number; reason: string },
  ) {
    await this.access.assertCan(
      chatbotId,
      ChatbotCapability.MANAGE_PEOPLE,
      userId,
    );
    const hours = Math.floor(Number(input.hours));
    if (!(hours >= 1 && hours <= ASSISTANT_COPILOT_LIMITS.grantMaxHours)) {
      throw new BadRequestException(
        `Support access lasts between 1 and ${ASSISTANT_COPILOT_LIMITS.grantMaxHours} hours.`,
      );
    }
    const reason = String(input.reason ?? '').trim();
    if (!reason) throw new BadRequestException('Say what the support case is.');
    if (!(await this.access.isPlatformAdmin(input.staffUserId))) {
      throw new ForbiddenException('Support access can only go to Ally staff.');
    }
    const repo = this.dataSource.getRepository(AssistantCopilotAccessGrant);
    const grant = await repo.save(
      repo.create({
        chatbotId,
        staffUserId: input.staffUserId,
        grantedBy: userId,
        reason: reason.slice(0, 500),
        expiresAt: new Date(Date.now() + hours * 3_600_000),
      }),
    );
    const names = await this.changes.namesOf([input.staffUserId]);
    await this.changes.record({
      chatbotId,
      area: ChangeArea.ACCESS,
      origin: ChangeOrigin.FORM,
      actor: ChangeActor.PERSON,
      userId,
      field: 'copilotSupportAccess',
      label: 'Support access to the copilot',
      after: { staffUserId: input.staffUserId, hours },
      summary: `Gave ${names.get(input.staffUserId) ?? 'Ally support'} read access to the copilot for ${hours} hours`,
      reason,
    });
    return grant;
  }

  async revoke(chatbotId: string, grantId: string, userId: number) {
    await this.access.assertCan(
      chatbotId,
      ChatbotCapability.MANAGE_PEOPLE,
      userId,
    );
    const repo = this.dataSource.getRepository(AssistantCopilotAccessGrant);
    const grant = await repo.findOne({ where: { id: grantId, chatbotId } });
    if (!grant) throw new NotFoundException('That access grant was not found.');
    if (!grant.revokedAt) {
      await repo.update(
        { id: grantId },
        { revokedAt: new Date(), revokedBy: userId },
      );
      await this.changes.record({
        chatbotId,
        area: ChangeArea.ACCESS,
        origin: ChangeOrigin.FORM,
        actor: ChangeActor.PERSON,
        userId,
        field: 'copilotSupportAccess',
        label: 'Support access to the copilot',
        before: { staffUserId: grant.staffUserId },
        summary: 'Ended support access to the copilot',
      });
    }
    return { revoked: true };
  }
}
