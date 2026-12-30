/** One attempt to send, as `SESService` reports it. Never carries the body. */
export interface EmailSendRecord {
  /** Null when the provider refused the send. */
  messageId: string | null;
  recipients: string[];
  subject: string;
  purpose: string;
  maskRecipients: boolean;
  /** Set when the send failed. */
  error?: string;
}

/**
 * Keeps the email log. A port, because `AwsModule` sits below every module
 * that has a database: `EmailLogModule` provides it globally, and without that
 * module emails go out unlogged.
 */
export interface EmailSendRecorder {
  /** Must not throw: a log that fails can never cost someone their email. */
  record(send: EmailSendRecord): Promise<void>;
}

export const EMAIL_SEND_RECORDER = Symbol('EMAIL_SEND_RECORDER');
