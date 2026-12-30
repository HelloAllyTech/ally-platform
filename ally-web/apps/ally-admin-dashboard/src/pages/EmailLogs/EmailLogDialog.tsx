import { FC } from "react";

import { Button, InlineMessage, Dialog, Skeleton } from "@ally-ui-mono/design-system";
import { useGetEmailLogQuery } from "@api";
import { EmailLogRow } from "@types";
import { formatTimestamp } from "@utils";

import { EMAIL_REASON, EMAIL_STATUS, EmailStatusTag } from "./emailStatus";

const TONE = {
  neutral: "info",
  accent: "info",
  success: "success",
  warning: "warning",
  danger: "danger",
} as const;

interface EmailLogDialogProps {
  row: EmailLogRow;
  onClose: () => void;
  onShowAll: (recipient: string) => void;
}

/** One email: what happened, what to do about it, and every step with the server's own words. */
export const EmailLogDialog: FC<EmailLogDialogProps> = ({ row, onClose, onShowAll }) => {
  const { data, isLoading, isError, refetch } = useGetEmailLogQuery(row.id, {
    refetchOnMountOrArgChange: true,
  });
  const email = data ?? row;
  const status = EMAIL_STATUS[email.status];
  const reason = email.reasonCode ? EMAIL_REASON[email.reasonCode] : undefined;

  return (
    <Dialog
      open
      onOpenChange={open => !open && onClose()}
      title={email.subject ?? email.type.label}
      description={`To ${email.recipient}`}
      footer={
        email.recipientMasked ? undefined : (
          <Button variant="secondary" onClick={() => onShowAll(email.recipient)}>
            See all emails to this person
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-ds-6">
        <InlineMessage tone={TONE[status.tone]} title={reason?.label ?? status.label}>
          {reason?.meaning ?? status.meaning}
        </InlineMessage>

        <section className="flex flex-col gap-ds-3">
          <h3 className="ds-type-h4 text-ds-ink">History</h3>
          {isLoading ? (
            <Skeleton lines={3} />
          ) : isError || !data ? (
            <div className="flex flex-col items-start gap-ds-2">
              <p className="ds-type-body-compact text-ds-muted">We couldn’t load the history.</p>
              <Button variant="secondary" size="sm" onClick={() => refetch()}>
                Try again
              </Button>
            </div>
          ) : (
            <ol className="flex flex-col gap-ds-4">
              {data.events.map(event => (
                <li
                  key={`${event.status}-${event.occurredAt}`}
                  className="flex flex-col items-start gap-ds-1 border-l-2 border-ds-line pl-ds-3"
                >
                  <div className="flex flex-wrap items-center gap-ds-2">
                    <EmailStatusTag status={event.status} />
                    <time dateTime={event.occurredAt} className="ds-type-caption text-ds-muted">
                      {formatTimestamp(event.occurredAt)}
                    </time>
                  </div>
                  {event.reasonCode && (
                    <p className="ds-type-body-compact text-ds-ink">
                      {EMAIL_REASON[event.reasonCode].label}
                    </p>
                  )}
                  {event.detail && (
                    <p className="ds-type-caption break-words text-ds-muted">{event.detail}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>

        <dl className="ds-type-body-compact grid grid-cols-[auto_1fr] gap-x-ds-4 gap-y-ds-2">
          <dt className="text-ds-muted">Type</dt>
          <dd className="text-ds-ink">{email.type.label}</dd>
          <dt className="text-ds-muted">Sent</dt>
          <dd className="text-ds-ink">{formatTimestamp(email.sentAt)}</dd>
          {data?.messageId && (
            <>
              <dt className="text-ds-muted">Provider ID</dt>
              <dd className="break-all text-ds-ink">{data.messageId}</dd>
            </>
          )}
        </dl>

        <p className="ds-type-caption text-ds-muted">
          {email.recipientMasked
            ? "For this type of email we keep only the domain, and not the subject, to protect the person’s privacy. "
            : ""}
          The email’s text is never stored, because it can hold sign-in codes.
        </p>
      </div>
    </Dialog>
  );
};
