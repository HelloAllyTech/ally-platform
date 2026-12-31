export type EmailStatus =
  | "sent"
  | "delayed"
  | "delivered"
  | "failed"
  | "rejected"
  | "bounced"
  | "complained";

export type EmailReasonCode =
  | "address_not_found"
  | "blocked"
  | "suppressed"
  | "mailbox_full"
  | "too_large"
  | "content_rejected"
  | "temporary";

export interface EmailLogType {
  key: string;
  label: string;
}

export interface EmailLogRow {
  id: string;
  /** `***@domain` when `recipientMasked`. */
  recipient: string;
  recipientMasked: boolean;
  /** Null when the recipient is masked: the subject could name them. */
  subject: string | null;
  type: EmailLogType;
  status: EmailStatus;
  reasonCode: EmailReasonCode | null;
  sentAt: string;
  updatedAt: string;
}

export interface EmailLogEvent {
  status: EmailStatus;
  occurredAt: string;
  reasonCode: EmailReasonCode | null;
  detail: string | null;
}

export interface EmailLogDetail extends EmailLogRow {
  messageId: string | null;
  events: EmailLogEvent[];
}

export type EmailLogSortBy = "sentAt" | "updatedAt" | "recipient" | "type" | "status";

/** Query params accepted by GET /v1/email-logs. */
export interface EmailLogsParams {
  limit: number;
  offset: number;
  search?: string;
  /** Comma separated. */
  statuses?: string;
  type?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy: EmailLogSortBy;
  sortOrder: "ASC" | "DESC";
}

export interface EmailLogsResponse {
  data: EmailLogRow[];
  total: number;
  /** Per status under every other filter, so the tabs can show them all at once. */
  counts: Record<EmailStatus, number>;
  types: EmailLogType[];
  deliveryTrackingConnected: boolean;
}
