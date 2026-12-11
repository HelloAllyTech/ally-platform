import React from "react";

import { Link } from "react-router-dom";

import type { HubUpdate } from "@api/productHubNeedsYou";
import { useGetHubOpportunityQuery } from "@api/productHubRoadmap";

import { LeaderDecisionCard } from "../components/DecisionCardLeader";
import { decisionCardCopy as dc, liveCopy, needsYouCopy as c, shortDate } from "../copy";
import { HubLoadFailed, HubLoadingLine } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { decisionCode, decisionTitle, needsCardId } from "./NeedsQueue";

const LockIcon: React.FC<{ locked: boolean }> = ({ locked }) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    role="img"
    aria-label={locked ? c.decision.lockedLabel : c.decision.openLabel}
    className={`shrink-0 ${locked ? "text-success-500" : "text-neutral-400"}`}
  >
    <rect x="5" y="11" width="14" height="10" />
    <path d={locked ? "M8 11V7a4 4 0 0 1 8 0v4" : "M8 11V7a4 4 0 0 1 7.5-2"} />
  </svg>
);

/**
 * "Context ›" on a leader decision (audit row 4): the Opportunity's summary and its PRD, read
 * only when opened, in the card rather than on a page in between.
 */
const LeaderContext: React.FC<{ code: string }> = ({ code }) => {
  const { data: o, isLoading, isError, refetch } = useGetHubOpportunityQuery(code);
  if (isLoading) return <HubLoadingLine />;
  if (isError && !o) return <HubLoadFailed label={liveCopy.opportunityFailed} onRetry={refetch} />;
  if (!o) return null;
  const locked = o.documents.filter(d => d.state === "locked").length;
  return (
    <div className="flex flex-col gap-2 border-0 border-t border-solid border-border-light pt-2">
      <div>
        <h3 className="m-0 mb-1 text-xs font-semibold text-typography-700">{dc.leader.summary}</h3>
        <p className="m-0 text-sm leading-[1.55] text-typography-900">
          {o.case || c.decision.noCase}
        </p>
      </div>
      {o.documents.length > 0 && (
        <div data-testid="decision-documents">
          <h3 className="m-0 mb-1 text-xs font-semibold text-typography-700">
            {c.decision.documents} ·{" "}
            {locked === o.documents.length
              ? c.decision.allLocked
              : c.decision.someLocked(locked, o.documents.length)}
          </h3>
          {o.documents.map(d => (
            <Link
              key={d.pieceKey}
              to={hubPath.opportunityPrd(o.code, d.pieceKey)}
              className="flex items-center gap-2 py-1 text-typography-900 no-underline hover:underline"
            >
              <LockIcon locked={d.state === "locked"} />
              <span className="min-w-0 flex-1 break-words text-sm">{d.name}</span>
              <span className="whitespace-nowrap text-xs text-typography-700">
                {c.decision.row(
                  d.met,
                  d.total,
                  d.state === "locked" ? shortDate(d.lockedAt) : null,
                )}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * A leader decision waiting in Needs you (boards A, B): the shared card in place, people as
 * options and the suggested one Recommended, with the Opportunity's summary and PRD under
 * "Context ›". `?d=` links scroll to it and light it.
 */
export const DecisionView: React.FC<{
  update: HubUpdate;
  highlight?: boolean;
  onChoose?: React.ComponentProps<typeof LeaderDecisionCard>["onChoose"];
}> = ({ update, highlight, onChoose }) => {
  const code = decisionCode(update);
  // No Opportunity behind it: the update's own words.
  if (!code)
    return (
      <p
        id={needsCardId(update.id)}
        className="m-0 border border-solid border-border-light bg-white p-4 text-base text-typography-900"
      >
        {update.text}
      </p>
    );
  return (
    <LeaderDecisionCard
      code={code}
      title={decisionTitle(update) ?? ""}
      age={c.ago(update.createdAt).replace(/ ago$/, "")}
      id={needsCardId(update.id)}
      testId="needs-decision"
      highlight={highlight}
      onChoose={onChoose}
      contextBody={<LeaderContext code={code} />}
    />
  );
};
