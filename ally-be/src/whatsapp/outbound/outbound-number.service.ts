import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { WaNumberCredentials } from '../type/whatsapp-provider.interface';
import { WhatsAppBusinessNumberService } from '../service/whatsapp-business-number.service';
import { ChatbotSettingsService } from 'src/chatbot/service/chatbot-settings.service';

/** An assistant's WhatsApp number, as outbound sends and templates need it. */
export interface OutboundNumber {
  /** `wa_business_numbers.id`; null for the env-configured platform number. */
  businessNumberId: string | null;
  /** The WhatsApp Business Account its templates belong to. */
  wabaId: string;
  creds: WaNumberCredentials;
  /** The connector's non-secret settings (`dailyLimit` lives here). */
  settings: Record<string, unknown>;
}

/**
 * WA-B: which WhatsApp number an assistant sends from. Its own connected number (a WhatsApp
 * connector on the assistant), else the platform number when the assistant is the platform's
 * default bot. Null when it has neither: nothing can be sent or synced.
 */
@Injectable()
export class OutboundNumberService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly numbers: WhatsAppBusinessNumberService,
    private readonly settings: ChatbotSettingsService,
  ) {}

  async forChatbot(chatbotId: string): Promise<OutboundNumber | null> {
    const rows: { id: string; waba_id: string; settings: unknown }[] =
      await this.dataSource.query(
        `SELECT n.id, n.waba_id, c.config AS settings
           FROM connectors c
           JOIN wa_business_numbers n ON n.connector_id = c.id AND n."deletedAt" IS NULL
          WHERE c.chatbot_id = $1 AND c.type = 'whatsapp' AND c."deletedAt" IS NULL
          ORDER BY n."createdAt" ASC
          LIMIT 1`,
        [chatbotId],
      );
    const row = rows[0];
    if (row) {
      const creds = await this.numbers.credentialsFor(row.id);
      if (!creds?.businessAccountId) return null;
      return {
        businessNumberId: row.id,
        wabaId: row.waba_id,
        creds,
        settings: (row.settings as Record<string, unknown>) ?? {},
      };
    }
    const { platformChatbotId } = await this.settings.get();
    if (platformChatbotId !== chatbotId) return null;
    const platform = this.numbers.platformNumber();
    if (!platform.creds.businessAccountId || !platform.creds.phoneNumberId)
      return null;
    return {
      businessNumberId: null,
      wabaId: platform.creds.businessAccountId,
      creds: platform.creds,
      settings: {},
    };
  }
}
