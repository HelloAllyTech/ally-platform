import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, IsNull, Repository } from 'typeorm';
import { AssistantCopilotSession } from '../entity/assistant-copilot-session.entity';
import { AssistantCopilotMessage } from '../entity/assistant-copilot-message.entity';
import { AssistantCopilotRole } from '../enum/assistant-copilot.enum';

/** Rows out of `EntityManager.query()` for a RETURNING UPDATE ([rows, count] on Postgres). */
function returningRows<T>(result: any): T[] {
  return (Array.isArray(result?.[0]) ? result[0] : result) as T[];
}

/** AF3-M: the analysis receipts a bot's thread keeps for the action log. */
export const ANALYSIS_RECEIPTS_KEPT = 50;

@Injectable()
export class AssistantCopilotSessionRepository extends Repository<AssistantCopilotSession> {
  constructor(private readonly dataSource: DataSource) {
    super(AssistantCopilotSession, dataSource.createEntityManager());
  }

  /** The assistant's one thread, created on first use. Safe under a race (unique chatbotId). */
  async ensure(
    chatbotId: string,
    userId: number | null,
  ): Promise<AssistantCopilotSession> {
    await this.dataSource.query(
      `INSERT INTO assistant_copilot_sessions ("chatbotId", "createdBy")
       VALUES ($1, $2) ON CONFLICT ("chatbotId") DO NOTHING`,
      [chatbotId, userId],
    );
    const session = await this.findOne({ where: { chatbotId } });
    if (!session) throw new NotFoundException('Copilot thread not found.');
    return session;
  }

  /** Merge keys into the session's metadata without a read-modify-write race. */
  async patchMetadata(id: string, patch: Record<string, unknown>) {
    await this.dataSource.query(
      `UPDATE assistant_copilot_sessions
          SET metadata = metadata || $2::jsonb, "updatedAt" = now()
        WHERE id = $1`,
      [id, JSON.stringify(patch)],
    );
  }

  /**
   * AF3-M: keep one analysis's receipt with the bot's thread, newest first, the last
   * `ANALYSIS_RECEIPTS_KEPT` only, in a single statement (no read-modify-write).
   */
  async keepAnalysisReceipt(id: string, receipt: Record<string, unknown>) {
    await this.dataSource.query(
      `UPDATE assistant_copilot_sessions
          SET metadata = jsonb_set(metadata, '{analysisReceipts}', (
                SELECT COALESCE(jsonb_agg(x ORDER BY n), '[]'::jsonb)
                  FROM jsonb_array_elements(
                         jsonb_build_array($2::jsonb)
                         || COALESCE(metadata->'analysisReceipts', '[]'::jsonb)
                       ) WITH ORDINALITY AS t(x, n)
                 WHERE n <= $3)),
              "updatedAt" = now()
        WHERE id = $1`,
      [id, JSON.stringify(receipt), ANALYSIS_RECEIPTS_KEPT],
    );
  }

  /**
   * Add one waiting card, or take one away, in a single statement. Reading the whole map and
   * writing it back lost a card made while another was being answered (FX15 F8, donors at 1024).
   */
  async keepConfirmation(id: string, card: { id: string }) {
    await this.dataSource.query(
      `UPDATE assistant_copilot_sessions
          SET metadata = jsonb_set(metadata, '{confirmations}',
                COALESCE(metadata->'confirmations', '{}'::jsonb) || jsonb_build_object($2::text, $3::jsonb)),
              "updatedAt" = now()
        WHERE id = $1`,
      [id, card.id, JSON.stringify(card)],
    );
  }

  async dropConfirmation(id: string, confirmationId: string) {
    await this.dataSource.query(
      `UPDATE assistant_copilot_sessions
          SET metadata = jsonb_set(metadata, '{confirmations}',
                COALESCE(metadata->'confirmations', '{}'::jsonb) - $2::text),
              "updatedAt" = now()
        WHERE id = $1`,
      [id, confirmationId],
    );
  }
}

@Injectable()
export class AssistantCopilotMessageRepository extends Repository<AssistantCopilotMessage> {
  constructor(private readonly dataSource: DataSource) {
    super(AssistantCopilotMessage, dataSource.createEntityManager());
  }

  /** OX1 D7: one person's thread (their rows, and rows from before D7 with no writer). */
  listBySession(
    sessionId: string,
    threadUserId: number,
  ): Promise<AssistantCopilotMessage[]> {
    return this.find({
      where: threadWhere(sessionId, threadUserId),
      order: { seq: 'ASC' },
    });
  }

  /** The latest rows of one person's thread, for the panel (oldest first). */
  async latest(
    sessionId: string,
    limit: number,
    threadUserId: number,
  ): Promise<AssistantCopilotMessage[]> {
    const rows = await this.find({
      where: threadWhere(sessionId, threadUserId),
      order: { seq: 'DESC' },
      take: limit,
    });
    return rows.reverse();
  }

  /**
   * Append with a gapless per-session seq, allocated by an atomic UPDATE … RETURNING on the
   * session in the same transaction as the insert. Two teammates sending at once queue one after
   * the other on the turn lock; this keeps their rows ordered even so.
   */
  async appendMessage(
    sessionId: string,
    message: {
      role: AssistantCopilotRole;
      content?: string | null;
      toolCalls?: Record<string, any>[] | null;
      toolResults?: Record<string, any>[] | null;
      metadata?: Record<string, any> | null;
      createdBy?: number | null;
      authorName?: string | null;
      /** OX1 D7: whose thread; defaults to the writer. */
      threadUserId?: number | null;
    },
  ): Promise<AssistantCopilotMessage> {
    return this.dataSource.transaction(async (em) => {
      const rows = returningRows<{ lastMessageSeq: number }>(
        await em.query(
          `UPDATE assistant_copilot_sessions
              SET "lastMessageSeq" = "lastMessageSeq" + 1, "updatedAt" = now()
            WHERE id = $1
            RETURNING "lastMessageSeq"`,
          [sessionId],
        ),
      );
      const seq = rows?.[0]?.lastMessageSeq;
      if (seq === undefined) {
        throw new NotFoundException(`Copilot thread not found: ${sessionId}`);
      }
      const repo = em.getRepository(AssistantCopilotMessage);
      return repo.save(
        repo.create({
          sessionId,
          seq: Number(seq),
          ...message,
          threadUserId: message.threadUserId ?? message.createdBy ?? null,
        }),
      );
    });
  }

  async checkpointMessage(
    messageId: string,
    patch: Partial<
      Pick<
        AssistantCopilotMessage,
        'content' | 'toolCalls' | 'toolResults' | 'metadata'
      >
    >,
  ): Promise<void> {
    await this.update(messageId, patch);
  }

  /**
   * S-199: marks one card on a message answered, so the thread read after a reload shows it settled
   * and not with a live Confirm (whose second press finds no card and fails).
   */
  async settleCard(
    messageId: string,
    confirmationId: string,
    answer: 'confirmed' | 'declined' | 'not_made',
    userId: number,
  ): Promise<void> {
    if (!messageId) return;
    const row = await this.findOne({ where: { id: messageId } });
    const cards = row?.metadata?.confirmations as
      | Record<string, unknown>[]
      | undefined;
    if (!Array.isArray(cards) || !cards.some((c) => c?.id === confirmationId))
      return;
    const confirmations = cards.map((card) =>
      card.id === confirmationId
        ? {
            ...card,
            answer,
            answeredBy: userId,
            answeredAt: new Date().toISOString(),
          }
        : card,
    );
    await this.update(messageId, {
      metadata: { ...row!.metadata, confirmations },
    });
  }

  /** Close rows a turn left streaming (a restart, a closed tab). Run at the next turn's start. */
  async closeInterruptedMessages(
    sessionId: string,
    threadUserId: number,
  ): Promise<number> {
    // OX1 D7: only this person's thread, so a teammate's turn that is still streaming is left alone.
    const recent = await this.find({
      where: {
        sessionId,
        threadUserId,
        role: AssistantCopilotRole.ASSISTANT,
        deletedAt: IsNull(),
      },
      order: { seq: 'DESC' },
      take: 4,
    });
    let closed = 0;
    for (const message of recent) {
      if (!message.metadata?.streaming) continue;
      await this.checkpointMessage(message.id, {
        metadata: {
          ...message.metadata,
          streaming: false,
          interrupted: true,
          stopReason: message.metadata.stopReason ?? 'interrupted',
        },
      });
      closed += 1;
    }
    return closed;
  }

  /** An Author's delete: the text and tool traffic go, the row stays (gapless seq). */
  async blankMessage(messageId: string, userId: number): Promise<void> {
    await this.update(messageId, {
      content: null,
      toolCalls: null,
      toolResults: null,
      metadata: { deleted: true } as Record<string, any>,
      deletedAt: new Date(),
      deletedBy: userId,
    });
  }
}

/** OX1 D7: a person's rows plus the shared rows from before per-person threads. */
function threadWhere(sessionId: string, threadUserId: number) {
  return [
    { sessionId, threadUserId },
    { sessionId, threadUserId: IsNull() },
  ];
}
