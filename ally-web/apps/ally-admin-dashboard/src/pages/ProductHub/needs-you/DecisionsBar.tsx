import React, { createContext, useContext } from "react";

import { Button } from "@ally-ui-mono/design-system";

import { decisionStreamCopy, needsHeadCopy as c } from "../copy";

/** Opens the Decided list in place of the card. Null outside Decisions: no button. */
export const DecidedContext = createContext<(() => void) | null>(null);

/** 12-24 (drawing 6): "Decided", a text button beside Previous and Next. */
export const DecidedButton: React.FC = () => {
  const open = useContext(DecidedContext);
  if (!open) return null;
  return (
    <Button variant="ghost" size="sm" onClick={open} data-testid="decisions-decided">
      {decisionStreamCopy.historyTitle}
    </Button>
  );
};

/** The row over the card: "Card 1 of N waiting on you" and its bar, Decided, Previous and Next. */
export const DecisionsBar: React.FC<{
  position: number;
  total: number;
  /** Left out where there is no going back (an agent's card moves to the back of the queue). */
  onPrevious?: () => void;
  onNext?: () => void;
  busy?: boolean;
  /** How the cards are sorted, when they are. */
  sorted?: string;
}> = ({ position, total, onPrevious, onNext, busy = false, sorted }) => (
  <div className="flex flex-wrap items-center gap-3">
    <div className="flex min-w-[200px] flex-1 flex-col gap-2">
      <p className="m-0 text-sm text-typography-700" data-testid="needs-head-position">
        <span className="font-semibold text-typography-900">{c.position(position, total)}</span>{" "}
        {c.waiting}
        {sorted ? `, ${sorted}` : ""}
      </p>
      <div aria-hidden className="h-1 w-full bg-gray-100">
        <div
          className="h-1 bg-primary-500"
          style={{ width: `${(position / Math.max(1, total)) * 100}%` }}
        />
      </div>
    </div>
    <div className="flex items-center gap-2">
      <DecidedButton />
      {onPrevious && (
        <Button
          variant="secondary"
          size="sm"
          disabled={busy || position <= 1}
          onClick={() => onPrevious()}
        >
          {c.previous}
        </Button>
      )}
      {onNext && (
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => onNext()}>
          {c.next}
        </Button>
      )}
    </div>
  </div>
);
