import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { KbBookService } from 'src/knowledge-base/book/kb-book.service';
import { ChatbotStatus } from 'src/chatbot/enum/chatbot.enum';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
} from '../enum/assistant-copilot.enum';
import {
  AssistantCopilotMessageRepository,
  AssistantCopilotSessionRepository,
} from '../repository/assistant-copilot.repository';
import { AssistantCopilotAccessService } from './assistant-copilot-access.service';
import { ConfigRegistryService } from './config-registry.service';
import { PendingConfirmation } from './assistant-copilot-tools.service';
import { configField } from '../config/config-fields';
import {
  AssistantCopilotBeforeAfterService,
  BeforeAfterView,
} from './assistant-copilot-before-after.service';
import { AssistantCopilotActionsService } from './assistant-copilot-actions.service';
import { headlineOf, withoutState } from '../history/change-sentence';
import { recipePatchBetween } from '../../llm/router/recipe/recipe-patch';

/** A knowledge card's line, in the History's words (its state is shown beside it). */
const passageWords = (kind: string, before: unknown, after: unknown) =>
  headlineOf({
    area: ChangeArea.KNOWLEDGE,
    field: `knowledge.${kind}`,
    before,
    after,
  }).text;

/**
 * The person's answer to a confirm card (C6). Confirming writes the change through the registry
 * as theirs (they clicked it), with the copilot as its origin; declining drops it. Either way the
 * card on the transcript row records the answer, so a reload shows it settled.
 */
/**
 * FX17 F3 (T16-1): what Approve writes. A recipe card writes only what it changed (its before to
 * its after) onto what is staged now, so a change made since the card was shown stays.
 */
export const approvedValue = (
  field: string,
  before: unknown,
  after: unknown,
): unknown => (field === 'recipe' ? recipePatchBetween(before, after) : after);

@Injectable()
export class AssistantCopilotConfirmService {
  constructor(
    private readonly access: AssistantCopilotAccessService,
    private readonly sessions: AssistantCopilotSessionRepository,
    private readonly messages: AssistantCopilotMessageRepository,
    private readonly registry: ConfigRegistryService,
    @Optional() private readonly book?: KbBookService,
    // OX1 §2: after Approve it tests itself. Optional for specs.
    @Optional()
    private readonly beforeAfter?: AssistantCopilotBeforeAfterService,
    // OX1 P1a: list, test-question and team cards. Optional for specs.
    @Optional() private readonly actions?: AssistantCopilotActionsService,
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
    // OX1 D7: a card belongs to the thread it was asked in; another person cannot answer it.
    if (card && card.requestedBy != null && card.requestedBy !== userId) {
      throw new NotFoundException(
        'That confirmation was already answered or has expired.',
      );
    }
    if (!card) {
      throw new NotFoundException(
        'That confirmation was already answered or has expired.',
      );
    }
    if (card.status) {
      // OX1 D8: the screen's own switch, at once (it is not a staged setting).
      const summary = accept
        ? await this.registry.setStatus(
            chatbotId,
            card.status === 'live' ? ChatbotStatus.LIVE : ChatbotStatus.PAUSED,
            userId,
          )
        : null;
      await this.sessions.dropConfirmation(session.id, confirmationId);
      await this.settleCard(card.messageId, confirmationId, accept, userId);
      return summary
        ? {
            accepted: true,
            change: {
              eventId: null,
              field: 'status',
              label: card.label,
              before: card.before,
              after: summary.status,
              version: null,
              staged: false,
              costNote: null,
              tryIt: false,
              summary: card.label,
            },
          }
        : { accepted: false, change: null };
    }
    if (card.action) {
      // OX1 P1a: run what the card showed through the screen's own service, as this person.
      if (accept && !this.actions) {
        throw new NotFoundException('That change is not available.');
      }
      const applied = accept
        ? await this.actions!.apply(chatbotId, card.action, userId)
        : null;
      await this.sessions.dropConfirmation(session.id, confirmationId);
      await this.settleCard(card.messageId, confirmationId, accept, userId);
      return applied
        ? {
            accepted: true,
            change: {
              eventId: null,
              field: card.field,
              label: card.label,
              before: card.before,
              after: card.after,
              version: null,
              staged: Boolean(applied.staged),
              costNote: null,
              tryIt: false,
              summary: applied.summary,
            },
          }
        : { accepted: false, change: null };
    }
    if (card.parts) {
      const answered = await this.answerBatch(chatbotId, card, accept, userId);
      await this.sessions.dropConfirmation(session.id, confirmationId);
      await this.settleCard(card.messageId, confirmationId, accept, userId);
      return answered.finish();
    }
    if (card.knowledge) {
      const change = accept
        ? await this.applyKnowledge(chatbotId, card, userId)
        : null;
      await this.sessions.dropConfirmation(session.id, confirmationId);
      await this.settleCard(card.messageId, confirmationId, accept, userId);
      return change
        ? { accepted: true, change }
        : { accepted: false, change: null };
    }
    // Good Bots phase 1: a card asked on a field that has since become part of a lever (who can
    // chat on WhatsApp, how people reach a person …) changes that part of the lever.
    const target = this.registry.leverWrite(
      card.field,
      approvedValue(card.field, card.before, card.after),
    );
    // OX1 §2: a change that shapes answers is tested: its questions are answered on the working
    // copy before it is written, and again after. The change is written whatever happens (K16).
    const testing =
      accept &&
      Boolean(this.beforeAfter) &&
      AssistantCopilotBeforeAfterService.tests(card.field);
    const testCard = {
      id: card.id,
      field: card.field,
      label: card.label,
      before: card.before,
      after: card.after,
      messageId: card.messageId,
    };
    const started = testing
      ? await this.beforeAfter!.before(chatbotId, testCard)
      : null;
    const result = accept
      ? await this.registry.write(chatbotId, target.field, target.value, {
          actor: ChangeActor.PERSON,
          origin: ChangeOrigin.COPILOT,
          userId,
          // The person's click on the card is the confirm (C6); the registry still applies the
          // owner rule for loosening safety.
          confirmedBy: 'confirm_card',
          reason: card.reason,
          copilotMessageId: card.messageId,
          version: null,
        })
      : null;

    await this.sessions.dropConfirmation(session.id, confirmationId);
    await this.settleCard(card.messageId, confirmationId, accept, userId);

    // After the card is settled, so the two never write the transcript row at once.
    let beforeAfter: BeforeAfterView | undefined;
    if (result && testing) {
      if (started) {
        beforeAfter = started.view;
        void this.beforeAfter!.after(chatbotId, started);
      } else {
        beforeAfter = await this.beforeAfter!.failed(chatbotId, testCard);
      }
    }

    return result
      ? {
          accepted: true,
          ...(beforeAfter ? { beforeAfter } : {}),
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
            // The History's words; the card shows live or waiting beside them.
            summary: withoutState(result.event.summary),
          },
        }
      : { accepted: false, change: null };
  }

  /**
   * Good Bots phase 2: a batch card's answer. Approve writes every part together through the
   * registry's `writeBatch` (each part with the full check order, all or nothing, one operation
   * so one Undo covers it). A refusal throws before anything is written and the card stays open.
   * The before/after test runs once for the card, over the parts that shape answers. `finish`
   * runs after the card is settled, so the test and the settle never write the row at once.
   */
  private async answerBatch(
    chatbotId: string,
    card: PendingConfirmation,
    accept: boolean,
    userId: number,
  ): Promise<{ finish: () => Promise<Record<string, unknown>> }> {
    if (!accept) {
      return { finish: async () => ({ accepted: false, change: null }) };
    }
    const parts = card.parts ?? [];
    const shaping = parts.filter((p) => configField(p.field)?.affectsAnswers);
    const testing = Boolean(this.beforeAfter) && shaping.length > 0;
    const testCard = {
      id: card.id,
      field: 'batch',
      label: card.label,
      before: Object.fromEntries(shaping.map((p) => [p.label, p.before])),
      after: Object.fromEntries(shaping.map((p) => [p.label, p.after])),
      messageId: card.messageId,
    };
    const started = testing
      ? await this.beforeAfter!.before(chatbotId, testCard)
      : null;
    const { operationId, results } = await this.registry.writeBatch(
      chatbotId,
      parts.map((p) => ({
        field: p.field,
        value: approvedValue(p.field, p.before, p.after),
      })),
      {
        actor: ChangeActor.PERSON,
        origin: ChangeOrigin.COPILOT,
        userId,
        confirmedBy: 'confirm_card',
        reason: card.reason,
        copilotMessageId: card.messageId,
        version: null,
      },
    );
    const staged = results.some((r) => r.staged);
    const costNotes = results
      .map((r) => r.costNote)
      .filter((note): note is string => Boolean(note));
    const change = {
      eventId: results[0].event.id,
      operationId,
      area: 'setting',
      field: 'batch',
      label: card.label,
      before: null,
      after: null,
      parts: results.map((r) => ({
        field: r.field,
        label: r.label,
        before: r.before,
        after: r.after,
        staged: r.staged,
      })),
      version: '',
      staged,
      costNote: costNotes.length ? costNotes.join(' ') : null,
      tryIt: results.some((r) => r.tryIt),
      // COPY: needs approval
      summary: `${card.label}: ${results.length} ${
        results.length === 1 ? 'change' : 'changes'
      }${staged ? ', waiting to go live' : ''}`,
    };
    return {
      finish: async () => {
        let beforeAfter: BeforeAfterView | undefined;
        if (testing) {
          if (started) {
            beforeAfter = started.view;
            void this.beforeAfter!.after(chatbotId, started);
          } else {
            beforeAfter = await this.beforeAfter!.failed(chatbotId, testCard);
          }
        }
        return {
          accepted: true,
          ...(beforeAfter ? { beforeAfter } : {}),
          change,
        };
      },
    };
  }

  /** OX1 §2: a card's before/after, read from the person's own thread (D7). Null until it runs. */
  async beforeAfterOf(
    chatbotId: string,
    messageId: string,
    confirmationId: string,
    userId: number,
  ): Promise<{ beforeAfter: BeforeAfterView | null }> {
    await this.access.assertMember(chatbotId, userId);
    const session = await this.sessions.ensure(chatbotId, userId);
    const row = await this.messages.findOne({ where: { id: messageId } });
    if (!row || row.sessionId !== session.id) {
      throw new NotFoundException('That change was not found.');
    }
    const card = (
      (row.metadata?.confirmations as Record<string, any>[]) ?? []
    ).find((item) => item.id === confirmationId);
    if (!card) throw new NotFoundException('That change was not found.');
    return { beforeAfter: (card.beforeAfter as BeforeAfterView) ?? null };
  }

  /**
   * A confirmed knowledge card (K10): run exactly what the card showed, through the book service,
   * as one operation (one Undo for the whole card). The person confirmed it; the copilot proposed
   * it, so the History says it came from the copilot.
   */
  private async applyKnowledge(
    chatbotId: string,
    card: PendingConfirmation,
    userId: number,
  ) {
    if (!this.book) {
      throw new NotFoundException('The knowledge book is not available.');
    }
    const op = card.knowledge!;
    const operationId = randomUUID();
    const options = {
      origin: ChangeOrigin.COPILOT as const,
      operationId,
      copilotMessageId: card.messageId,
    };
    let summary = card.label;
    let waitingForCredits = false;
    let waiting = false;
    if (op.op === 'add') {
      // Good Bots phase 2: on a live good bot an approved passage waits for Apply like every other
      // change (the registry decides); before go-live it is live at once with an Undo.
      const result = await this.registry.addPassage(
        chatbotId,
        userId,
        { text: op.text ?? '', chapterId: op.chapterId ?? null },
        options,
      );
      waitingForCredits = Boolean(result.waitingForCredits);
      waiting = result.waiting;
      summary = passageWords('chunk_added', null, { text: op.text ?? '' });
    } else if (op.op === 'move' && op.passageIds?.[0]) {
      const result = await this.book.moveChunk(
        chatbotId,
        userId,
        op.passageIds[0],
        op.chapterId ?? '',
        options,
      );
      waitingForCredits = Boolean(result.waitingForCredits);
      summary = card.label;
    } else if (op.op === 'edit' && op.passageIds?.[0]) {
      await this.book.editChunk(
        chatbotId,
        userId,
        op.passageIds[0],
        { text: op.text ?? '' },
        options,
      );
      summary = passageWords(
        'chunk_edited',
        typeof card.before === 'string' ? { text: card.before } : null,
        { text: op.text ?? '' },
      );
    } else if (op.op === 'delete') {
      for (const id of op.passageIds ?? []) {
        await this.book.deleteChunk(chatbotId, userId, id, options);
      }
      const n = op.passageIds?.length ?? 0;
      summary = n === 1 ? 'Deleted a passage' : `Deleted ${n} passages`;
    } else if (op.op === 'archive' && op.sourceId) {
      await this.book.archive(chatbotId, userId, op.sourceId, options);
      summary = 'Archived a source';
    }
    return {
      eventId: operationId,
      operationId,
      area: 'knowledge',
      field: 'knowledge',
      label: card.label,
      before: card.before,
      after: card.after,
      version: '',
      staged: waiting,
      costNote: null,
      // An archive is not undone from here (it is restored from the Sources list).
      undoable: op.op !== 'archive',
      tryIt: true,
      summary,
      waitingForCredits,
    };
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
