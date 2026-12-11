import React, { useEffect, useRef } from "react";

import type { HubInterview } from "@api/productHubInterview";
import { type HubCriterionState, useGetHubIdeaPiecesQuery } from "@api/productHubPieces";

import { interviewCopy as c, liveCopy } from "../copy";
import { HubLoadFailed } from "../hubLive";
import { sourceDisplay } from "../sourceRefs";
import { CONFLICT_WAITING, checksLeft } from "./IdeaInterview";

/** The Opportunity case reads "The case"; every other piece by its name (chunk 09). */
const isCase = (piece: { key?: string } | null | undefined) =>
  !piece?.key || piece.key === "opportunity_case";

/**
 * The pieces still to come after the one the page is about, in turn order: only pieces the idea's
 * type needs (ally-be lists only pieces an agent interviews, so nothing that isn't offered yet).
 */
export const upcoming = (data: HubInterview | undefined): string[] =>
  (data?.pieces ?? [])
    .filter(
      x =>
        x.id !== data?.piece?.id &&
        x.state !== "locked" &&
        x.status !== "now" &&
        x.status !== "not_needed" &&
        x.needed !== false,
    )
    .map(x => x.name);

/**
 * Checks of this piece out with someone else, with who has them: the strategy owner on a conflict
 * (chunk 09), or the product owner deciding an "outside the bets" answer.
 */
export const heldChecks = (data: HubInterview | undefined): Map<string, string> =>
  new Map([
    ...(data?.conflicts ?? [])
      .filter(k => k.piece === data?.piece?.name && CONFLICT_WAITING.includes(k.status))
      .map(k => [k.criterionKey, k.strategyOwner ?? c.strategyOwner] as const),
    ...(data?.betDecisions ?? [])
      .filter(k => k.piece === data?.piece?.name && k.status === "open")
      .map(k => [k.criterionKey, k.decider ?? c.productOwner] as const),
  ]);

/**
 * The quiet progress line under the idea's title (canvas: "The case: 3 of 7 settled · about 4
 * more questions, then …"): one mark per check, then how many are settled of how many
 * [FP-2438], and the piece that comes next (chunk 09).
 */
export const CaseProgress: React.FC<{ data: HubInterview | undefined }> = ({ data }) => {
  if (!data?.piece || data.waitingFor) return null;
  const { met, checks, state } = data.piece;
  const left = checksLeft(data);
  const label = c.progress(met, checks, isCase(data.piece) ? undefined : data.piece.name);
  const next = upcoming(data)[0];
  return (
    <div
      aria-label={label}
      data-testid="case-progress"
      className="flex flex-wrap items-center gap-3 text-sm text-typography-700"
    >
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: checks }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 w-5 ${i < met ? "bg-success-400" : "bg-background-tertiary"}`}
          />
        ))}
      </span>
      <span>
        <strong className="font-semibold text-typography-900">{label}</strong>
        {state !== "locked" && left > 0 && ` · ${c.more(left)}`}
        {next && `, ${c.thenNext(next)}`}
      </span>
    </div>
  );
};

type Mark = "met" | "partly_met" | "asking" | "open";

const markSign: Record<Mark, string> = { met: "✓", partly_met: "◐", asking: "●", open: "○" };
const markTone: Record<Mark, string> = {
  met: "text-success-400",
  partly_met: "text-warning-500",
  asking: "text-primary-500",
  open: "text-gray-400",
};

/**
 * The quote a met or partly met check rests on, and who or what gave it. A met source code
 * recorded (the product owner's "outside the bets" decision, a strategy owner's answer) is what
 * settled the check, so it is shown ahead of the earlier answers. Otherwise met evidence comes
 * before partly met (a met check never rests on an earlier partly met quote), and a met source
 * before a met answer where the check's rule needs a source.
 */
const restsOn = (k: HubCriterionState): string | null => {
  const counted = k.evidence.filter(
    x => !x.withdrawn && x.counts && x.grade !== "missing" && x.quote,
  );
  const met = counted.filter(x => x.grade === "met");
  const needsSource = k.evidenceRule !== "answer";
  const e =
    met.find(x => x.recordedBy === "code_check") ??
    (needsSource ? met.find(x => x.kind === "source") : undefined) ??
    met[0] ??
    counted[0];
  if (!e?.quote) return k.verdict === "partly_met" ? k.shortfall : null;
  const quote = e.quote;
  const who =
    e.kind === "source"
      ? (sourceDisplay(e.sourceRef, e.sourceLabel)?.label ?? "")
      : e.recordedBy === "person"
        ? (e.recordedByName ?? c.byYou)
        : (e.sourceLabel ?? c.byYou);
  return who ? `“${quote}” · ${who}` : `“${quote}”`;
};

/**
 * The case so far (canvas side panel): each check of the piece the interview is on (the
 * Opportunity case, then Strategy fit or the PRD), settled, partly settled, being asked now, out
 * with someone (a passed card, or the strategy owner on a conflict), or open, with what a settled
 * one rests on. It reads chunk 05's pieces, so it always matches the lock rule.
 */
export const CaseSoFar: React.FC<{
  ideaId: string;
  data: HubInterview | undefined;
  /** The interview is still loading: say so, never "not started" (audit #16). */
  loading?: boolean;
  /** The interview couldn't be read: say so, with Retry, never "not started" (audit 12-10 #20). */
  onRetry?: () => unknown;
}> = ({ ideaId, data, loading = false, onRetry }) => {
  const pieces = useGetHubIdeaPiecesQuery(ideaId, { skip: !data?.piece });
  const piece = pieces.data?.pieces.find(x => x.id === data?.piece?.id);
  // The interview is polled while a pass runs, the pieces aren't: when the header's count moves
  // (an answer graded in the background), fetch the checklist again so the two agree.
  const settled = `${data?.piece?.id}:${data?.piece?.met}:${data?.piece?.state}`;
  const seen = useRef(settled);
  const { refetch, isUninitialized } = pieces;
  useEffect(() => {
    if (seen.current === settled) return;
    seen.current = settled;
    if (isUninitialized === false) void refetch();
  }, [settled, refetch, isUninitialized]);
  const stillLoading =
    loading || (!!data?.piece && !piece && (pieces.isLoading || pieces.isFetching));
  if (!data?.piece || !piece)
    // The column stays, so the page doesn't jump when the interview starts (canvas: Interview).
    return (
      <aside
        aria-label={c.caseTitle}
        data-testid="case-so-far-empty"
        className="flex flex-col gap-1 border border-border-light bg-white px-4 py-3.5"
      >
        <h2 className="m-0 text-sm font-semibold text-typography-900">{c.caseTitle}</h2>
        {onRetry || (data?.piece && pieces.isError) ? (
          <HubLoadFailed
            label={liveCopy.caseFailed}
            onRetry={onRetry ?? pieces.refetch}
            className="text-xs"
          />
        ) : (
          <p className="m-0 text-xs text-typography-700">
            {stillLoading ? c.caseLoading : c.caseNotYet}
          </p>
        )}
      </aside>
    );

  const asking = new Set(data.current?.checks.map(k => k.key) ?? []);
  const withWhom = new Map(
    (data.passed ?? [])
      .filter(k => !k.sentBack)
      .flatMap(k => k.checks.map(x => [x.key, k.holder.name ?? "someone"] as const)),
  );
  const held = heldChecks(data);
  const locked = piece.state === "locked";
  const title = isCase(data.piece) ? c.caseTitle : c.pieceTitle(data.piece.name);
  const after = locked ? [] : upcoming(data);

  return (
    <aside
      aria-label={title}
      data-testid="case-so-far"
      className="flex flex-col gap-3 border border-border-light bg-white p-4"
    >
      <div>
        <h2 className="m-0 text-base font-semibold text-typography-900">{title}</h2>
        <p className="m-0 mt-1 text-xs text-typography-700">
          {locked
            ? c.caseLocked
            : isCase(data.piece)
              ? c.caseIntro(piece.criteria.length)
              : c.pieceIntro(piece.criteria.length)}
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {piece.criteria.map(k => {
          const mark: Mark =
            k.verdict === "met"
              ? "met"
              : asking.has(k.key)
                ? "asking"
                : k.verdict === "partly_met"
                  ? "partly_met"
                  : "open";
          const detail =
            mark === "asking"
              ? c.asking
              : held.has(k.key) && mark !== "met"
                ? c.withSomeone(held.get(k.key)!)
                : withWhom.has(k.key) && mark !== "met"
                  ? c.withSomeone(withWhom.get(k.key)!)
                  : mark === "open"
                    ? null
                    : restsOn(k);
          return (
            <li key={k.key} className="flex items-start gap-2.5 text-sm">
              <span
                aria-label={c.caseMark[mark]}
                className={`w-4 shrink-0 text-center ${markTone[mark]}`}
              >
                {markSign[mark]}
              </span>
              <div className="min-w-0">
                <div className={mark === "open" ? "text-typography-700" : "text-typography-900"}>
                  {k.label}
                </div>
                {detail && (
                  <div
                    className="line-clamp-3 break-words text-xs text-typography-700"
                    title={detail}
                  >
                    {detail}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {after.length > 0 && (
        <p className="m-0 border-t border-border-light pt-3 text-xs text-typography-700">
          {c.afterLock(after)}
        </p>
      )}
    </aside>
  );
};
