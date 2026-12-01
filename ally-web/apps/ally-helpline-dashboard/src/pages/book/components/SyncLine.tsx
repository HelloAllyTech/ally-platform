import { Link, useLocation } from "react-router-dom";

import { COPY } from "../copy";
import { useSyncInfo } from "../sync/useReaderSync";

const S = COPY.sync;

/** `/login`, coming back to this page afterwards. */
export const useSignInHref = (): string => {
  const { pathname, search } = useLocation();
  return `/login?returnTo=${encodeURIComponent(`${pathname}${search}`)}`;
};

/**
 * One calm line saying where a reader's saved chapters and notes live: on this
 * device only, syncing, saved to their account, or waiting for a connection. It
 * never blocks anything and never asks twice for the same thing.
 */
export const SyncLine = ({ className }: { className?: string }) => {
  const { status, limit, account, syncNow } = useSyncInfo();
  const href = useSignInHref();
  let body: React.ReactNode = null;
  if (!account || status === "anonymous") {
    body = (
      <>
        {S.onDevice} <Link to={href}>{S.signIn}</Link> {S.signInTail}
      </>
    );
  } else if (status === "syncing") {
    body = S.syncing;
  } else if (status === "offline") {
    body = (
      <>
        {S.offline}{" "}
        <button type="button" className="book-textbtn book-textbtn--small" onClick={syncNow}>
          {S.retry}
        </button>
      </>
    );
  } else if (status === "signed-out") {
    body = (
      <>
        {S.signedOut} <Link to={href}>{S.signInAgain}</Link> {S.signedOutTail}
      </>
    );
  } else if (status === "limit") {
    body = limit === "bookmark" ? S.limitBookmark : S.limitNote;
  } else if (status === "synced") {
    body = S.synced;
  } else {
    // "unavailable": the book isn't live for the account; nothing to say.
    return null;
  }
  return (
    <p className={`book-syncline ${className ?? ""}`} role="status" data-status={status}>
      {body}
    </p>
  );
};
