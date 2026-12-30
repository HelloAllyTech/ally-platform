import { TIME } from 'src/common/constants/time.constants';

/**
 * What happened to one email, for one recipient.
 *
 * `SENT` means only that the provider took it from us. `DELIVERED` means the
 * recipient's mail server accepted it, which still allows for a spam folder or
 * a quarantine: no provider can see further than that.
 */
export enum EmailStatus {
  SENT = 'sent',
  DELAYED = 'delayed',
  DELIVERED = 'delivered',
  /** The provider refused our request: the email never left Ally. */
  FAILED = 'failed',
  /** The provider took it, then refused to send it (a virus, for example). */
  REJECTED = 'rejected',
  BOUNCED = 'bounced',
  /** The recipient marked it as spam. */
  COMPLAINED = 'complained',
}

/**
 * Events arrive more than once and in any order, so a status only ever moves
 * up this ladder: a late "delayed" never hides a "delivered". Bounced is above
 * delivered because a mail server can accept an email and return it later.
 */
export const EMAIL_STATUS_RANK: Record<EmailStatus, number> = {
  [EmailStatus.SENT]: 1,
  [EmailStatus.DELAYED]: 2,
  [EmailStatus.DELIVERED]: 3,
  [EmailStatus.FAILED]: 4,
  [EmailStatus.REJECTED]: 4,
  [EmailStatus.BOUNCED]: 5,
  [EmailStatus.COMPLAINED]: 6,
};

/** Why an email did not arrive, in terms the admin screen can explain. */
export enum EmailReasonCode {
  ADDRESS_NOT_FOUND = 'address_not_found',
  BLOCKED = 'blocked',
  SUPPRESSED = 'suppressed',
  MAILBOX_FULL = 'mailbox_full',
  TOO_LARGE = 'too_large',
  CONTENT_REJECTED = 'content_rejected',
  TEMPORARY = 'temporary',
}

/** Rows older than this are deleted daily: they hold people's addresses. */
export const EMAIL_LOG_RETENTION_DAYS = 90;

/**
 * An event can beat the row it belongs to. Within this window the message goes
 * back to the queue; after it, the email was never logged and it is dropped.
 */
export const UNMATCHED_EVENT_RETRY_MS = 10 * TIME.MINUTE_IN_MS;

/**
 * Plain names for the `purpose` each sender passes to `SESService.sendEmail`.
 * A purpose missing here still shows, under its own text.
 */
export const EMAIL_PURPOSE_LABELS: Record<string, string> = {
  'login OTP': 'Sign-in code',
  'bot page code': 'Bot page sign-in code',
  'chatbot invite': 'Good Bots team invite',
  'handover alert': 'Conversation needs you',
  'lead alert': 'New lead alert',
  'summary ready': 'Call summary ready',
  'AI Lab evaluator invite': 'AI Lab evaluator invite',
  'streak reminder': 'Practice streak reminder',
  'course reminder': 'Course reminder',
  'first-practice reminder': 'First practice reminder',
  'ally guide reminder': 'Ally guide reminder',
  'product updates digest': 'Product updates digest',
  'strategy digest': 'Strategy digest',
  account_request: 'Account request',
  credit_request: 'Credit request',
  'billing-cost-alert': 'Cost alert',
  'billing-credits-warning': 'Credits warning',
  product_hub_needs_you: 'Product Hub: needs you',
};
