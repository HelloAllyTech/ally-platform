import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CONTEXT_DAYS } from './campaign.types';

/** The campaign message a reply may be about, as the agent's run is told it. */
export interface CampaignContext {
  name: string;
  text: string;
}

/** The longest text the run is given (ally-ai caps it at 600). */
const MAX_TEXT = 600;

/**
 * WA-C §3: when someone writes within 7 days of a campaign message from this assistant, the run
 * gets one line of context: the campaign's name and the text they received. The inbound handler
 * asks only for someone not opted out, and the engine drops it for a crisis or an upset message.
 */
@Injectable()
export class CampaignContextService {
  constructor(private readonly dataSource: DataSource) {}

  async forReply(
    chatbotId: string,
    waContactId: string,
    now = new Date(),
  ): Promise<CampaignContext | null> {
    const [row]: { name: string; body: string | null }[] =
      await this.dataSource.query(
        `SELECT k.name, m.body
           FROM wa_outbound_sends s
           JOIN wa_messages m ON m.id = s.wa_message_id
           JOIN wa_campaigns k ON k.id = s.campaign_id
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
    return {
      name: row.name.slice(0, 120),
      text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text,
    };
  }
}
