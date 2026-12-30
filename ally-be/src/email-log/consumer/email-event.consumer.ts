import { Message } from '@aws-sdk/client-sqs';
import { Injectable } from '@nestjs/common';
import { SqsListener } from 'src/aws/decorators/sqs-listener.decorator';
import { EmailLogService } from '../service/email-log.service';
import { parseSesEvent } from '../util/ses-event.util';

/**
 * Drains the email delivery events (SES → SNS → SQS). Without the queue URL the
 * poller skips this handler, and emails simply stay at "sent".
 * Setup: docs/email-delivery-tracking.md.
 */
@Injectable()
export class EmailEventConsumer {
  constructor(private readonly emailLogs: EmailLogService) {}

  @SqsListener(process.env.SQS_EMAIL_EVENTS_QUEUE_URL!)
  async handleEmailEvent(message: Message): Promise<void> {
    const event = message.Body ? parseSesEvent(message.Body) : null;
    // Returning deletes the message: one we can't read now never becomes readable.
    if (event) await this.emailLogs.applyEvent(event);
  }
}
