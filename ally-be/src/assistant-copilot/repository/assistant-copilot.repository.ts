import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, IsNull, Repository } from 'typeorm';
import { AssistantCopilotSession } from '../entity/assistant-copilot-session.entity';
import { AssistantCopilotMessage } from '../entity/assistant-copilot-message.entity';
import { AssistantCopilotRole } from '../enum/assistant-copilot.enum';

/** Rows out of `EntityManager.query()` for a RETURNING UPDATE ([rows, count] on Postgres). */
function returningRows<T>(result: any): T[] {
  return (Array.isArray(result?.[0]) ? result[0] : result) as T[];
}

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
}

@Injectable()
export class AssistantCopilotMessageRepository extends Repository<AssistantCopilotMessage> {
  constructor(private readonly dataSource: DataSource) {
    super(AssistantCopilotMessage, dataSource.createEntityManager());
  }

  listBySession(sessionId: string): Promise<AssistantCopilotMessage[]> {
    return this.find({ where: { sessionId }, order: { seq: 'ASC' } });
  }

  /** The latest rows, for the panel (oldest first). */
  async latest(
    sessionId: string,
    limit: number,
  ): Promise<AssistantCopilotMessage[]> {
    const rows = await this.find({
      where: { sessionId },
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
        repo.create({ sessionId, seq: Number(seq), ...message }),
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

  /** Close rows a turn left streaming (a restart, a closed tab). Run at the next turn's start. */
  async closeInterruptedMessages(sessionId: string): Promise<number> {
    const recent = await this.find({
      where: {
        sessionId,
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
