import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ChatbotAccessService } from '../../service/chatbot-access.service';
import { ChatbotCapability } from '../../enum/chatbot.enum';
import { capabilitiesOf } from '../chatbot-roles';
import {
  allowedActionsOf,
  type ActionId,
  type AllowedActions,
} from './action-catalogue';

/**
 * AF1 §7b: "may this person do X on this bot?", over the existing access service (roles and
 * capabilities), the bot's creator and the cost lock. The org-scoped create rule (FX20's
 * `mayActInOwnOrg`) is pending and not read here.
 */
@Injectable()
export class PermissionService {
  constructor(
    private readonly access: ChatbotAccessService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async allowedActions(
    userId: number,
    scope: { chatbotId: string },
  ): Promise<AllowedActions> {
    const roles = await this.access.rolesOn(scope.chatbotId, userId);
    const capabilities = [...capabilitiesOf(roles)];
    const [row] = (await this.dataSource.query(
      `SELECT c.created_by AS "createdBy", s."costLocked" AS "costLocked"
         FROM chatbots c
         LEFT JOIN assistant_copilot_sessions s ON s."chatbotId" = c.id
        WHERE c.id = $1`,
      [scope.chatbotId],
    )) as { createdBy: number | null; costLocked: boolean | null }[];
    return allowedActionsOf({
      capabilities,
      role: capabilities.includes(ChatbotCapability.MANAGE_PEOPLE)
        ? 'owner'
        : capabilities.includes(ChatbotCapability.BUILD)
          ? 'editor'
          : capabilities.includes(ChatbotCapability.RESPOND)
            ? 'responder'
            : capabilities.length
              ? 'viewer'
              : null,
      isCreator:
        row?.createdBy != null && Number(row.createdBy) === Number(userId),
      costLocked: Boolean(row?.costLocked),
    });
  }

  /** 403 with the reason and who can. */
  async assertMay(
    userId: number,
    action: ActionId,
    scope: { chatbotId: string },
  ): Promise<void> {
    const allowed = await this.allowedActions(userId, scope);
    if (allowed.allowed.includes(action)) return;
    const denied = allowed.denied[action];
    throw new ForbiddenException({
      errorCode: denied?.reason ?? 'role',
      details: { action, who: denied?.who ?? null },
    });
  }
}
