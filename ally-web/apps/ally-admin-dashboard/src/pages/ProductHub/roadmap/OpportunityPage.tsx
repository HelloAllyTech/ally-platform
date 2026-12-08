import React from "react";

import { Link, useParams } from "react-router-dom";

import { useGetHubOpportunityQuery } from "@api/productHubRoadmap";

import { roadmapCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import {
  CaseBlock,
  Decisions,
  DocumentList,
  LeaderChoice,
  StatusChip,
  linkButton,
  metaLine,
} from "./OpportunityParts";

/**
 * An Opportunity's own page (chunk 08, design board "Opportunity"): back to the Roadmap, then the
 * Opportunity itself.
 */
export const OpportunityPage: React.FC = () => {
  const { code = "" } = useParams();
  return <OpportunityView code={code} back />;
};

/**
 * One Opportunity as the canvas draws it on the Roadmap and on its own page: the summary and its
 * evidence, the documents, the decision log; beside them the leader and who it thanks.
 */
export const OpportunityView: React.FC<{ code: string; back?: boolean }> = ({ code, back }) => {
  const { data: o, isLoading, isError, refetch } = useGetHubOpportunityQuery(code, { skip: !code });

  return (
    <div className="flex w-full flex-col gap-4 px-6 pb-8 pt-4" data-testid="opportunity-page">
      {back && (
        <Link
          to={hubPath.roadmap()}
          className="self-start text-[13px] text-primary-500 no-underline"
        >
          ← {c.back}
        </Link>
      )}
      {isLoading && <p className="m-0 text-sm text-typography-700">{c.loading}</p>}
      {isError && (
        <div className="flex items-center gap-3 text-sm" role="alert">
          <span>{c.notFound}</span>
          <button type="button" className={linkButton} onClick={() => refetch()}>
            {c.retry}
          </button>
        </div>
      )}
      {o && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-xs text-typography-700">
            <span>{metaLine(o)}</span>
            <StatusChip status={o.status} />
          </div>
          <h1 className="m-0 text-2xl font-semibold text-typography-900">{o.title}</h1>
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <div className="flex min-w-0 flex-1 flex-col gap-6">
              <section className="flex flex-col gap-2">
                <h2 className="m-0 text-xs font-semibold uppercase tracking-wide text-typography-700">
                  {c.summary}
                </h2>
                <CaseBlock opportunity={o} large />
              </section>
              <DocumentList opportunity={o} />
              <Decisions opportunity={o} initial={5} title={c.decisions.log} />
              {o.log.length > 0 && (
                <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-[#6f6f6f]">
                  {o.log.map((e, i) => (
                    <li key={`${e.at}-${i}`}>
                      {[c.history[e.kind] ?? e.kind, e.actor?.name, shortDate(e.at)]
                        .filter(Boolean)
                        .join(" · ")}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <aside className="flex w-full flex-col gap-6 lg:w-[340px] lg:shrink-0">
              <LeaderChoice opportunity={o} />
              {o.shapedBy.people.length > 0 && (
                <section className="flex flex-col gap-1">
                  <h2 className="m-0 text-xs font-semibold uppercase tracking-wide text-typography-700">
                    {c.thanksTo}
                  </h2>
                  <ul className="m-0 list-none p-0 text-sm">
                    {o.shapedBy.people.map(p => (
                      <li key={p.userId}>
                        {p.name ?? "Someone"}
                        {p.raisedIt && <span className="text-typography-700"> · {c.raisedIt}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
};
