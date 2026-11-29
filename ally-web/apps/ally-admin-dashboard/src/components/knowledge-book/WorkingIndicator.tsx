import React, { useEffect, useRef, useState } from "react";

import type { BookSource } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { sourceName, sourceState, workingOf } from "./bookState";
import { BOOK, fill } from "./copy";

import "./knowledgeBook.css";

/**
 * The "Working" indicator and the "Ready" notice (K1, K3, X6). While a source is being read it
 * shows the plain step ("Reading the handbook", "Organising into chapters", "Getting it ready to
 * answer") and says the author can leave. When one finishes it says so once, and offers to dismiss.
 *
 * The region is a polite live region that exists before anything is in it, and its words change
 * only when a step changes, so a screen reader hears each step once instead of every poll.
 * Exported for the workspace header (P6), which shows the same indicator on every pane.
 */
export const WorkingIndicator: React.FC<{
  sources: readonly BookSource[];
  /** Shown beside the steps; the Sources list opens from here (P6 header). */
  onOpenSources?: () => void;
  /** P9: the plain step of a "Reorganise" in flight, shown as one more working line. */
  regroupLabel?: string | null;
}> = ({ sources, onOpenSources, regroupLabel }) => {
  const working = workingOf(sources);
  const [ready, setReady] = useState<Array<{ id: string; name: string }>>([]);
  const before = useRef<Set<string>>(new Set());
  // When each of the assistant's own sources was last read, as of the previous look (null before
  // the first). A read that starts and finishes between two looks is never seen "working", so a
  // source that is ready with a newer read time than last time also counts as just finished (P8).
  const lastRead = useRef<Map<string, string> | null>(null);

  // A source that was being read and now is ready becomes a notice, once.
  useEffect(() => {
    const now = new Set(working.active.map(a => a.id));
    // Nothing loaded yet (the header passes [] until the first read): no baseline to compare.
    if (!sources.length && lastRead.current === null) return;
    const quick = new Set<string>();
    const reads = new Map<string, string>();
    for (const s of sources) {
      if (s.shared || s.sourceType === "manual" || sourceState(s) !== "ready") continue;
      const at = s.lastSyncedAt ?? s.summary?.at ?? "";
      reads.set(s.id, at);
      const seen = lastRead.current;
      if (seen && at && seen.get(s.id) !== at) quick.add(s.id);
    }
    lastRead.current = reads;
    const finished = [...new Set([...before.current, ...quick])]
      .filter(id => !now.has(id))
      .map(id => sources.find(s => s.id === id))
      .filter((s): s is BookSource => Boolean(s) && sourceState(s as BookSource) === "ready");
    if (finished.length) {
      setReady(prev => [
        ...prev,
        ...finished
          .filter(s => !prev.some(p => p.id === s.id))
          .map(s => ({ id: s.id, name: sourceName(s) })),
      ]);
    }
    before.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources]);

  const first = working.active[0];
  const more = working.active.length - 1;

  return (
    <div className="ally-kb__working-region" role="status" aria-live="polite">
      {regroupLabel && (
        <div className="ally-kb__working" data-testid="working-regroup">
          <span className="ally-kb__spinner" aria-hidden="true" />
          <div>
            <p className="ally-kb__working-line">
              <strong>{BOOK.working.label}:</strong> {regroupLabel}
            </p>
            <p className="ally-small">{BOOK.working.leave}</p>
          </div>
        </div>
      )}
      {first && (
        <div className="ally-kb__working" data-testid="working">
          <span className="ally-kb__spinner" aria-hidden="true" />
          <div>
            <p className="ally-kb__working-line">
              <strong>{BOOK.working.label}:</strong> {first.label}
              {more > 0 ? ` (+${more})` : ""}
              {onOpenSources && (
                <>
                  {" "}
                  <button type="button" className="ally-link" onClick={onOpenSources}>
                    {BOOK.tabs.sources}
                  </button>
                </>
              )}
            </p>
            <p className="ally-small">{BOOK.working.leave}</p>
          </div>
        </div>
      )}
      {!first && working.paused > 0 && (
        <p className="ally-note ally-note--warn" data-testid="working-paused">
          {BOOK.working.paused}
        </p>
      )}
      {ready.map(item => (
        <div key={item.id} className="ally-kb__ready" data-testid="ready-notice">
          <span aria-hidden="true">✓</span>
          <span>
            <strong>{BOOK.working.ready}.</strong>{" "}
            {fill(BOOK.working.readyNotice, { name: item.name })}
          </span>
          <Button
            variant={ButtonVariant.TEXT}
            size="sm"
            type="button"
            onClick={() => setReady(prev => prev.filter(p => p.id !== item.id))}
          >
            {BOOK.working.dismiss}
          </Button>
        </div>
      ))}
    </div>
  );
};
