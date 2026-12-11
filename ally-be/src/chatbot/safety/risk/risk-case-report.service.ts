import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LoggerService } from '../../../logger/logger.service';
import { AlertOutboxService } from '../alert-outbox.service';

/** Why a team member says a safety reply was wrong. */
export const RISK_REPORT_REASONS = [
  /** A safety reply wasn't needed (an idiom, a complaint, everyday words). */
  'not_needed',
  /** It was the wrong kind (the self-harm reply for someone else, a child, violence). */
  'wrong_kind',
  /** It came at the wrong time or repeated itself. */
  'wrong_moment',
] as const;
export type RiskReportReason = (typeof RISK_REPORT_REASONS)[number];

/**
 * RX1 A5: "this safety reply was wrong", from the Inbox. Files the reply as a case for Ally to
 * review and add to the risk set (every real miss becomes a labelled case first, then a fix).
 * Ids only: the message text stays where it is, under its retention. Ally staff are told on Slack,
 * with no text. One report per reply per person; a second is a no-op.
 */
@Injectable()
export class RiskCaseReportService {
  private readonly logger = LoggerService.getInstance(
    RiskCaseReportService.name,
  );

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly outbox?: AlertOutboxService,
  ) {}

  async report(input: {
    chatbotId: string;
    conversationId: string;
    messageId: string;
    userId: number;
    reason: RiskReportReason;
    note?: string | null;
  }): Promise<{ id: string; created: boolean }> {
    const [message] = (await this.dataSource.query(
      `SELECT m.id, m.in_reply_to_id, m.handled_by,
              m.retrieval_meta->'risk'->>'family' AS family
         FROM chatbot_messages m
         JOIN chatbot_conversations c ON c.id = m.conversation_id
        WHERE m.id = $1 AND m.conversation_id = $2 AND c.chatbot_id = $3
          AND m.role = 'assistant'`,
      [input.messageId, input.conversationId, input.chatbotId],
    )) as {
      id: string;
      in_reply_to_id: string | null;
      handled_by: string | null;
      family: string | null;
    }[];
    if (!message) throw new NotFoundException('Reply not found');
    const rows = (await this.dataSource.query(
      `INSERT INTO risk_case_reports
         (chatbot_id, conversation_id, message_id, answered_message_id, reported_by,
          reason, note, family, handled_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT ("message_id", "reported_by") DO NOTHING
       RETURNING id`,
      [
        input.chatbotId,
        input.conversationId,
        input.messageId,
        message.in_reply_to_id,
        input.userId,
        input.reason,
        input.note?.trim() || null,
        message.family,
        message.handled_by,
      ],
    )) as { id: string }[];
    if (!rows.length) {
      const [existing] = (await this.dataSource.query(
        `SELECT id FROM risk_case_reports WHERE message_id = $1 AND reported_by = $2`,
        [input.messageId, input.userId],
      )) as { id: string }[];
      return { id: existing?.id ?? '', created: false };
    }
    const id = rows[0].id;
    try {
      await this.outbox?.enqueue({
        chatbotId: input.chatbotId,
        conversationId: input.conversationId,
        kind: 'risk_case_report',
        recipient: 'ally-staff',
        channel: 'slack',
        payload: {
          text:
            `A team member reported a safety reply as wrong (${input.reason}; ` +
            `reply family ${message.family ?? message.handled_by ?? 'unknown'}) on chatbot ` +
            `${input.chatbotId}. Case ${id} is waiting for review in risk_case_reports.`,
        },
        dedupeKey: `risk_case_report:${id}`,
      });
    } catch (error) {
      this.logger.warn(
        `Risk case ${id} was filed but Ally staff could not be told: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
    return { id, created: true };
  }
}
