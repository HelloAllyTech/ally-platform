import { FC, useState } from "react";

import { useNavigate } from "react-router-dom";

import { Button as DsButton, RowButton } from "@ally-ui-mono/design-system";
import { useGetBuilderNotificationsQuery, useMarkBuilderNotificationsReadMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { en, ROUTES } from "@constants";
import { BuilderNotification } from "@types";
import { formatDateTime } from "@utils";

/**
 * What Builder has said to you, near the top of mission control.
 *
 * Ports the Bug Hunter inbox pattern (retired from that page on 2026-10-01)
 * to a simpler notification shape: Builder's rows carry only a `kind` and a
 * message, not Bug Hunter's action-needed/problem/info severity split, so
 * there is one visual style per row rather than three. `readAt` still drives
 * the unread count and the "mark all read" action — there is no per-row read
 * endpoint, only the bulk one, so a row cannot be dismissed individually.
 *
 * Collapsed by default for the same reason Bug Hunter's is: an inbox that is
 * always open is wallpaper, and the unread count is the thing worth seeing
 * from outside the tab (see `BuilderNavBadge`).
 */
export const BuilderNotificationInbox: FC = () => {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const strings = en.builder.notifications;

  const { data, isLoading } = useGetBuilderNotificationsQuery(undefined, {
    // Interviews and builds move on their own — see Builder.tsx's own poll.
    pollingInterval: 15_000,
    skipPollingIfUnfocused: true,
  });
  const [markAllRead, { isLoading: isClearing }] = useMarkBuilderNotificationsReadMutation();

  const items = data?.notifications ?? [];
  const unread = data?.unread ?? 0;

  const handleClick = (notification: BuilderNotification) => {
    navigate(ROUTES.BUILDER_SESSION(notification.sessionId));
  };

  if (isLoading) return null;

  return (
    <div className="max-w-3xl rounded border border-border-light">
      <div className="flex items-center gap-3 px-4 py-3">
        <DsButton
          variant="ghost"
          size="sm"
          onClick={() => setOpen(value => !value)}
          aria-expanded={open}
        >
          {strings.title}
          {unread > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-600 px-1.5 text-xs font-semibold text-white">
              {unread}
            </span>
          )}
        </DsButton>

        <span className="flex-1 text-xs text-typography-600">
          {unread > 0 ? strings.unreadLabel(unread) : strings.empty}
        </span>

        {unread > 0 && (
          <Button size="sm" kind="ghost" disabled={isClearing} onClick={() => markAllRead()}>
            {strings.markAllRead}
          </Button>
        )}
      </div>

      {open && (
        <ul className="max-h-80 overflow-y-auto border-t border-border-light custom-scrollbar">
          {items.length === 0 ? (
            <li className="px-4 py-6 text-sm text-typography-500">{strings.empty}</li>
          ) : (
            items.map(notification => (
              <li key={notification.id}>
                <div
                  className={`border-b border-b-ds-line ${notification.readAt ? "opacity-60" : ""}`}
                >
                  <RowButton onClick={() => handleClick(notification)}>
                    <span className="block min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-semibold tracking-wide text-ds-muted">
                          {strings.kinds[notification.kind] ?? notification.kind}
                        </span>
                        <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-ds-muted">
                          {formatDateTime(notification.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 break-words text-sm text-ds-ink">
                        {notification.message}
                      </p>
                    </span>
                  </RowButton>
                </div>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
};
