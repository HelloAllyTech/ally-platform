import React, { useEffect, useState } from "react";

import { Button, Orb, RowButton } from "@ally-ui-mono/design-system";
import { useRunLikelyBotDraftMutation } from "@api";
import type { LikelyQuestion, LikelyResult } from "@api";

import { SPLIT_COPY, fill } from "./copy";

const T_LIKELY = SPLIT_COPY.likely;

/** The first line of a reply, kept short for a collapsed row. */
const oneLine = (text: string): string => {
  const line = text.trim().split("\n")[0] ?? "";
  return line.length > 120 ? `${line.slice(0, 117)}…` : line;
};

const finishedStatus = (error: unknown): boolean => {
  const e = error as { status?: number; data?: { errorCode?: string } } | undefined;
  return e?.status === 409 || e?.data?.errorCode === "setup_finished";
};

/**
 * "Run 10 likely questions": mounted when the owner asks, and runs once on mount (remount it to run
 * again). The call can take up to about 90 seconds. Setup finished (409) hides the feature.
 */
export const LikelyQuestions: React.FC<{
  draftId: string;
  /** The chat is busy: rows can't be opened into it now. */
  disabled: boolean;
  /** Puts a row into the test chat; without it (the Check-up) rows can't be opened. */
  onOpen?: (row: LikelyResult) => void;
  onFinished: () => void;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  /** UX3: the owner's reviewed list (Test it); without it, it writes its own. */
  questions?: LikelyQuestion[];
}> = ({ draftId, disabled, onOpen, onFinished, onBusy, onClose, questions }) => {
  const [runLikely] = useRunLikelyBotDraftMutation();
  const [state, setState] = useState<"running" | "done" | "failed">("running");
  const [results, setResults] = useState<LikelyResult[]>([]);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const out = await runLikely({ id: draftId, count: 10, questions }).unwrap();
        if (!live) return;
        setResults(out.results ?? []);
        setState("done");
      } catch (error) {
        if (!live) return;
        if (finishedStatus(error)) {
          onFinished();
          onClose();
          return;
        }
        setState("failed");
      } finally {
        onBusy(false);
      }
    })();
    return () => {
      live = false;
    };
    // Runs once per mount: the parent remounts it for a new run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="ally-dt__likely" aria-label={T_LIKELY.heading}>
      <div className="ally-dt__fix-head">
        <strong className="ds-type-caption text-ds-muted">{T_LIKELY.heading}</strong>
        {state !== "running" && (
          <Button variant="link" onClick={() => onClose()}>
            {T_LIKELY.close}
          </Button>
        )}
      </div>
      {state === "running" && (
        <p className="ds-type-caption text-ds-muted ally-dt__status" role="status">
          <Orb size={14} working />
          {T_LIKELY.running}
        </p>
      )}
      {state === "failed" && (
        <p className="ds-type-caption text-ds-muted" role="alert">
          {T_LIKELY.failed}
        </p>
      )}
      {state === "done" && results.length === 0 && (
        <p className="ds-type-caption text-ds-muted" role="status">
          {T_LIKELY.empty}
        </p>
      )}
      {state === "done" && results.length > 0 && (
        <LikelyResultsList results={results} onOpen={onOpen} disabled={disabled} />
      )}
    </section>
  );
};

/** The likely questions' results: how many answered well, then each question, opened for its reply. */
export const LikelyResultsList: React.FC<{
  results: LikelyResult[];
  onOpen?: (row: LikelyResult) => void;
  disabled?: boolean;
}> = ({ results, onOpen, disabled = false }) => {
  const [openRow, setOpenRow] = useState<number | null>(null);
  return (
    <>
      <p className="ds-type-caption text-ds-muted" role="status">
        {fill(
          results.filter(r => r.verdict === "ok").length === 1
            ? T_LIKELY.summaryOne
            : T_LIKELY.summary,
          {
            n: results.filter(r => r.verdict === "ok").length,
            total: results.length,
            checks: results.filter(r => r.verdict !== "ok").length,
          },
        )}
      </p>
      <ul className="ally-dt__likely-list">
        {results.map((row, n) => {
          const open = openRow === n;
          const good = row.verdict === "ok";
          return (
            <li key={`${n}-${row.question}`} className="ally-dt__likely-row">
              <div className="ally-dt__likely-head">
                <span
                  role="img"
                  aria-label={good ? T_LIKELY.ok : T_LIKELY.check}
                  className={`ally-dt__mark ${good ? "is-ok" : "is-check"}`}
                >
                  {good ? "✓" : "⚠"}
                </span>
                <RowButton
                  aria-expanded={open}
                  aria-label={`${open ? T_LIKELY.hide : T_LIKELY.show}: ${row.question}`}
                  onClick={() => setOpenRow(open ? null : n)}
                >
                  <strong>{row.question}</strong>
                  {!open && (
                    <span className="ds-type-caption text-ds-muted">{oneLine(row.reply)}</span>
                  )}
                </RowButton>
              </div>
              {open && (
                <div className="ally-dt__likely-body">
                  <p>{row.reply}</p>
                  {(row.facts?.length ?? 0) > 0 && (
                    <p className="ds-type-caption text-ds-muted" data-testid="likely-source">
                      {T_LIKELY.source} {row.facts?.join(" ")}
                    </p>
                  )}
                  {row.reason && (
                    <p className="ds-type-caption text-ds-muted">
                      {T_LIKELY.reason}: {row.reason}
                    </p>
                  )}
                </div>
              )}
              {onOpen && (
                <Button variant="secondary" disabled={disabled} onClick={() => onOpen(row)}>
                  {T_LIKELY.openInChat}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
};
