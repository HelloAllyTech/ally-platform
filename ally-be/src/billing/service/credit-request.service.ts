import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SESService } from 'src/aws/service/ses.service';
import { TokenUser } from 'src/auth/type/auth.types';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import { User } from 'src/user/entity/user.entity';
import { CREDIT_REQUEST_MESSAGES } from '../constants/credit-request.constants';
import {
  CreditRequestDto,
  CreditRequestReceivedDto,
} from '../dto/credit-request.dto';

/** One line: no line breaks or control characters, which have no place in a subject. */
const oneLine = (value: string): string =>
  value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();

/**
 * A signed-in builder asks Ally for credits; a person at Ally reads the email. Stores nothing: one
 * email to the address(es) in CREDIT_REQUEST_NOTIFY_EMAIL (else ACCOUNT_REQUEST_NOTIFY_EMAIL), with
 * the builder as Reply-To. With no address set, or a failed send, the builder is told it did not
 * go (503) rather than that it did.
 */
@Injectable()
export class CreditRequestService {
  private readonly logger = LoggerService.getInstance(
    CreditRequestService.name,
  );

  constructor(
    private readonly config: AppConfigService,
    private readonly ses: SESService,
    private readonly dataSource: DataSource,
  ) {}

  async submit(
    caller: TokenUser,
    dto: CreditRequestDto,
  ): Promise<CreditRequestReceivedDto> {
    const recipients = this.config.creditRequest.notifyEmails;
    if (recipients.length === 0) {
      this.logger.error(
        'Credit request not sent: CREDIT_REQUEST_NOTIFY_EMAIL is not set',
      );
      throw new ServiceUnavailableException(CREDIT_REQUEST_MESSAGES.NOT_SENT);
    }

    const user = await this.dataSource
      .getRepository(User)
      .findOne({ where: { id: caller.id } });
    const email = user?.email?.trim() || undefined;
    const name = user?.name?.trim() || caller.username;

    const sent = await this.ses.sendEmail({
      from: this.config.email.sourceEmail,
      to: recipients,
      replyTo: email ? [email] : undefined,
      subject: oneLine(`Good Bots credit request: ${name}`).slice(0, 200),
      body: [
        'Someone asked for more Good Bots credits.',
        '',
        `Name: ${name}`,
        `Email: ${email ?? '(not on file)'}`,
        `Tenant: ${caller.tenantId}`,
        '',
        'What they asked for:',
        dto.message,
        '',
        `Received: ${new Date().toISOString()}`,
        'Reply to this email to answer them directly.',
        '',
      ].join('\n'),
      purpose: 'credit_request',
      maskRecipientsInLog: true,
    });
    if (sent === false) {
      throw new ServiceUnavailableException(CREDIT_REQUEST_MESSAGES.NOT_SENT);
    }
    return { received: true };
  }
}
