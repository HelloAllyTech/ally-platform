import React, { useState } from "react";

import { Button, Card } from "@ally-ui-mono/design-system";
import {
  useApplyBookRegroupMutation,
  useDiscardBookRegroupMutation,
  useLazyGetBookRegroupEstimateQuery,
  useRetryBookRegroupMutation,
  useStartBookRegroupMutation,
  useUndoBookRegroupMutation,
} from "@api";
import type { BookRegroup, BookRegroupAnswer } from "@api";

import { fill, plural } from "./copy";
import { errorMessage } from "./hooks";
import { REORGANISE } from "./reorganiseCopy";
import { dateTime, day } from "../../pages/AssistantHome/dates";

import "./knowledgeBook.css";

const IN_FLIGHT = new Set(["queued", "staging", "waiting_credits", "comparing", "applying"]);

const usd = (v: number) => (v < 0.01 ? "under $0.01" : `$${v.toFixed(2)}`);

/** The plain progress line of a reorganise in flight, for the Working indicator (K1). */
export const regroupWorkingLabel = (regroup: BookRegroup | null | undefined): string | null => {
  if (!regroup || !IN_FLIGHT.has(regroup.state)) return null;
  const { done, total, current } = regroup.progress;
  switch (regroup.step) {
    case "waiting":
      return REORGANISE.progress.waiting;
    case "credits":
      return REORGANISE.progress.credits;
    case "comparing":
      return REORGANISE.progress.comparing;
    case "switching":
      return REORGANISE.progress.switching;
    default:
      return current
        ? fill(REORGANISE.progress.readingNamed, { name: current, done: done + 1, total })
        : fill(REORGANISE.progress.reading, { done, total });
  }
};

const Answer: React.FC<{ label: string; answer: BookRegroupAnswer }> = ({ label, answer }) => (
  <div className="ally-kb__regroup-answer">
    <p className="ds-type-label text-ds-muted">{label}</p>
    {answer.declined ? (
      <p className="ds-type-body-compact text-ds-muted">
        <span aria-hidden="true">⊘ </span>
        {REORGANISE.review.declined}
      </p>
    ) : (
      <>
        {answer.chapterTitle && (
          <p className="ds-type-body-compact text-ds-muted">
            {fill(REORGANISE.review.from, { chapter: answer.chapterTitle })}
          </p>
        )}
        <p className="ally-kb__regroup-text">{answer.text}</p>
      </>
    )}
  </div>
);

/**
 * "Reorganise" on the knowledge book (plan P9, stories K4, X8, G4): offered, never started by
 * itself. Shows the estimate (passages, credits, time) and asks; while it runs, the progress line
 * and "Stop and keep the old version"; when ready, the before-and-after review with "Switch to the
 * new version" or "Keep the old version"; after a switch, Undo for 7 days. Authors and Editors only,
 * and never on a phone (the caller passes `canEdit` already false there, D13).
 */
export const Reorganise: React.FC<{
  botId: string;
  canEdit: boolean;
  regroup: BookRegroup | null | undefined;
}> = ({ botId, canEdit, regroup }) => {
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [loadEstimate, estimate] = useLazyGetBookRegroupEstimateQuery();
  const [start, starting] = useStartBookRegroupMutation();
  const [retry, retrying] = useRetryBookRegroupMutation();
  const [apply, applying] = useApplyBookRegroupMutation();
  const [discard, discarding] = useDiscardBookRegroupMutation();
  const [undo, undoing] = useUndoBookRegroupMutation();

  if (!canEdit) return null;

  const act = async (run: () => Promise<unknown>, done?: string) => {
    setFailure(null);
    try {
      await run();
      setMessage(done ?? null);
      setAsking(false);
    } catch (error) {
      setFailure(errorMessage(error) ?? REORGANISE.actionFailed);
    }
  };

  const failureLine = failure && (
    <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
      {failure}
    </p>
  );
  const state = regroup?.state;

  // In flight: progress, and the way out.
  if (regroup && IN_FLIGHT.has(regroup.state)) {
    return (
      <Card>
        <section className="ally-kb__regroup" data-testid="regroup-running">
          {/* The step itself is in the Working indicator above (announced there, once). */}
          <p className="ds-type-body-compact text-ds-muted">{REORGANISE.locked}</p>
          {regroup.state !== "applying" && (
            <Button
              variant="secondary"
              type="button"
              disabled={discarding.isLoading}
              onClick={() => act(() => discard(botId).unwrap(), REORGANISE.done.kept)}
            >
              {REORGANISE.stop}
            </Button>
          )}
          {failureLine}
        </section>
      </Card>
    );
  }

  // Ready: the before-and-after review (X8).
  if (regroup && state === "ready" && regroup.review) {
    const r = regroup.review;
    return (
      <Card>
        <section
          className="ally-kb__regroup"
          data-testid="regroup-review"
          aria-labelledby="regroup-review-title"
        >
          <h3 id="regroup-review-title" className="ally-home__subhead">
            {REORGANISE.review.heading}
          </h3>
          <p data-testid="regroup-differ">
            <strong>
              {r.differ
                ? fill(REORGANISE.review.ready, { differ: r.differ, questions: r.questions })
                : fill(REORGANISE.review.none, { questions: r.questions })}
            </strong>
          </p>
          <p className="ds-type-body-compact text-ds-muted">
            {fill(REORGANISE.review.chapters, { before: r.chaptersBefore, after: r.chaptersAfter })}{" "}
            {fill(REORGANISE.review.declines, { before: r.declinesBefore, after: r.declinesAfter })}
          </p>
          {r.examples.length > 0 && (
            <>
              <h4 className="ds-type-label text-ds-muted">{REORGANISE.review.examplesHeading}</h4>
              <ul className="ally-kb__regroup-examples">
                {r.examples.map((ex, i) => (
                  <li key={i} className="ally-kb__regroup-example">
                    <p className="ally-kb__regroup-question">“{ex.question}”</p>
                    <div className="ally-kb__regroup-pair">
                      <Answer label={REORGANISE.review.today} answer={ex.before} />
                      <Answer label={REORGANISE.review.after} answer={ex.after} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="ds-type-body-compact text-ds-muted">{REORGANISE.review.switchHelp}</p>
          <div className="ally-btn-row">
            <Button
              variant="primary"
              type="button"
              disabled={applying.isLoading}
              onClick={() => act(() => apply(botId).unwrap())}
            >
              {REORGANISE.review.switch}
            </Button>
            <Button
              variant="secondary"
              type="button"
              disabled={discarding.isLoading}
              onClick={() => act(() => discard(botId).unwrap(), REORGANISE.done.kept)}
            >
              {REORGANISE.review.keep}
            </Button>
          </div>
          {failureLine}
        </section>
      </Card>
    );
  }

  if (regroup && state === "failed") {
    return (
      <Card>
        <section className="ally-kb__regroup" data-testid="regroup-failed" role="alert">
          <h3 className="ally-home__subhead">{REORGANISE.failed.heading}</h3>
          <p>{regroup.error}</p>
          <div className="ally-btn-row">
            <Button
              variant="primary"
              type="button"
              disabled={retrying.isLoading}
              onClick={() => act(() => retry(botId).unwrap())}
            >
              {REORGANISE.failed.retry}
            </Button>
            <Button
              variant="secondary"
              type="button"
              disabled={discarding.isLoading}
              onClick={() => act(() => discard(botId).unwrap(), REORGANISE.done.kept)}
            >
              {REORGANISE.review.keep}
            </Button>
          </div>
          {failureLine}
        </section>
      </Card>
    );
  }

  const plan = estimate.data;
  const e = plan?.estimate;

  return (
    <div className="ally-kb__regroup-zone" data-testid="regroup">
      {regroup && state === "applied" && regroup.canUndo && hidden !== regroup.id && (
        <div className="ally-kb__ready" data-testid="regroup-applied">
          <span aria-hidden="true">✓</span>
          <span>
            {regroup.appliedAt &&
              fill(REORGANISE.done.switched, { when: dateTime(regroup.appliedAt) })}{" "}
            {regroup.undoUntil && fill(REORGANISE.done.undoUntil, { when: day(regroup.undoUntil) })}
          </span>
          <Button
            variant="secondary"
            type="button"
            disabled={undoing.isLoading}
            onClick={() => act(() => undo(botId).unwrap(), REORGANISE.done.undone)}
          >
            {REORGANISE.done.undo}
          </Button>
          <Button variant="ghost" type="button" onClick={() => setHidden(regroup.id)}>
            {REORGANISE.done.dismiss}
          </Button>
        </div>
      )}
      {message && (
        <p
          className="ds-type-body-compact text-ds-muted"
          role="status"
          data-testid="regroup-message"
        >
          {message}
        </p>
      )}
      {!asking ? (
        <div className="ally-kb__regroup-offer">
          <Button
            variant="secondary"
            type="button"
            title={REORGANISE.buttonHelp}
            onClick={() => {
              setAsking(true);
              setMessage(null);
              setFailure(null);
              void loadEstimate(botId);
            }}
          >
            {REORGANISE.button}
          </Button>
          {failureLine}
        </div>
      ) : (
        <Card>
          <section
            className="ally-kb__regroup"
            data-testid="regroup-estimate"
            aria-labelledby="regroup-estimate-title"
          >
            <h3 id="regroup-estimate-title" className="ally-home__subhead">
              {REORGANISE.heading}
            </h3>
            <p>{REORGANISE.intro}</p>
            {estimate.isFetching || (!plan && !estimate.isError) ? (
              <p className="ds-type-body-compact text-ds-muted" role="status">
                {REORGANISE.loadingEstimate}
              </p>
            ) : estimate.isError || !plan || !e ? (
              <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
                {REORGANISE.estimateFailed}
              </p>
            ) : (
              <>
                <ul className="ally-kb__regroup-estimate" data-testid="regroup-estimate-lines">
                  <li>
                    {fill(REORGANISE.estimate.passages, {
                      sources: plural(e.sources, REORGANISE.estimate.sources),
                      passages: e.passages,
                    })}
                  </li>
                  {e.handPassages > 0 && (
                    <li>{plural(e.handPassages, REORGANISE.estimate.hand)}</li>
                  )}
                  <li>{fill(REORGANISE.estimate.cost, { cost: usd(e.costUsd) })}</li>
                  {e.allyPaysUsd > 0 && (
                    <li>{fill(REORGANISE.estimate.allyPays, { cost: usd(e.allyPaysUsd) })}</li>
                  )}
                  <li>{fill(REORGANISE.estimate.time, { minutes: e.minutes })}</li>
                  <li>{fill(REORGANISE.estimate.check, { questions: e.questions })}</li>
                </ul>
                {plan.skipped.length > 0 && (
                  <p className="ds-type-body-compact text-ds-muted" data-testid="regroup-skipped">
                    {fill(REORGANISE.skipped, {
                      sources: plural(plan.skipped.length, REORGANISE.estimate.sources),
                      reasons: [...new Set(plan.skipped.map(s => s.reason))].join(". "),
                    })}
                  </p>
                )}
                {!plan.available && plan.reason && (
                  <p className="ally-note" role="status">
                    {plan.reason}
                  </p>
                )}
                {plan.busy.length > 0 && (
                  <p className="ally-note" role="status">
                    {fill(REORGANISE.busy, { name: `“${plan.busy[0]}”` })}
                  </p>
                )}
                {!plan.canSpend && (
                  <p className="ally-note ally-note--warn">{REORGANISE.noCredits}</p>
                )}
                <p className="ds-type-body-compact text-ds-muted">{REORGANISE.lockNote}</p>
              </>
            )}
            <div className="ally-btn-row">
              <Button
                variant="primary"
                type="button"
                disabled={!plan || !plan.available || plan.busy.length > 0 || starting.isLoading}
                onClick={() => act(() => start(botId).unwrap())}
              >
                {REORGANISE.start}
              </Button>
              <Button variant="secondary" type="button" onClick={() => setAsking(false)}>
                {REORGANISE.cancel}
              </Button>
            </div>
            {failureLine}
          </section>
        </Card>
      )}
    </div>
  );
};
