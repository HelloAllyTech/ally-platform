import { Injectable } from '@nestjs/common';
import { SESService } from 'src/aws/service/ses.service';
import { AppConfigService } from 'src/config/config.service';

/** The one email the Hub sends (chunk 07): Needs you, once a day. Fakeable in tests. */
export interface HubMailerPort {
  send(input: { to: string; subject: string; body: string }): Promise<boolean>;
  /** Where Needs you lives, for the email's link. */
  needsYouUrl(): string;
}

export const HUB_MAILER = Symbol('HUB_MAILER');

@Injectable()
export class SesHubMailer implements HubMailerPort {
  constructor(
    private readonly ses: SESService,
    private readonly config: AppConfigService,
  ) {}

  send(input: { to: string; subject: string; body: string }) {
    return this.ses.sendEmail({
      from: this.config.email.sourceEmail,
      to: input.to,
      subject: input.subject,
      body: input.body,
      alertOnFailure: false,
      purpose: 'product_hub_needs_you',
      maskRecipientsInLog: true,
    });
  }

  needsYouUrl(): string {
    return `${this.config.adminBaseUrl.replace(/\/+$/, '')}/product-hub/needs-you`;
  }
}
