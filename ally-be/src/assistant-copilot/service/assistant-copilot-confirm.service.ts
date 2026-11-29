import { Injectable, NotFoundException } from '@nestjs/common';
import { ChangeActor, ChangeOrigin } from '../enum/assistant-copilot.enum';
import {
  AssistantCopilotMessageRepository,
  AssistantCopilotSessionRepository,
} from '../repository/assistant-copilot.repository';
import { AssistantCopilotAccessService } from './assistant-copilot-access.service';
import { ConfigRegistryService } from './config-registry.service';
import { PendingConfirmation } from './assistant-copilot-tools.service';

/**
 * The person's answer to a confirm card (C6). Confirming writes the change through the registry
 * as theirs (they clicked it), with the copilot as its origin; declining drops it. Either way the
 * card on the transcript row records the answer, so a reload shows it settled.
 */
@Injectable()
export class AssistantCopilotConfirmService {
  constructor(
    private readonly access: AssistantCopilotAccessService,
    private readonly sessions: AssistantCopilotSessionRepository,
    private readonly messages: AssistantCopilotMessageRepository,
    private readonly registry: ConfigRegistryService,
  ) {}

  async answer(
    chatbotId: string,
    confirmationId: string,
    accept: boolean,
    userId: number,
  ) {
    await this.access.assertMember(chatbotId, userId);
    const session = await this.sessions.ensure(chatbotId, userId);
    const pending = (session.metadata?.confirmations ?? {}) as Record<
      string,
      PendingConfirmation
    >;
    const card = pending[confirmationId];
    if (!card) {
      throw new NotFoundException(
        'That confirmation was already answered or has expired.',
      );
    }
    const result = accept
      ? await this.registry.write(chatbotId, card.field, card.after, {
          actor: ChangeActor.PERSON,
          origin: ChangeOrigin.COPILOT,
          userId,
          confirmed: true,
          reason: card.reason,
          copilotMessageId: card.messageId,
          version: null,
        })
      : null;

    const rest = { ...pending };
    delete rest[confirmationId];
    await this.sessions.patchMetadata(session.id, { confirmations: rest });
    await this.settleCard(card.messageId, confirmationId, accept, userId);

    return result
      ? {
          accepted: true,
          change: {
            eventId: result.event.id,
            field: result.field,
            label: result.label,
            before: result.before,
            after: result.after,
            version: result.version,
            staged: result.staged,
            costNote: result.costNote,
            tryIt: result.tryIt,
            summary: result.event.summary,
          },
        }
      : { accepted: false, change: null };
  }

  private async settleCard(
    messageId: string,
    confirmationId: string,
    accepted: boolean,
    userId: number,
  ) {
    const row = await this.messages.findOne({ where: { id: messageId } });
    if (!row?.metadata?.confirmations) return;
    const confirmations = (
      row.metadata.confirmations as Record<string, any>[]
    ).map((card) =>
      card.id === confirmationId
        ? {
            ...card,
            answer: accepted ? 'confirmed' : 'declined',
            answeredBy: userId,
            answeredAt: new Date().toISOString(),
          }
        : card,
    );
    await this.messages.checkpointMessage(messageId, {
      metadata: { ...row.metadata, confirmations },
    });
  }
}
