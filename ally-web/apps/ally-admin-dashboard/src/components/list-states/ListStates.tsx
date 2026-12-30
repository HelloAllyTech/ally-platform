import React from "react";

import { Button, Spinner } from "@ally-ui-mono/design-system";

/**
 * The two states every admin list shares besides its rows and its empty state, so a failed or a
 * slow request never reads as "nothing here":
 *
 * - `ListError`: the request failed. Says what could not be loaded and offers a retry. An empty
 *   state is a claim that there is nothing; this one is the answer when we do not know.
 * - `ListLoading`: the request is on its way. One spinner and one word, so a slow API shows
 *   something instead of a bare header.
 */
export const ListError: React.FC<{ what: string; onRetry: () => void }> = ({ what, onRetry }) => (
  <div
    role="alert"
    data-testid="list-error"
    className="flex flex-wrap items-center gap-ds-3 py-ds-8 text-ds-ink"
  >
    <p className="ds-type-body m-0">Couldn&apos;t load {what}.</p>
    <Button variant="secondary" onClick={onRetry}>
      Try again
    </Button>
  </div>
);

export const ListLoading: React.FC<{ label?: string }> = ({ label = "Loading…" }) => (
  <div data-testid="list-loading" className="py-ds-8">
    <Spinner label={label} showLabel />
  </div>
);
