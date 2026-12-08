import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { SESService } from 'src/aws/service/ses.service';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import { RedisService } from 'src/redis/service/redis.service';
import {
  ACCOUNT_REQUEST,
  ACCOUNT_REQUEST_MESSAGES,
} from '../constants/account-request.constants';
import {
  AccountRequestDto,
  AccountRequestReceivedDto,
} from '../dto/account-request.dto';

/** One line: no line breaks or control characters, which have no place in a subject. */
const oneLine = (value: string): string =>
  value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();

const orNone = (value: string | undefined): string =>
  value && value.trim() ? value.trim() : '(not given)';

/**
 * A signed-out visitor asks for a Good Bots account; a person at Ally reads the email.
 *
 * Sign-in to Good Bots is invite-only, so this form is the way in. It stores nothing: the request
 * is one email to the address(es) in ACCOUNT_REQUEST_NOTIFY_EMAIL, with the requester as Reply-To
 * so the answer is one click. When no address is set, or the send fails, the visitor is told it
 * did not go (503) rather than that it did, so they can try again or write to Ally.
 */
@Injectable()
export class AccountRequestService {
  private readonly logger = LoggerService.getInstance(
    AccountRequestService.name,
  );

  constructor(
    private readonly config: AppConfigService,
    private readonly ses: SESService,
    private readonly cache: RedisService,
  ) {}

  async submit(dto: AccountRequestDto): Promise<AccountRequestReceivedDto> {
    // A person never fills the honeypot. Answer as if it worked, so a bot learns nothing.
    if (dto.nickname && dto.nickname.trim()) {
      this.logger.info('Account request ignored: honeypot filled');
      return { received: true };
    }

    const recipients = this.config.accountRequest.notifyEmails;
    if (recipients.length === 0) {
      this.logger.error(
        'Account request not sent: ACCOUNT_REQUEST_NOTIFY_EMAIL is not set',
      );
      throw new ServiceUnavailableException(ACCOUNT_REQUEST_MESSAGES.NOT_SENT);
    }

    // The same person pressing Submit again is told it arrived, and not mailed again.
    const key = `account_request:${dto.email.trim().toLowerCase()}`;
    const { count } = await this.cache.incrWithExpiry(
      key,
      ACCOUNT_REQUEST.PER_EMAIL.WINDOW_SECONDS,
    );
    if (count > ACCOUNT_REQUEST.PER_EMAIL.LIMIT) {
      this.logger.info('Account request already received: not mailed again');
      return { received: true };
    }

    await this.ses.sendEmail({
      from: this.config.email.sourceEmail,
      to: recipients,
      replyTo: [dto.email.trim()],
      subject: oneLine(
        `Good Bots account request: ${dto.name} (${dto.organisation})`,
      ).slice(0, 200),
      body: this.body(dto),
      purpose: 'account_request',
      maskRecipientsInLog: true,
    });
    return { received: true };
  }

  private body(dto: AccountRequestDto): string {
    return [
      'Someone asked for an Ally Good Bots account.',
      '',
      `Name: ${dto.name}`,
      `Job title: ${dto.jobTitle}`,
      `Organisation: ${dto.organisation}`,
      `Email: ${dto.email}`,
      `Website: ${orNone(dto.website)}`,
      `Phone or WhatsApp: ${orNone(dto.phone)}`,
      `Looking at: ${orNone(dto.interest)}`,
      '',
      'What they would like their good bot to do:',
      orNone(dto.about),
      '',
      `Received: ${new Date().toISOString()}`,
      'Reply to this email to answer them directly.',
      '',
    ].join('\n');
  }
}
