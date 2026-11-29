import React, { useRef, useEffect } from "react";

import type { BookEditConflict } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { BOOK } from "./copy";

/**
 * Someone saved this passage while you were editing it (K5, K6): both texts side by side, nothing
 * overwritten. "Keep mine" saves your words on top of theirs; "Use theirs" drops yours. When the
 * server can't say what they saved (the passage was removed), there is only a way out.
 */
export const ConflictView: React.FC<{
  conflict: BookEditConflict;
  busy: boolean;
  onKeepMine: () => void;
  onUseTheirs: () => void;
}> = ({ conflict, busy, onKeepMine, onUseTheirs }) => {
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const theirs = conflict.theirs;
  return (
    <div className="ally-kb__conflict" role="alert" data-testid="chunk-conflict">
      <p ref={heading} tabIndex={-1} className="ally-kb__conflict-title">
        {BOOK.conflict.heading}
      </p>
      {theirs ? (
        <>
          <p className="ally-small">{BOOK.conflict.body}</p>
          <div className="ally-kb__versions">
            <section aria-labelledby="kb-conflict-yours">
              <h5 id="kb-conflict-yours" className="ally-label">
                {BOOK.conflict.yours}
              </h5>
              <p className="ally-kb__version-text">{conflict.yours}</p>
            </section>
            <section aria-labelledby="kb-conflict-theirs">
              <h5 id="kb-conflict-theirs" className="ally-label">
                {BOOK.conflict.theirs}
              </h5>
              <p className="ally-kb__version-text">{theirs.text}</p>
            </section>
          </div>
          <div className="ally-btn-row">
            <Button
              variant={ButtonVariant.PRIMARY}
              type="button"
              disabled={busy}
              onClick={onKeepMine}
            >
              {BOOK.conflict.keepMine}
            </Button>
            <Button
              variant={ButtonVariant.TERTIARY}
              type="button"
              disabled={busy}
              onClick={onUseTheirs}
            >
              {BOOK.conflict.useTheirs}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="ally-small">{BOOK.conflict.gone}</p>
          <div className="ally-btn-row">
            <Button variant={ButtonVariant.TERTIARY} type="button" onClick={onUseTheirs}>
              {BOOK.conflict.close}
            </Button>
          </div>
        </>
      )}
    </div>
  );
};

/** The body of a 409 from `PUT book/chunks/:id`, or null when the error is something else. */
export const conflictOf = (error: unknown): BookEditConflict | null => {
  const e = error as
    | {
        status?: unknown;
        data?: Partial<BookEditConflict> & { details?: Partial<BookEditConflict> };
      }
    | undefined;
  if (e?.status !== 409 || e.data?.errorCode !== "chunk_edit_conflict") return null;
  // ally-be's exception filter puts the two texts under `details`; read them from either place.
  const both = e.data.details ?? e.data;
  return {
    errorCode: "chunk_edit_conflict",
    message: e.data.message ?? "",
    yours: both.yours ?? "",
    theirs: both.theirs ?? null,
  };
};
