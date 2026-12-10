import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from '../../logger/logger.service';
import { ageCheckRecordOf, type AgeCheckRecord } from './age-check';

/**
 * Good Bots phase 5: where a contact is in a good bot's age check, kept on their contact row
 * (`chatbot_contacts.age_check`): when they were asked, and the first age they gave, which stands.
 * WhatsApp keeps it per number and the chat page per browser, because each is its own contact.
 *
 * A read failure is null (the engine then reads the conversation instead) and a write failure is
 * logged: neither stops the reply. The age a person gave is never logged.
 */
@Injectable()
export class AgeCheckService {
  private readonly logger = LoggerService.getInstance(AgeCheckService.name);

  constructor(private readonly dataSource: DataSource) {}

  async read(
    chatbotId: string,
    contactId: string,
  ): Promise<AgeCheckRecord | null> {
    try {
      const rows: { age_check: unknown }[] = await this.dataSource.query(
        `SELECT age_check FROM chatbot_contacts WHERE id = $1 AND chatbot_id = $2`,
        [contactId, chatbotId],
      );
      return ageCheckRecordOf(rows[0]?.age_check);
    } catch (error) {
      this.logger.warn(
        `Chatbot ${chatbotId}: could not read a contact's age check; the conversation decides: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return null;
    }
  }

  /**
   * Keep where they are. Never over an age already kept: the first answer stands, even against a
   * second message answered at the same moment.
   */
  async record(
    chatbotId: string,
    contactId: string,
    record: AgeCheckRecord,
  ): Promise<void> {
    try {
      await this.dataSource.query(
        `UPDATE chatbot_contacts SET age_check = $3::jsonb, "updatedAt" = now()
          WHERE id = $1 AND chatbot_id = $2
            AND (age_check IS NULL OR NOT (age_check ? 'age'))`,
        [contactId, chatbotId, JSON.stringify(record)],
      );
    } catch (error) {
      this.logger.warn(
        `Chatbot ${chatbotId}: could not keep a contact's age check: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }
}
