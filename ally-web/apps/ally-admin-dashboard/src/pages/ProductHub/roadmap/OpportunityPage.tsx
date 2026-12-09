import React, { useState } from "react";

import { Link, useParams } from "react-router-dom";

import { type HubOpportunity, useGetHubOpportunityQuery } from "@api/productHubRoadmap";

import { ComingSoonTag } from "../ComingSoon";
import { roadmapCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { LeaderChoice, StatusChip, linkButton, metaLine } from "./OpportunityParts";

const card = "border border-solid border-border-light bg-white";
const cardHead = "m-0 text-[14px] font-semibold uppercase text-typography-700";

/**
 * An Opportunity's own page (chunk 08, canvas board "Opportunity"): back to the Roadmap, then the
 * Opportunity itself.
 */
export const OpportunityPage: React.FC = () => {
  const { code = "" } = useParams();
  return <OpportunityView code={code} back />;
};

const LockIcon: React.FC<{ locked: boolean }> = ({ locked }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke={locked ? "#198038" : "#8d8d8d"}
    strokeWidth="1.8"
    role="img"
    aria-label={locked ? c.view.locked : c.view.open}
    className="shrink-0"
  >
    <rect x="5" y="11" width="14" height="10" />
    <path d={locked ? "M8 11V7a4 4 0 0 1 8 0v4" : "M8 11V7a4 4 0 0 1 7.5-2"} />
  </svg>
);

/** "Why we believe it" (Roadmap board only): three tiles; what the Hub can't count yet is marked. */
const WhyWeBelieve: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const raised = o.evidence.find(e => e.key === "people_raised");
  const tile = "flex flex-col bg-[#f4f4f4] p-2.5";
  return (
    <section
      aria-label={c.view.whyWeBelieve}
      className="grid grid-cols-3 gap-2"
      data-testid="opportunity-why"
    >
      {/* Analytics and the support inbox aren't connected to the Hub yet. */}
      {[c.view.analytics, c.view.tickets].map(label => (
        <div key={label} className={tile} aria-disabled>
          <span className="flex h-[30px] items-center">
            <ComingSoonTag />
          </span>
          <span className="text-xs text-typography-700">{label}</span>
        </div>
      ))}
      <div className={tile}>
        <span className="text-[20px] font-light leading-[30px] text-typography-900">
          {raised?.value ?? 0}
        </span>
        <span className="text-xs text-typography-700">{c.view.raised}</span>
      </div>
    </section>
  );
};

const shapedLine = (o: HubOpportunity) => {
  const people = o.shapedBy.people
    .map(p => (p.raisedIt ? `${p.name ?? "Someone"} (${c.raisedIt})` : (p.name ?? "Someone")))
    .join(", ");
  const more = o.evidence
    .filter(e => e.key !== "people_raised" && e.value > 0)
    .map(e => `${e.value} ${e.label}`);
  return [c.shapedBy(people, o.shapedBy.answers, o.shapedBy.days), ...more].join(" · ");
};

const Documents: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const locked = o.documents.filter(d => d.state === "locked").length;
  return (
    <section className={card} data-testid="opportunity-documents">
      <h2 className={`${cardHead} px-5 pb-2 pt-4`}>
        {c.view.documents} ·{" "}
        {locked === o.documents.length
          ? c.view.allLocked
          : c.view.someLocked(locked, o.documents.length)}
      </h2>
      {o.documents.map(d => (
        <Link
          key={d.pieceKey}
          to={hubPath.opportunityDocument(o.code, d.pieceKey)}
          className="flex items-center gap-3 border-0 border-t border-solid border-border-light px-5 py-3.5 text-typography-900 no-underline hover:bg-[#f4f4f4]"
        >
          <LockIcon locked={d.state === "locked"} />
          <span className="flex-1 text-[15px] font-medium">{d.name}</span>
          <span className="whitespace-nowrap text-[13px] text-typography-700">
            {c.documents.row(d.met, d.total, d.state === "locked" ? shortDate(d.lockedAt) : null)}
          </span>
        </Link>
      ))}
      {/* Board: "Download all (.md, .pdf)", "Evidence (n)", "Linked ideas (n)". Not built yet. */}
      <div
        aria-disabled
        className="flex flex-wrap gap-5 border-0 border-t border-solid border-border-light px-5 py-3 text-[13px] text-[#8d8d8d]"
      >
        {[c.view.downloadAll, c.view.evidence, c.view.linkedIdeas].map(t => (
          <span key={t} className="flex items-center gap-1.5">
            {t} <ComingSoonTag />
          </span>
        ))}
      </div>
    </section>
  );
};

const DecisionLog: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const [all, setAll] = useState(false);
  const shown = all ? o.decisions : o.decisions.slice(0, 3);
  const row = "border-0 border-t border-solid border-border-light px-5 py-3";
  return (
    <section className={card} data-testid="opportunity-decisions">
      <h2 className={`${cardHead} px-5 pb-2 pt-4`}>{c.decisions.log}</h2>
      {shown.length === 0 && (
        <p className={`m-0 ${row} text-[14px] text-typography-700`}>{c.decisions.none}</p>
      )}
      {shown.map((d, i) => (
        <div
          key={`${d.at}-${i}`}
          className={`${row} text-[14px] leading-normal text-typography-900`}
        >
          <strong className="font-medium">{d.name ?? "Someone"}</strong> · {d.answer}{" "}
          <span className="text-typography-700">
            · {[d.piece, shortDate(d.at)].filter(Boolean).join(" · ")}
          </span>
        </div>
      ))}
      {o.decisions.length > 3 && (
        <button
          type="button"
          onClick={() => setAll(v => !v)}
          className={`block w-full cursor-pointer bg-transparent text-left text-[13px] text-primary-500 ${row}`}
        >
          {all ? c.decisions.fewer : c.decisions.all(o.answersCount)}
        </button>
      )}
      {o.log.length > 0 && (
        <ul className={`m-0 flex list-none flex-col gap-1 ${row} text-xs text-[#6f6f6f]`}>
          {o.log.map((e, i) => (
            <li key={`${e.at}-${i}`}>
              {[c.history[e.kind] ?? e.kind, e.actor?.name, shortDate(e.at)]
                .filter(Boolean)
                .join(" · ")}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

/**
 * One Opportunity as the canvas draws it on the Roadmap and on its own page: the summary, the
 * documents and the decision log; beside them choosing the leader, the hypothesis and who it
 * thanks. On the Roadmap ("whyWeBelieve") the evidence tiles and who shaped it sit under the title.
 */
export const OpportunityView: React.FC<{
  code: string;
  back?: boolean;
  whyWeBelieve?: boolean;
}> = ({ code, back, whyWeBelieve }) => {
  const { data: o, isLoading, isError, refetch } = useGetHubOpportunityQuery(code, { skip: !code });

  return (
    <div className="flex w-full flex-col gap-5 px-6 pb-8 pt-4" data-testid="opportunity-page">
      {back && (
        <Link
          to={hubPath.roadmap()}
          className="self-start text-[13px] text-primary-500 no-underline"
        >
          ← {c.back}
        </Link>
      )}
      {isLoading && <p className="m-0 text-[14px] text-typography-700">{c.loading}</p>}
      {isError && (
        <div className="flex items-center gap-3 text-[14px]" role="alert">
          <span>{c.notFound}</span>
          <button type="button" className={linkButton} onClick={() => refetch()}>
            {c.retry}
          </button>
        </div>
      )}
      {o && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[13px] text-typography-700">{metaLine(o)}</span>
            <StatusChip status={o.status} />
          </div>
          <h1 className="-mt-2 mb-0 text-[24px] font-normal leading-8 text-typography-900">
            {o.title}
          </h1>
          {whyWeBelieve && (
            <>
              <WhyWeBelieve o={o} />
              {o.shapedBy.people.length > 0 && (
                <p
                  className="m-0 text-[13px] text-typography-700"
                  data-testid="opportunity-shaped-by"
                >
                  {shapedLine(o)}
                </p>
              )}
            </>
          )}
          <div className="flex flex-wrap items-start gap-6">
            <div className="flex min-w-0 flex-[999_1_460px] flex-col gap-5">
              <section className={`${card} p-5`}>
                <h2 className={`${cardHead} mb-2`}>{c.summary}</h2>
                <p
                  className="m-0 font-serif text-[16px] leading-[1.6] text-typography-900"
                  data-testid="opportunity-case"
                >
                  {o.case || c.noCase}
                </p>
              </section>
              <Documents o={o} />
              <DecisionLog o={o} />
            </div>
            <aside className="flex min-w-0 flex-[1_1_320px] max-w-[400px] flex-col gap-5">
              <LeaderChoice opportunity={o} />
              <section className={`${card} px-5 py-4`} aria-disabled>
                <h2 className={`${cardHead} mb-2 flex items-center gap-2`}>
                  {c.view.hypothesis} <ComingSoonTag />
                </h2>
                <p className="m-0 text-[14px] leading-normal text-[#8d8d8d]">
                  {c.view.hypothesisWhat}
                </p>
              </section>
              <section className={`${card} px-5 py-4`}>
                <h2 className={`${cardHead} mb-2`}>{c.thanksTo}</h2>
                <p className="m-0 text-[14px] leading-normal text-typography-900">
                  {o.shapedBy.people.length
                    ? o.shapedBy.people
                        .map(
                          p =>
                            `${p.name ?? "Someone"} (${p.raisedIt ? c.view.idea : c.view.answers})`,
                        )
                        .join(" · ")
                    : c.view.nobodyYet}
                </p>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
};
