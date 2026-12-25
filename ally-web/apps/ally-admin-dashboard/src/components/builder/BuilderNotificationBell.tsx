import { FC, useEffect, useRef, useState } from "react";

import { Notification } from "@icons";
import { useNavigate } from "react-router-dom";

import { Button as DsButton, RowButton } from "@ally-ui-mono/design-system";
import { useGetBuilderNotificationsQuery, useMarkBuilderNotificationsReadMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { en, ROUTES } from "@constants";
import { BuilderNotification } from "@types";
import { formatDateTime } from "@utils";

export const BuilderNotificationBell: FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const strings = en.builder.notifications;

  const { data, isLoading, isError, refetch } = useGetBuilderNotificationsQuery(undefined, {
    pollingInterval: 15_000,
    skipPollingIfUnfocused: true,
  });
  const [markAllRead, { isLoading: isClearing }] = useMarkBuilderNotificationsReadMutation();

  const handleMarkAllRead = async () => {
    try {
      await markAllRead().unwrap();
      refetch();
    } catch {
      // Errors fall through to the isError on the main query.
    }
  };

  const items = data?.notifications ?? [];
  const unread = data?.unread ?? 0;

  useEffect(() => {
    if (!isOpen) return undefined;
    const onClickAway = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickAway);
    return () => document.removeEventListener("mousedown", onClickAway);
  }, [isOpen]);

  const handleNotificationClick = (notification: BuilderNotification) => {
    setIsOpen(false);
    navigate(ROUTES.BUILDER_SESSION(notification.sessionId));
  };

  return (
    <div ref={containerRef} className="relative">
      <DsButton
        variant="ghost"
        iconOnly
        icon={<Notification className="h-5 w-5" />}
        aria-label={strings.title}
        aria-expanded={isOpen}
        disabled={isLoading}
        onClick={() => setIsOpen(open => !open)}
      />
      {!isLoading && unread > 0 && (
        <span
          aria-label={`${unread} unread`}
          className="pointer-events-none absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-ds-accent px-1 ds-type-caption font-semibold text-ds-on-accent"
        >
          {unread}
        </span>
      )}

      {/* On a phone the bell is not at the right edge, so a right-anchored 320px panel would open
          off-screen; there it drops from the top bar at full width instead. */}
      {isOpen && (
        <div className="absolute right-0 top-full z-50 mt-1 w-80 rounded border border-border-light bg-white shadow-md max-md:fixed max-md:inset-x-4 max-md:top-16 max-md:mt-0 max-md:w-auto">
          <div className="flex items-center justify-between gap-2 border-b border-border-light px-4 py-3">
            <span className="text-sm font-semibold text-typography-900">{strings.title}</span>
            {unread > 0 && (
              <Button size="sm" kind="ghost" disabled={isClearing} onClick={handleMarkAllRead}>
                {strings.markAllRead}
              </Button>
            )}
          </div>
          <ul className="max-h-80 overflow-y-auto custom-scrollbar">
            {isError ? (
              <li className="px-4 py-6 text-sm text-destructive-500">{strings.error}</li>
            ) : items.length === 0 ? (
              <li className="px-4 py-6 text-sm text-typography-500">{strings.empty}</li>
            ) : (
              items.map(notification => (
                <li key={notification.id}>
                  <div
                    className={`border-b border-b-ds-line ${notification.readAt ? "opacity-60" : ""}`}
                  >
                    <RowButton onClick={() => handleNotificationClick(notification)}>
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
        </div>
      )}
    </div>
  );
};
