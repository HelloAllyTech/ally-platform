import { Tag, type TagTone } from "@ally-ui-mono/design-system";
import { EmailReasonCode, EmailStatus } from "@types";

/** Each status in the words the screen uses, and what it means for the person who sent it. */
export const EMAIL_STATUS: Record<EmailStatus, { label: string; tone: TagTone; meaning: string }> =
  {
    sent: {
      label: "Sent",
      tone: "accent",
      meaning:
        "Our email provider has accepted it. We haven't heard back from the recipient's mail server yet.",
    },
    delayed: {
      label: "Delayed",
      tone: "warning",
      meaning: "The recipient's mail server isn't taking it yet. We keep trying for several hours.",
    },
    delivered: {
      label: "Delivered",
      tone: "success",
      meaning:
        "The recipient's mail server accepted it. If they can't see it, ask them to check spam, then ask their IT team to look in quarantine.",
    },
    failed: {
      label: "Not sent",
      tone: "danger",
      meaning: "It never left Ally, because our email provider refused it. Ask them to try again.",
    },
    rejected: {
      label: "Rejected",
      tone: "danger",
      meaning: "Our email provider refused to send it because of what it contained.",
    },
    bounced: {
      label: "Bounced",
      tone: "danger",
      meaning: "The recipient's mail server returned it, so they didn't get it.",
    },
    complained: {
      label: "Marked as spam",
      tone: "warning",
      meaning:
        "They received it and marked it as spam. Our provider may stop sending to this address.",
    },
  };

/** More specific than the status, when the mail server told us why. */
export const EMAIL_REASON: Record<EmailReasonCode, { label: string; meaning: string }> = {
  address_not_found: {
    label: "Address doesn't exist",
    meaning:
      "There's no mailbox at this address. Check the spelling of the email on their account.",
  },
  blocked: {
    label: "Blocked by their mail server",
    meaning:
      "Their organization's mail rules refused it. Ask their IT team to allow emails from Ally.",
  },
  suppressed: {
    label: "On the do-not-send list",
    meaning:
      "An earlier email to this address bounced or was marked as spam, so our provider no longer sends to it. An engineer can take it off the list.",
  },
  mailbox_full: {
    label: "Mailbox full",
    meaning: "Their mailbox has no space. They need to clear some before trying again.",
  },
  too_large: { label: "Email too large", meaning: "The email was too big for their mail server." },
  content_rejected: {
    label: "Content refused",
    meaning: "It was refused because of what the email contained.",
  },
  temporary: {
    label: "Temporary problem",
    meaning: "Their mail server had a temporary problem. It may work if they try again later.",
  },
};

/** The status tabs. Three ways of not arriving share one, since they need the same follow-up. */
export const STATUS_TABS: { value: string; label: string; statuses: EmailStatus[] }[] = [
  { value: "all", label: "All", statuses: [] },
  { value: "delivered", label: "Delivered", statuses: ["delivered"] },
  { value: "sent", label: "Sent", statuses: ["sent"] },
  { value: "delayed", label: "Delayed", statuses: ["delayed"] },
  {
    value: "not-delivered",
    label: "Not delivered",
    statuses: ["bounced", "failed", "rejected"],
  },
  { value: "spam", label: "Marked as spam", statuses: ["complained"] },
];

export const EmailStatusTag = ({ status }: { status: EmailStatus }) => (
  <Tag tone={EMAIL_STATUS[status].tone}>{EMAIL_STATUS[status].label}</Tag>
);
