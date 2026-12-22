import React, { useState } from "react";

import {
  useApproveRoleplayLabReviewMutation,
  useGetRoleplayLabReviewQuery,
  useGetRoleplayLabReviewsQuery,
  useRejectRoleplayLabReviewMutation,
  type RoleplayLabReviewDetail,
  type RoleplayLabReviewSummary,
} from "@api";
import { TooltipIcon } from "@assets";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { Lines } from "./TestsView";

/** The shortest reason the builder can act on (ally-be's REASON_MIN). */
export const REASON_MIN = 10;

const fieldClass =
  "w-full rounded-lg border border-border-light bg-white p-2 text-sm text-typography-900 focus:outline-none focus:ring-2 focus:ring-primary-300";

const errorText = (error: unknown, fallback: string): string => {
  const message = (error as { data?: { message?: string | string[] } } | undefined)?.data?.message;
  return Array.isArray(message) ? message.join(" ") : (message ?? fallback);
};

const who = (login: string | null | undefined): string => (login ?? "").split("@")[0] || "—";

const Help: React.FC<{ label: string }> = ({ label }) => (
  <Tooltip label={label} align="top">
    <span aria-label={label} className="inline-flex text-typography-500">
      <TooltipIcon />
    </span>
  </Tooltip>
);

/** Tests and skill gap in brief, shown on a card and at the top of a review. */
const Results: React.FC<{ review: RoleplayLabReviewSummary }> = ({ review }) => {
  const t = en.roleplayLab.review;
  const testsOk = review.tests && review.tests.passed === review.tests.total;
  return (
    <span className="flex flex-wrap gap-2 text-xs">
      <span
        className={`rounded px-1.5 ${testsOk ? "bg-success-50 text-success-700" : "bg-warning-50 text-warning-700"}`}
      >
        {review.tests ? t.tests(review.tests.passed, review.tests.total) : t.noTests}
      </span>
      {review.scorecard && (
        <span
          className={`rounded px-1.5 ${review.scorecard.passed ? "bg-success-50 text-success-700" : "bg-warning-50 text-warning-700"}`}
        >
          {t.scorecard(review.scorecard.gap, review.scorecard.gapNeeded, review.scorecard.passed)}
        </span>
      )}
      <span className="rounded bg-neutral-50 px-1.5 text-typography-500">
        {t.cost(review.costUsd)}
      </span>
    </span>
  );
};

const Queue: React.FC<{ onOpen: (id: string) => void }> = ({ onOpen }) => {
  const t = en.roleplayLab.review;
  const { data, isLoading, isError, refetch } = useGetRoleplayLabReviewsQuery();
  if (isLoading) return <p className="text-sm text-typography-500">{t.loading}</p>;
  if (isError || !data) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-destructive-700">
          {t.loadFailed}
        </p>
        <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
          {t.retry}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t.waiting} className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-typography-900">
          {t.waiting} ({data.waiting.length})
        </h2>
        {data.waiting.length === 0 ? (
          <p className="text-sm text-typography-500">{t.none}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.waiting.map(review => (
              <li
                key={review.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-light p-3"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-sm text-typography-900">
                    <span className="mr-2 font-mono text-xs text-typography-500">
                      {review.code}
                    </span>
                    {review.title}
                  </span>
                  <span className="text-xs text-typography-500">
                    {t.sentBy(who(review.submittedBy), formatDateTime(review.submittedAt))}
                  </span>
                  <Results review={review} />
                </div>
                <Button kind="primary" size="sm" onClick={() => onOpen(review.id)}>
                  {t.open}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label={t.decided} className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-typography-900">{t.decided}</h2>
        {data.decided.length === 0 ? (
          <p className="text-sm text-typography-500">{t.noneDecided}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {data.decided.map(review => (
              <li key={review.id}>
                <button
                  type="button"
                  onClick={() => onOpen(review.id)}
                  className="flex w-full flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-50"
                >
                  <span className="font-mono text-xs text-typography-500">{review.code}</span>
                  <span className="text-typography-900">{review.title}</span>
                  <span
                    className={`rounded px-1.5 text-xs ${review.status === "approved" ? "bg-success-50 text-success-700" : "bg-warning-50 text-warning-700"}`}
                  >
                    {review.status === "approved"
                      ? t.approvedTag(review.bundleVersion)
                      : t.rejectedTag}
                  </span>
                  <span className="text-xs text-typography-500">
                    {t.decidedBy(who(review.decidedBy), formatDateTime(review.decidedAt ?? ""))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

/** Approve, or send back with a reason the builder can act on. */
const Decision: React.FC<{
  review: RoleplayLabReviewDetail;
  onOpenBuild: (id: string) => void;
}> = ({ review, onOpenBuild }) => {
  const t = en.roleplayLab.review;
  const [approve, approval] = useApproveRoleplayLabReviewMutation();
  const [reject, rejection] = useRejectRoleplayLabReviewMutation();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState("other");
  const [tried, setTried] = useState(false);
  const tooShort = reason.trim().length < REASON_MIN;
  const busy = approval.isLoading || rejection.isLoading;

  if (approval.data) {
    return (
      <p role="status" className="text-sm text-success-700">
        {t.approved(approval.data.version)}
      </p>
    );
  }
  if (rejection.data) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p
          role="status"
          className={`text-sm ${rejection.data.messageSent ? "text-success-700" : "text-warning-700"}`}
        >
          {rejection.data.messageSent ? t.sentBack : t.sentBackNotSent}
        </p>
        <Button kind="tertiary" size="sm" onClick={() => onOpenBuild(review.buildId)}>
          {en.roleplayLab.views.build}
        </Button>
      </div>
    );
  }
  if (review.status !== "waiting") {
    return (
      <div className="flex flex-col gap-1 text-sm">
        <p className="text-typography-900">
          {t.decidedNote(review.status, review.decidedBy ? who(review.decidedBy) : null)}
        </p>
        {review.reason && (
          <>
            <p className="text-xs text-typography-500">{t.reasonGiven}</p>
            <p className="whitespace-pre-wrap text-typography-900">{review.reason}</p>
          </>
        )}
      </div>
    );
  }

  const sendBack = async () => {
    setTried(true);
    if (tooShort) return;
    try {
      await reject({ id: review.id, reason: reason.trim(), kind }).unwrap();
    } catch {
      // The error note below says so; the reason stays.
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          kind="primary"
          size="sm"
          disabled={busy}
          onClick={() =>
            void approve(review.id)
              .unwrap()
              .catch(() => undefined)
          }
        >
          {approval.isLoading ? t.approving : t.approve}
        </Button>
        <Help label={t.approveHelp} />
        {!rejecting && (
          <Button kind="secondary" size="sm" disabled={busy} onClick={() => setRejecting(true)}>
            {t.reject}
          </Button>
        )}
      </div>
      {approval.error && (
        <p role="alert" className="text-sm text-destructive-700">
          {errorText(approval.error, t.approveFailed)}
        </p>
      )}
      {rejecting && (
        <div className="flex flex-col gap-2 rounded-lg border border-border-light p-3">
          <label htmlFor="review-reason" className="text-sm font-semibold text-typography-900">
            {t.reasonLabel}
          </label>
          <p className="text-xs text-typography-500">{t.reasonHint}</p>
          <textarea
            id="review-reason"
            className={fieldClass}
            rows={4}
            maxLength={2000}
            value={reason}
            placeholder={t.reasonPlaceholder}
            onChange={event => setReason(event.target.value)}
          />
          {tried && tooShort && (
            <p role="alert" className="text-xs text-destructive-700">
              {t.reasonTooShort}
            </p>
          )}
          <label htmlFor="review-kind" className="text-xs text-typography-500">
            {t.kindLabel}
          </label>
          <select
            id="review-kind"
            className={fieldClass}
            value={kind}
            onChange={event => setKind(event.target.value)}
          >
            {Object.entries(t.kinds).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap items-center gap-2">
            <Button kind="primary" size="sm" disabled={busy} onClick={() => void sendBack()}>
              {rejection.isLoading ? t.sendingBack : t.sendBack}
            </Button>
            <Button kind="tertiary" size="sm" disabled={busy} onClick={() => setRejecting(false)}>
              {t.cancel}
            </Button>
          </div>
          {rejection.error && (
            <p role="alert" className="text-sm text-destructive-700">
              {errorText(rejection.error, t.rejectFailed)}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

const Review: React.FC<{
  id: string;
  onBack: () => void;
  onOpenBuild: (id: string) => void;
}> = ({ id, onBack, onOpenBuild }) => {
  const t = en.roleplayLab.review;
  const { data, isLoading, isError, refetch } = useGetRoleplayLabReviewQuery(id);
  const back = (
    <Button kind="tertiary" size="sm" onClick={onBack}>
      ← {t.back}
    </Button>
  );
  if (isLoading) return <p className="text-sm text-typography-500">{t.loading}</p>;
  if (isError || !data) {
    return (
      <div className="flex flex-col items-start gap-2">
        {back}
        <p role="alert" className="text-sm text-destructive-700">
          {t.notFound}
        </p>
        <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
          {t.retry}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <div>{back}</div>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-6">
          <header className="flex items-start gap-4">
            {data.portrait && (
              <img src={data.portrait} alt="" className="h-20 w-20 rounded-lg object-cover" />
            )}
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-semibold text-typography-900">
                <span className="mr-2 font-mono text-sm text-typography-500">{data.code}</span>
                {data.title}
              </h2>
              <span className="text-xs text-typography-500">
                {t.sentBy(who(data.submittedBy), formatDateTime(data.submittedAt))}
              </span>
              <Results review={data} />
            </div>
          </header>

          {data.persona && (
            <details className="rounded-lg border border-border-light p-3">
              <summary className="cursor-pointer text-sm font-semibold text-typography-900">
                {t.personaHeading}
              </summary>
              <pre className="mt-2 whitespace-pre-wrap font-primary text-sm text-typography-900">
                {data.persona}
              </pre>
            </details>
          )}

          <section aria-label={t.callsHeading} className="flex flex-col gap-2">
            <h3 className="text-base font-semibold text-typography-900">{t.callsHeading}</h3>
            <p className="max-w-[80ch] text-sm text-typography-500">{t.callsIntro}</p>
            {data.players.length === 0 ? (
              <p className="text-sm text-typography-500">{t.noCalls}</p>
            ) : (
              data.players.map(player => (
                <div key={player.player} className="rounded-lg border border-border-light p-3">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-typography-900">{player.name}</span>
                    <span
                      className={`rounded px-1.5 text-xs ${player.role === "good" ? "bg-success-50 text-success-700" : "bg-neutral-50 text-typography-500"}`}
                    >
                      {player.role === "good" ? t.good : t.poor}
                    </span>
                    <span className="text-xs text-typography-500">{t.average(player.average)}</span>
                  </p>
                  {player.example ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-sm text-primary-700">
                        {t.readCall(player.example.score)}
                      </summary>
                      <div className="mt-2">
                        <Lines lines={player.example.lines} />
                      </div>
                    </details>
                  ) : (
                    <p className="mt-1 text-xs text-typography-500">{t.noCalls}</p>
                  )}
                </div>
              ))
            )}
          </section>

          <section aria-label={t.testsHeading} className="flex flex-col gap-2">
            <h3 className="text-base font-semibold text-typography-900">{t.testsHeading}</h3>
            <ul className="flex flex-col gap-2">
              {data.cases.map(item => (
                <li
                  key={item.id}
                  aria-label={`${item.id} ${item.title ?? ""}`.trim()}
                  className="rounded-lg border border-border-light p-3"
                >
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono text-xs text-typography-500">{item.id}</span>
                    <span className="text-typography-900">{item.title ?? ""}</span>
                    <span
                      className={`rounded px-1.5 text-xs ${item.passed ? "bg-success-50 text-success-700" : "bg-destructive-50 text-destructive-700"}`}
                    >
                      {item.passed ? "Pass" : "Fail"}
                    </span>
                  </p>
                  <p className="text-xs text-typography-500">
                    {t.passCount(item.passes, item.runs, item.needed)}
                  </p>
                  {item.failures.length > 0 && (
                    <ul className="mt-1 list-disc pl-5 text-xs text-destructive-700">
                      {item.failures.map((failure, index) => (
                        <li key={index}>{failure}</li>
                      ))}
                    </ul>
                  )}
                  {item.lines.length > 0 && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-sm text-primary-700">
                        {t.oneRun}
                      </summary>
                      <div className="mt-2">
                        <Lines lines={item.lines} />
                      </div>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {data.checkReport && (
            <details className="rounded-lg border border-border-light p-3">
              <summary className="cursor-pointer text-sm font-semibold text-typography-900">
                {t.checkHeading}
              </summary>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap text-xs text-typography-900">
                {data.checkReport}
              </pre>
            </details>
          )}
        </div>
        <aside
          aria-label={t.decideHeading}
          className="flex h-fit flex-col gap-3 rounded-lg border border-border-light p-4 lg:sticky lg:top-4"
        >
          <h3 className="text-base font-semibold text-typography-900">{t.decideHeading}</h3>
          <Decision review={data} onOpenBuild={onOpenBuild} />
        </aside>
      </div>
    </div>
  );
};

/**
 * The Lab's review queue: roleplays from the Build tab, frozen as they passed their checks,
 * wait for a person to read how the character behaves and decide. Approving publishes the
 * roleplay and signs off its story version; sending it back reopens its build with a reason
 * the builder works on, kept as a failure in the wisdom store (ally-be `roleplay-lab/reviews`).
 */
export const ReviewView: React.FC<{
  open: string | null;
  onOpen: (id: string | null) => void;
  onOpenBuild: (id: string) => void;
}> = ({ open, onOpen, onOpenBuild }) => {
  const t = en.roleplayLab.review;
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[80ch] text-sm text-typography-500">{t.intro}</p>
      {open ? (
        <Review key={open} id={open} onBack={() => onOpen(null)} onOpenBuild={onOpenBuild} />
      ) : (
        <Queue onOpen={onOpen} />
      )}
    </div>
  );
};
