import React from "react";

import { Link, useNavigate, useParams } from "react-router-dom";

import { useGetHubOpportunityQuery } from "@api/productHubRoadmap";

import { CardLabelled } from "../components/DecisionCard";
import { LeaderDecisionCard } from "../components/DecisionCardLeader";
import { decisionCardCopy, ownerDecisionCopy, roadmapCopy } from "../copy";
import { HubQueryState } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { PrdRow } from "../roadmap/Prd";
import { PrdDocument, showsAsDocument } from "../roadmap/PrdDocument";

const c = decisionCardCopy.leader;

/**
 * 12-24 (owner): who leads an Opportunity, decided like every other one: its PRD on the left, the
 * question on the right. Choosing goes back to Decisions.
 */
export const LeaderDecisionPage: React.FC = () => {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const query = useGetHubOpportunityQuery(code, { skip: !code });
  const o = query.data;
  return (
    <main
      className="flex h-full min-h-0 w-full flex-col overflow-y-auto md:flex-row md:overflow-hidden"
      data-testid="hub-leader-decision"
    >
      <HubQueryState query={query}>
        {o && (
          <>
            <div className="flex min-w-0 flex-col gap-4 bg-background-secondary px-4 py-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-6">
              <h1 className="m-0 hidden break-words md:block font-serif text-xl font-normal leading-[1.3] text-typography-900">
                {o.title}
              </h1>
              {showsAsDocument(o, !!o.ideaId && !!o.prd?.sections.some(s => s.needed)) ? (
                <PrdDocument code={o.code} title={o.title} interviewHref={null} />
              ) : (
                <>
                  <p className="m-0 border border-solid border-border-light bg-white p-5 text-base text-typography-900">
                    {o.case || roadmapCopy.noCase}
                  </p>
                  <PrdRow opportunity={o} ideaId={o.ideaId} interviewHref={null} defaultOpen />
                </>
              )}
            </div>
            <aside className="order-first flex w-full flex-col gap-3 border-0 md:order-none border-solid border-border-light bg-white px-4 py-4 md:min-h-0 md:w-[min(460px,42%)] md:flex-none md:overflow-y-auto md:border-l">
              <Link to={hubPath.needsYou()} className="self-start text-sm text-primary-500">
                {c.back}
              </Link>
              <span className="self-start bg-warning-50 px-2 py-0.5 text-xs font-semibold text-warning-600">
                {ownerDecisionCopy.decisions.tags.leader}
              </span>
              <CardOnly code={o.code} title={o.title} onDone={() => navigate(hubPath.needsYou())} />
            </aside>
          </>
        )}
      </HubQueryState>
    </main>
  );
};

const CardOnly: React.FC<{ code: string; title: string; onDone: () => void }> = ({
  code,
  title,
  onDone,
}) => (
  <CardLabelled.Provider value>
    <LeaderDecisionCard
      code={code}
      title={title}
      onChoose={(_, send) => void send().then(ok => ok && onDone())}
    />
  </CardLabelled.Provider>
);
