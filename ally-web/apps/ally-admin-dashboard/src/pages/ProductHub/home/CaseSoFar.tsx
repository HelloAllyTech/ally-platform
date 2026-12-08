import React from "react";

import type { HubInterview } from "@api/productHubInterview";
import { type HubCriterionState, useGetHubIdeaPiecesQuery } from "@api/productHubPieces";

import { interviewCopy as c } from "../copy";
import { checksLeft } from "./IdeaInterview";

/**
 * The quiet progress line under the idea's title (canvas: "The case: 3 of 7 settled · about 4
 * more questions"): one mark per check, then how many are settled of how many [FP-2438]. Who takes
 * the idea next isn't known to the Hub yet, so the line stops at the count.
 */
export const CaseProgress: React.FC<{ data: HubInterview | undefined }> = ({ data }) => {
  if (!data?.piece || data.waitingFor) return null;
  const { met, checks, state } = data.piece;
  const left = checksLeft(data);
  return (
    <div
      aria-label={c.progress(met, checks)}
      data-testid="case-progress"
      className="flex flex-wrap items-center gap-3 text-sm text-typography-700"
    >
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: checks }, (_, i) => (
          <span key={i} className={`h-1.5 w-5 ${i < met ? "bg-[#24a148]" : "bg-[#e0e0e0]"}`} />
        ))}
      </span>
      <span>
        <strong className="font-semibold text-typography-900">{c.progress(met, checks)}</strong>
        {state !== "locked" && left > 0 && ` · ${c.more(left)}`}
      </span>
    </div>
  );
};

type Mark = "met" | "partly_met" | "asking" | "open";

const markSign: Record<Mark, string> = { met: "✓", partly_met: "◐", asking: "●", open: "○" };
const markTone: Record<Mark, string> = {
  met: "text-[#24a148]",
  partly_met: "text-[#8e6a00]",
  asking: "text-primary-500",
  open: "text-[#a8a8a8]",
};

/** The quote a met or partly met check rests on, and who or what gave it. */
const restsOn = (k: HubCriterionState): string | null => {
  const e = k.evidence.find(x => !x.withdrawn && x.counts && x.grade !== "missing" && x.quote);
  if (!e?.quote) return k.verdict === "partly_met" ? k.shortfall : null;
  const quote = e.quote.length > 60 ? `${e.quote.slice(0, 57)}…` : e.quote;
  const who =
    e.kind === "source"
      ? (e.sourceLabel ?? e.sourceRef ?? "")
      : e.recordedBy === "person"
        ? (e.recordedByName ?? c.byYou)
        : (e.sourceLabel ?? c.byYou);
  return who ? `“${quote}” · ${who}` : `“${quote}”`;
};

/**
 * The case so far (canvas side panel): each check of the Opportunity case, settled, partly
 * settled, being asked now, out with someone, or open, with what a settled one rests on. It reads
 * the piece the interview is on from chunk 05's pieces, so it always matches the lock rule.
 */
export const CaseSoFar: React.FC<{ ideaId: string; data: HubInterview | undefined }> = ({
  ideaId,
  data,
}) => {
  const pieces = useGetHubIdeaPiecesQuery(ideaId, { skip: !data?.piece });
  const piece = pieces.data?.pieces.find(x => x.id === data?.piece?.id);
  if (!data?.piece || !piece) return null;

  const asking = new Set(data.current?.checks.map(k => k.key) ?? []);
  const withWhom = new Map(
    (data.passed ?? [])
      .filter(k => !k.sentBack)
      .flatMap(k => k.checks.map(x => [x.key, k.holder.name ?? "someone"] as const)),
  );
  const locked = piece.state === "locked";

  return (
    <aside
      aria-label={c.caseTitle}
      data-testid="case-so-far"
      className="flex flex-col gap-3 border border-border-light bg-white p-4"
    >
      <div>
        <h2 className="m-0 text-base font-semibold text-typography-900">{c.caseTitle}</h2>
        <p className="m-0 mt-1 text-xs text-typography-700">
          {locked ? c.caseLocked : c.caseIntro(piece.criteria.length)}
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
                {detail && <div className="truncate text-xs text-typography-700">{detail}</div>}
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
};
