import {
  BadRequestException,
  Optional,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CheckReaderService } from '../check/check-reader.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull } from 'typeorm';
import { AssistantCopilotDecisionNote } from '../entity/assistant-copilot-decision-note.entity';
import { AssistantCopilotMessage } from '../entity/assistant-copilot-message.entity';
import { AssistantCopilotVisit } from '../entity/assistant-copilot-visit.entity';
import { DecisionNoteSource } from '../enum/assistant-copilot.enum';
import { ASSISTANT_COPILOT_LIMITS } from '../constants/assistant-copilot.constants';
import {
  AssistantCopilotMessageRepository,
  AssistantCopilotSessionRepository,
} from '../repository/assistant-copilot.repository';
import { AssistantCopilotAccessService } from './assistant-copilot-access.service';

/** A transcript row as the panel shows it. */
export interface CopilotMessageView {
  id: string;
  seq: number;
  role: string;
  content: string | null;
  /** Who wrote it (C1), kept after they leave the team. */
  author: string | null;
  createdBy: number | null;
  at: string;
  deleted: boolean;
  streaming: boolean;
  questions: Record<string, any>[];
  confirmations: Record<string, any>[];
  tryIts: Record<string, any>[];
  openSteps: Record<string, any>[];
  /** RX1 C6: fixed refusal lines and opened screens, each with its button. */
  refusals: Record<string, any>[];
  openScreens: Record<string, any>[];
  /** Good Bots phase 3: Heads-up cards from the mistakes checklist. */
  headsUps: Record<string, any>[];
  /** MESH4: model and cost cards (a test or compare is polled while it runs). */
  aiCards: Record<string, any>[];
  /** AF3: an answer's charts and tables, each with an Open link per bot it shows. */
  analyses: Record<string, any>[];
  /** AF3-R: posted by a report or a watch, not in answer to a message (SC-6's pill). */
  scheduled: boolean;
  /**
   * Check mode: the excerpts the copilot read, by label. `text` is null once the chat it came from
   * was deleted: the words live only in copilot_quotes, which goes with the chat.
   */
  quotes: { id: string; ref: string; text: string | null }[];
  changes: Record<string, any>[];
  receipt: Record<string, any> | null;
  error: { code: string; message: string } | null;
}

const NOTE_MAX = 600;

/**
 * The thread, decision notes and visits: everything about the copilot that is not a turn.
 */
@Injectable()
export class AssistantCopilotThreadService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly sessions: AssistantCopilotSessionRepository,
    private readonly messages: AssistantCopilotMessageRepository,
    private readonly access: AssistantCopilotAccessService,
    @Optional() private readonly check?: CheckReaderService,
  ) {}

  /**
   * The thread for the panel: the latest messages, and when this person last looked (private to
   * them). Opening it records the visit, except for staff on a grant, who leave no trace there.
   */
  async open(chatbotId: string, userId: number) {
    const reader = await this.access.assertReader(chatbotId, userId);
    const session = await this.sessions.ensure(chatbotId, userId);
    const rows = await this.messages.latest(
      session.id,
      ASSISTANT_COPILOT_LIMITS.thread,
      userId,
    );
    const visit = reader.viaGrant
      ? null
      : await this.recordVisit(chatbotId, userId);
    return {
      sessionId: session.id,
      chatbotId,
      readOnly: reader.viaGrant,
      isAuthor: reader.isAuthor,
      costLocked: session.costLocked,
      /** First time this person opened the copilot: show "Catch me up" (C1, C12). */
      firstVisit: visit ? !visit.previousVisitAt : false,
      lastVisitAt: visit?.previousVisitAt ?? null,
      messages: await this.withQuotes(rows.map(messageView)),
    };
  }

  /** Check mode: fills each quote's words from copilot_quotes, while its chat still has them. */
  private async withQuotes(
    views: CopilotMessageView[],
  ): Promise<CopilotMessageView[]> {
    const ids = views.flatMap((v) => v.quotes.map((q) => q.id));
    if (!ids.length || !this.check) return views;
    const words = await this.check.quotesFor(ids).catch(() => new Map());
    return views.map((v) =>
      v.quotes.length
        ? {
            ...v,
            quotes: v.quotes.map((q) => ({
              ...q,
              text: (words.get(q.id) as string | undefined) ?? null,
            })),
          }
        : v,
    );
  }

  /** Records a visit and returns the previous one. */
  async recordVisit(
    chatbotId: string,
    userId: number,
  ): Promise<{ previousVisitAt: Date | null }> {
    const rows: { previousVisitAt: Date | null }[] =
      await this.dataSource.query(
        `INSERT INTO assistant_copilot_visits ("chatbotId", "userId", "lastVisitAt", "previousVisitAt")
       VALUES ($1, $2, now(), NULL)
       ON CONFLICT ("chatbotId", "userId") DO UPDATE
         SET "previousVisitAt" = assistant_copilot_visits."lastVisitAt",
             "lastVisitAt" = now()
       RETURNING "previousVisitAt"`,
        [chatbotId, userId],
      );
    return { previousVisitAt: rows?.[0]?.previousVisitAt ?? null };
  }

  /** This person's own last visit (never anyone else's). */
  async lastVisit(chatbotId: string, userId: number): Promise<Date | null> {
    const row = await this.dataSource
      .getRepository(AssistantCopilotVisit)
      .findOne({ where: { chatbotId, userId } });
    return row?.previousVisitAt ?? null;
  }

  /** An Author deletes a message (C1). */
  async deleteMessage(chatbotId: string, messageId: string, userId: number) {
    const reader = await this.access.assertMember(chatbotId, userId);
    if (!reader.isAuthor) {
      throw new ForbiddenException(
        'Only an Author can delete copilot messages.',
      );
    }
    const session = await this.sessions.ensure(chatbotId, userId);
    // OX1 D7: only a message in this person's own thread (or a shared row from before D7).
    const message = await this.messages.findOne({
      where: [
        { id: messageId, sessionId: session.id, threadUserId: userId },
        { id: messageId, sessionId: session.id, threadUserId: IsNull() },
      ],
    });
    if (!message) throw new NotFoundException('That message was not found.');
    if (message.metadata?.streaming) {
      throw new BadRequestException('Wait for this reply to finish first.');
    }
    await this.messages.blankMessage(messageId, userId);
    return { deleted: true };
  }

  // ── decision notes (C8 data; the screen is P8) ──

  async listNotes(chatbotId: string, userId: number) {
    await this.access.assertReader(chatbotId, userId);
    return this.notes(chatbotId);
  }

  async notes(chatbotId: string): Promise<AssistantCopilotDecisionNote[]> {
    return this.dataSource.getRepository(AssistantCopilotDecisionNote).find({
      where: { chatbotId, deletedAt: IsNull() },
      order: { createdAt: 'ASC' },
    });
  }

  async addNote(
    chatbotId: string,
    userId: number,
    input: { text: string; reason?: string | null },
    source = DecisionNoteSource.PERSON,
  ): Promise<AssistantCopilotDecisionNote> {
    await this.access.assertMember(chatbotId, userId);
    const text = String(input.text ?? '').trim();
    if (!text)
      throw new BadRequestException('A decision note needs some text.');
    const repo = this.dataSource.getRepository(AssistantCopilotDecisionNote);
    return repo.save(
      repo.create({
        chatbotId,
        text: text.slice(0, NOTE_MAX),
        reason: input.reason
          ? String(input.reason).trim().slice(0, NOTE_MAX)
          : null,
        source,
        createdBy: userId,
        updatedBy: userId,
      }),
    );
  }

  async updateNote(
    chatbotId: string,
    noteId: string,
    userId: number,
    input: { text?: string; reason?: string | null },
  ) {
    await this.access.assertMember(chatbotId, userId);
    const repo = this.dataSource.getRepository(AssistantCopilotDecisionNote);
    const note = await repo.findOne({
      where: { id: noteId, chatbotId, deletedAt: IsNull() },
    });
    if (!note) throw new NotFoundException('That decision note was not found.');
    if (input.text !== undefined) {
      const text = String(input.text).trim();
      if (!text)
        throw new BadRequestException('A decision note needs some text.');
      note.text = text.slice(0, NOTE_MAX);
    }
    if (input.reason !== undefined) {
      note.reason = input.reason
        ? String(input.reason).trim().slice(0, NOTE_MAX)
        : null;
    }
    note.source = DecisionNoteSource.PERSON;
    note.updatedBy = userId;
    return repo.save(note);
  }

  async deleteNote(chatbotId: string, noteId: string, userId: number) {
    await this.access.assertMember(chatbotId, userId);
    const result = await this.dataSource
      .getRepository(AssistantCopilotDecisionNote)
      .update(
        { id: noteId, chatbotId, deletedAt: IsNull() },
        { deletedAt: new Date(), updatedBy: userId },
      );
    if (!result.affected)
      throw new NotFoundException('That decision note was not found.');
    return { deleted: true };
  }
}

export function messageView(row: AssistantCopilotMessage): CopilotMessageView {
  const meta = row.metadata ?? {};
  const deleted = Boolean(row.deletedAt);
  const list = (key: string) =>
    !deleted && Array.isArray(meta[key])
      ? (meta[key] as Record<string, any>[])
      : [];
  return {
    id: row.id,
    seq: row.seq,
    role: row.role,
    content: deleted ? null : (row.content ?? null),
    author: row.authorName ?? null,
    createdBy: row.createdBy ?? null,
    at: new Date(row.createdAt).toISOString(),
    deleted,
    streaming: Boolean(meta.streaming),
    questions: list('questions'),
    confirmations: list('confirmations'),
    tryIts: list('tryIts'),
    openSteps: list('openSteps'),
    refusals: list('refusals'),
    openScreens: list('openScreens'),
    headsUps: list('headsUps'),
    aiCards: list('aiCards'),
    analyses: list('analyses'),
    scheduled: Boolean(meta.scheduled),
    quotes: list('quotes')
      .filter((q) => typeof q?.id === 'string')
      .map((q) => ({ id: String(q.id), ref: String(q.ref ?? ''), text: null })),
    changes: list('changes'),
    receipt: !deleted && meta.receipt ? meta.receipt : null,
    error:
      !deleted && meta.errored && meta.errorMessage
        ? {
            code: String(meta.errorCode ?? 'error'),
            message: String(meta.errorMessage),
            // FX17 F4: why the gate refused (balance, a limit, ...), when it did.
            ...(typeof meta.errorWhy === 'string'
              ? { why: meta.errorWhy }
              : {}),
          }
        : null,
  };
}
