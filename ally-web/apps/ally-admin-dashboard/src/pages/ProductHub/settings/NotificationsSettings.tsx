import React from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { needsYouCopy, shellCopy } from "../copy";
import { quotedTitle, updateTarget, useMissedUpdates } from "../home/SinceAway";
import { Button } from "../HubButton";
import { hubPath } from "../hubRoutes";

const b = shellCopy.bell;

const age = (iso: string) => needsYouCopy.ago(iso).replace(" ago", "");

/**
 * Settings › Notifications (owner, 12-22): the updates about your ideas that you have not read yet,
 * which used to sit under a bell in the Hub's tab bar. Each opens what moved and marks itself read;
 * Mark all read clears the list. Decisions and questions never appear here: they are in Decisions.
 * A toast still tells you when something moves while you are in the Hub.
 */
export const NotificationsSettings: React.FC = () => {
  const { missed, markOne, markAll, marking } = useMissedUpdates();
  const n = missed.length;
  return (
    <section
      data-testid="hub-notifications"
      aria-label={b.title(n)}
      className="mx-auto flex w-full max-w-[720px] flex-col gap-3 px-4 py-5"
    >
      <div className="flex items-baseline gap-3">
        <h2 className="m-0 flex-1 text-base font-semibold text-typography-900">{b.title(n)}</h2>
        {n > 0 && (
          <Button
            kind="ghost"
            size="sm"
            disabled={marking}
            onClick={() =>
              void markAll().then(ok => {
                if (!ok) toast.error(b.markFailed);
              })
            }
          >
            {b.markAll}
          </Button>
        )}
      </div>
      {n === 0 ? (
        <p data-testid="hub-notifications-none" className="m-0 text-sm text-typography-700">
          {b.none}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {missed.map(u => (
            <li
              key={u.id}
              className="flex items-center gap-3 border border-solid border-border-light bg-white px-3 py-2"
            >
              <Link
                to={updateTarget(u)}
                onClick={() => markOne(u.id)}
                className="min-w-0 flex-1 break-words text-sm text-typography-900 no-underline hover:underline"
              >
                {u.text}
                <span className="block text-xs text-typography-700">
                  {[quotedTitle(u), age(u.createdAt)].filter(Boolean).join(" · ")}
                </span>
              </Link>
              <Button
                kind="ghost"
                size="sm"
                aria-label={b.markOne}
                title={b.markOne}
                onClick={() => markOne(u.id)}
              >
                ✓
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Link
        to={hubPath.needsYou()}
        className="text-xs text-typography-700 no-underline hover:underline"
      >
        {b.older}
      </Link>
    </section>
  );
};
