import { FC } from "react";

import { RowButton } from "@ally-ui-mono/design-system";
import { NotificationItem as NotificationItemType } from "@api";

interface NotificationItemProps {
  notification: NotificationItemType;
  onClick: (notification: NotificationItemType) => void;
}

const timeAgo = (iso: string): string => {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
};

const NotificationItem: FC<NotificationItemProps> = ({ notification, onClick }) => {
  const isUnread = notification.readAt == null;

  return (
    <div className={`border-b border-ds-line ${isUnread ? "bg-ds-accent-soft" : ""}`}>
      <RowButton data-testid="notification-item" onClick={() => onClick(notification)}>
        <div className="flex items-start gap-2">
          {isUnread && (
            <span
              data-testid="notification-unread-dot"
              className="mt-1.5 w-2 h-2 rounded-full bg-ds-accent shrink-0"
            />
          )}
          <div className={isUnread ? "" : "pl-4"}>
            <p className="ds-type-label text-ds-ink">{notification.title}</p>
            <p className="ds-type-caption text-ds-ink-2 mt-0.5 line-clamp-3 whitespace-pre-line">
              {notification.body}
            </p>
            <p className="ds-type-caption text-ds-muted mt-1">{timeAgo(notification.createdAt)}</p>
          </div>
        </div>
      </RowButton>
    </div>
  );
};

export default NotificationItem;
