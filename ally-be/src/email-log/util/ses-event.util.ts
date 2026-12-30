import { createHash } from 'crypto';
import { EmailReasonCode, EmailStatus } from '../constants/email-log.constants';

export interface ParsedSesEvent {
  messageId: string;
  status: EmailStatus;
  occurredAt: Date;
  /** Empty when the event is about every recipient. */
  recipients: string[];
  reasonCode: EmailReasonCode | null;
  detail: string | null;
}

interface SesRecipient {
  emailAddress?: string;
  diagnosticCode?: string;
  status?: string;
}

interface SesEvent {
  eventType?: string;
  notificationType?: string;
  mail?: { messageId?: string; timestamp?: string };
  delivery?: {
    timestamp?: string;
    recipients?: string[];
    smtpResponse?: string;
  };
  deliveryDelay?: {
    timestamp?: string;
    delayType?: string;
    delayedRecipients?: SesRecipient[];
  };
  bounce?: {
    timestamp?: string;
    bounceType?: string;
    bounceSubType?: string;
    bouncedRecipients?: SesRecipient[];
  };
  complaint?: {
    timestamp?: string;
    complaintSubType?: string | null;
    complainedRecipients?: SesRecipient[];
  };
  reject?: { reason?: string };
}

const MAX_DETAIL = 500;

/** Mail servers quote the address back in their replies; the log keeps it in one column only. */
export function scrubDetail(text: string | null | undefined): string | null {
  const clean = text
    ?.replace(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g, '[address]')
    .replace(/\s+/g, ' ')
    .trim();
  return clean ? clean.slice(0, MAX_DETAIL) : null;
}

export function recipientKey(messageId: string, address: string): string {
  return createHash('sha256')
    .update(`${messageId}:${address.trim().toLowerCase()}`)
    .digest('hex');
}

function addresses(recipients: SesRecipient[] | undefined): string[] {
  return (recipients ?? []).flatMap((r) =>
    r.emailAddress ? [r.emailAddress] : [],
  );
}

function bounceReason(
  type: string | undefined,
  subType: string | undefined,
  diagnostic: string,
): EmailReasonCode | null {
  switch (subType) {
    case 'Suppressed':
    case 'OnAccountSuppressionList':
      return EmailReasonCode.SUPPRESSED;
    case 'NoEmail':
      return EmailReasonCode.ADDRESS_NOT_FOUND;
    case 'MailboxFull':
      return EmailReasonCode.MAILBOX_FULL;
    case 'MessageTooLarge':
      return EmailReasonCode.TOO_LARGE;
    case 'ContentRejected':
    case 'AttachmentRejected':
      return EmailReasonCode.CONTENT_REJECTED;
  }
  // 5.7.x is the mail world's "refused by policy": the address may well exist.
  if (/\b5\.7\.\d+/.test(diagnostic)) return EmailReasonCode.BLOCKED;
  if (/\b5\.1\.[1-3]\b/.test(diagnostic)) {
    return EmailReasonCode.ADDRESS_NOT_FOUND;
  }
  return type === 'Transient' ? EmailReasonCode.TEMPORARY : null;
}

/**
 * Reads one queue message: an SES event, bare or inside an SNS envelope.
 * Null for anything with no status to record (a "Send" event, the SNS test
 * message, text that is not JSON), which the caller drops.
 */
export function parseSesEvent(body: string): ParsedSesEvent | null {
  let event: SesEvent;
  try {
    const outer = JSON.parse(body) as SesEvent & { Message?: string };
    event =
      typeof outer?.Message === 'string'
        ? (JSON.parse(outer.Message) as SesEvent)
        : outer;
  } catch {
    return null;
  }
  const messageId = event?.mail?.messageId;
  if (!messageId) return null;

  const build = (
    status: EmailStatus,
    timestamp: string | undefined,
    recipients: string[],
    reasonCode: EmailReasonCode | null,
    detail: string | null | undefined,
  ): ParsedSesEvent => {
    const at = new Date(timestamp ?? event.mail?.timestamp ?? NaN);
    return {
      messageId,
      status,
      occurredAt: Number.isNaN(at.getTime()) ? new Date() : at,
      recipients,
      reasonCode,
      detail: scrubDetail(detail),
    };
  };

  switch (event.eventType ?? event.notificationType) {
    case 'Delivery':
      return build(
        EmailStatus.DELIVERED,
        event.delivery?.timestamp,
        event.delivery?.recipients ?? [],
        null,
        event.delivery?.smtpResponse,
      );
    case 'DeliveryDelay': {
      const delay = event.deliveryDelay;
      return build(
        EmailStatus.DELAYED,
        delay?.timestamp,
        addresses(delay?.delayedRecipients),
        delay?.delayType === 'MailboxFull'
          ? EmailReasonCode.MAILBOX_FULL
          : EmailReasonCode.TEMPORARY,
        delay?.delayedRecipients?.[0]?.diagnosticCode ?? delay?.delayType,
      );
    }
    case 'Bounce': {
      const bounce = event.bounce;
      const first = bounce?.bouncedRecipients?.[0];
      const diagnostic = `${first?.status ?? ''} ${first?.diagnosticCode ?? ''}`;
      return build(
        EmailStatus.BOUNCED,
        bounce?.timestamp,
        addresses(bounce?.bouncedRecipients),
        bounceReason(bounce?.bounceType, bounce?.bounceSubType, diagnostic),
        first?.diagnosticCode ??
          [bounce?.bounceType, bounce?.bounceSubType].filter(Boolean).join(' '),
      );
    }
    case 'Complaint': {
      const complaint = event.complaint;
      return build(
        EmailStatus.COMPLAINED,
        complaint?.timestamp,
        addresses(complaint?.complainedRecipients),
        complaint?.complaintSubType === 'OnAccountSuppressionList'
          ? EmailReasonCode.SUPPRESSED
          : null,
        null,
      );
    }
    case 'Reject':
      return build(
        EmailStatus.REJECTED,
        undefined,
        [],
        EmailReasonCode.CONTENT_REJECTED,
        event.reject?.reason,
      );
    default:
      return null;
  }
}
