import React, { useState } from "react";

import { Link, useParams } from "react-router-dom";

import { type HubOpportunity, useGetHubOpportunityQuery } from "@api/productHubRoadmap";

import { roadmapCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { LeaderChoice, StatusChip, linkButton, metaLine } from "./OpportunityParts";
import { PrdRow } from "./Prd";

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

/** "Why we believe it" (Roadmap board only): what the Hub can count today. Analytics and support
 * tickets aren't connected yet, so they aren't shown. */
const WhyWeBelieve: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const raised = o.evidence.find(e => e.key === "people_raised");
  const tile = "flex min-w-[160px] flex-col bg-[#f4f4f4] p-2.5";
  return (
    <section aria-label={c.view.whyWeBelieve} className="flex gap-2" data-testid="opportunity-why">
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
 * One Opportunity as the canvas draws it on the Roadmap and on its own page: the summary, its PRD
 * (one row that opens in place) and the decision log; beside them choosing the leader, the hypothesis and who it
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
              <PrdRow opportunity={o} ideaId={o.ideaId} />
              <DecisionLog o={o} />
            </div>
            <aside className="flex min-w-0 flex-[1_1_320px] max-w-[400px] flex-col gap-5">
              <LeaderChoice opportunity={o} />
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
