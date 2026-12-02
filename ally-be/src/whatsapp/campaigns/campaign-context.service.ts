import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { assistantZone } from 'src/chatbot/agent-tools/list-tools';
import { dateText } from '../outbound/uses/when-text';
import { CONTEXT_DAYS } from './campaign.types';

/**
 * The campaign message a reply may be about, as the agent's run is told it: the day it was sent
 * and the filled-in text the person received. Never the campaign's name, which only the owner sees.
 */
export interface CampaignContext {
  /** The day it was sent, on the assistant's clock ("Tue 1 Dec"). */
  sentOn: string;
  text: string;
}

/** The longest text the run is given (ally-ai caps it at 600). */
const MAX_TEXT = 600;

/**
 * WA-C §3: when someone writes within 7 days of a campaign message from this assistant, the run
 * gets one line of context: when it was sent and what it said. The inbound handler asks only for
 * someone not opted out, and the engine drops it for a crisis or an upset message.
 */
@Injectable()
export class CampaignContextService {
  constructor(private readonly dataSource: DataSource) {}

  async forReply(
    chatbotId: string,
    waContactId: string,
    now = new Date(),
  ): Promise<CampaignContext | null> {
    const [row]: {
      body: string | null;
      sent_at: Date;
      settings: Record<string, unknown> | null;
    }[] = await this.dataSource.query(
      `SELECT m.body, s.sent_at, b.settings
         FROM wa_outbound_sends s
         JOIN wa_messages m ON m.id = s.wa_message_id
         JOIN chatbots b ON b.id = s.chatbot_id
        WHERE s.chatbot_id = $1 AND m.contact_id = $2
          AND s.purpose = 'campaign' AND s.status = 'sent'
          AND s.sent_at > $3 AND s.sent_at <= $4
        ORDER BY s.sent_at DESC
        LIMIT 1`,
      [
        chatbotId,
        waContactId,
        new Date(now.getTime() - CONTEXT_DAYS * 24 * 3600_000),
        now,
      ],
    );
    const text = (row?.body ?? '').replace(/\s+/g, ' ').trim();
    if (!row || !text) return null;
    const zone = assistantZone(
      (row.settings ?? {}) as Parameters<typeof assistantZone>[0],
    );
    return {
      sentOn: dateText(new Date(row.sent_at), zone, 'en'),
      text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text,
    };
  }
}
