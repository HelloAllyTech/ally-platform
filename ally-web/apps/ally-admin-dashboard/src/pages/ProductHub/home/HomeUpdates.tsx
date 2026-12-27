import React from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@ally-ui-mono/design-system";

import { needsYouCopy, shellCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { quotedTitle, updateTarget, useMissedUpdates } from "./SinceAway";

const b = shellCopy.bell;

const age = (iso: string) => needsYouCopy.ago(iso).replace(" ago", "");

/**
 * The bottom of Home (owner, 12-23; Settings › Notifications before): the updates about your ideas
 * that you have not read yet. Each opens what moved and marks itself read; Mark all read clears
 * the list. Decisions and questions never appear here: they are in Decisions. A toast still tells
 * you when something moves while you are in the Hub.
 */
export const HomeUpdates: React.FC = () => {
  const { missed, updates, markOne, markAll, marking } = useMissedUpdates();
  if (!updates) return null; // Not read yet: never say "nothing new" before we know.
  const n = missed.length;
  return (
    <section
      data-testid="hub-home-updates"
      aria-label={b.title(n)}
      className="mt-4 flex flex-col gap-3 border border-solid border-border-light bg-white p-4"
    >
      <div className="flex items-center gap-3">
        <h2 className="m-0 flex-1 text-base font-semibold text-typography-900">{b.title(n)}</h2>
        {n > 0 && (
          <Button
            variant="secondary"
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
        <p data-testid="hub-home-updates-none" className="m-0 text-sm text-typography-700">
          {b.none}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {missed.map(u => (
            <li
              key={u.id}
              className="flex items-center gap-3 border-0 border-t border-solid border-border-light py-2"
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
              <Button variant="ghost" size="sm" onClick={() => markOne(u.id)}>
                {b.markOne}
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
