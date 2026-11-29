import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { KbChangeEvent, KbChangeKind } from '../entity/kb-change-event.entity';

export interface KbChangeInput {
  chatbotId: string;
  userId: number | null;
  kind: KbChangeKind;
  summary: string;
  subject?: Record<string, unknown>;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

/**
 * One change-log entry per knowledge operation (assistant book P2). The knowledge half of the
 * History; P4 unifies it with settings changes. Recording never fails the operation it records.
 */
@Injectable()
export class KbChangeLogService {
  private readonly logger = LoggerService.getInstance(KbChangeLogService.name);

  constructor(private readonly dataSource: DataSource) {}

  async record(input: KbChangeInput): Promise<void> {
    try {
      const repo = this.dataSource.getRepository(KbChangeEvent);
      await repo.save(
        repo.create({
          chatbotId: input.chatbotId,
          userId: input.userId,
          kind: input.kind,
          summary: input.summary.slice(0, 500),
          subject: input.subject ?? {},
          before: input.before ?? null,
          after: input.after ?? null,
        }),
      );
    } catch (error) {
      this.logger.warn(
        `Could not record knowledge change ${input.kind} on ${input.chatbotId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  async list(chatbotId: string, limit = 100): Promise<KbChangeEvent[]> {
    return this.dataSource.getRepository(KbChangeEvent).find({
      where: { chatbotId },
      order: { createdAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), 500),
    });
  }
}
