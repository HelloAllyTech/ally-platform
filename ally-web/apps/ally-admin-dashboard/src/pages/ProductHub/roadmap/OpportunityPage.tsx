import React, { useState } from "react";

import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubOpportunity,
  useGetHubOpportunityQuery,
  usePatchHubOpportunityMutation,
} from "@api/productHubRoadmap";
import type { RoadmapItemDetail } from "@types";

import { useGetRoadmapItemQuery, usePatchRoadmapItemMutation } from "../../../api/roadmapV2";
import { OpportunityActivity } from "../ActivityLog";
import {
  decisionCardCopy as dc,
  homeCopy,
  parityCopy as p,
  roadmapCopy as c,
  shortDate,
} from "../copy";
import { hubPath } from "../hubRoutes";
import { useHubSignedIn } from "../useHubSignedIn";
import {
  HubBornBuildCard,
  HubBornComments,
  HubBornDetailsCard,
  HubBornMenu,
  HubBornStageCard,
  OpportunityMenu,
  TitleEdit,
  copyLink,
  hubBornStage,
} from "./OpportunityHubBorn";
import {
  ImportedBuildCard,
  ImportedComments,
  ImportedDetailsCard,
  ImportedMenu,
  ImportedStageCard,
  useRefreshHubOnChange,
} from "./OpportunityImported";
import { FoldedCard, linkButton, metaLine } from "./OpportunityParts";
import { StageStrip, StageTag, card, cardHead, hubStageOfIdea } from "./OpportunityStage";
import { PrdRow } from "./Prd";
import { PrdDocument, PrdSectionsCard } from "./PrdDocument";

/**
 * An Opportunity's own page (board HubOppInList): the Roadmap list stays on the left, so there is
 * no way back to draw; the Opportunity itself, with "How it was decided ›" to its interview.
 */
export const OpportunityPage: React.FC = () => {
  const { code = "" } = useParams();
  return <OpportunityView code={code} />;
};

/**
 * "How it was decided ›" (board F §4): the decision log folds behind one line in the right column,
 * with the interview, check by check, one click on. What happened to it is in Activity: one
 * history, not two (audit #26).
 */
const HowDecided: React.FC<{ o: HubOpportunity; href: string | null }> = ({ o, href }) => {
  const [all, setAll] = useState(false);
  const shown = all ? o.decisions : o.decisions.slice(0, 3);
  const row = "border-0 border-t border-solid border-border-light py-2.5";
  return (
    <FoldedCard
      title={dc.opportunity.howDecided.replace(/ ›$/, "")}
      summary={dc.opportunity.howDecidedWhat}
      testId="opportunity-decisions"
    >
      {href && (
        <Link
          to={href}
          className="pb-2 text-[13px] text-primary-500 no-underline hover:underline"
          data-testid="opportunity-how-decided"
        >
          {dc.opportunity.openInterview}
        </Link>
      )}
      <h3 className="m-0 pb-1 text-xs font-semibold text-typography-700">{c.decisions.log}</h3>
      {shown.length === 0 && (
        <p className={`m-0 ${row} text-[14px] text-typography-700`}>{c.decisions.none}</p>
      )}
      {shown.map((d, i) => (
        <div
          key={`${d.at}-${i}`}
          className={`${row} text-[14px] leading-normal text-typography-900`}
        >
          <strong className="font-medium">{d.name ?? homeCopy.someone}</strong> · {d.answer}{" "}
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
    </FoldedCard>
  );
};

/**
 * One Opportunity as the canvas draws it on the Roadmap and on its own page: the summary, its PRD
 * (one row that opens in place) and the decision log; beside them choosing the leader, the hypothesis and who it
 * thanks.
 */
export const OpportunityView: React.FC<{ code: string }> = ({ code }) => {
  // `currentData`, not `data`: RTK keeps the last code's result while a new one loads or fails,
  // and the page must never draw another Opportunity under this address (audit #2).
  const {
    currentData: o,
    isFetching,
    isError,
    error,
    refetch,
  } = useGetHubOpportunityQuery(code, { skip: !code });
  // Only a 404 means it isn't there; anything else is a load that failed and may work again (#4).
  const missing = (error as { status?: unknown } | undefined)?.status === 404;
  const { userId } = useHubSignedIn();
  // An imported Opportunity: its old Roadmap item is the one source of truth (chunk 10d). Someone
  // without an old Roadmap role can't read it there; they read the Hub's copy of it, read-only.
  const oldCode = o?.old?.code ?? null;
  const old = useGetRoadmapItemQuery(oldCode ?? "", { skip: !oldCode });
  const item = oldCode && old.data ? old.data : undefined;
  useRefreshHubOnChange(item);
  // The interview is the idea's page, which only the person who raised it can open.
  const raiser = o?.shapedBy.people.find(x => x.raisedIt);
  const interviewHref =
    o && raiser && userId !== null && raiser.userId === userId ? hubPath.idea(o.ideaId) : null;

  return (
    <div
      className="flex w-full flex-col gap-5 px-4 pb-8 pt-4 md:px-6 md:pt-5"
      data-testid="opportunity-page"
    >
      {!o && !isError && isFetching && (
        <p className="m-0 text-[14px] text-typography-700">{c.loadingOpportunity}</p>
      )}
      {isError && (
        <div className="flex items-center gap-3 text-[14px]" role="alert">
          <span data-testid="opportunity-error">
            {missing ? c.notFoundCode(code) : c.loadFailed}
          </span>
          {!missing && (
            <button type="button" className={linkButton} onClick={() => refetch()}>
              {c.retry}
            </button>
          )}
        </div>
      )}
      {o && !isError && (
        <OpportunityBody
          o={o}
          item={item}
          oldUnreadable={!!oldCode && old.isError}
          oldLoading={!!oldCode && !old.data && !old.isError}
          interviewHref={interviewHref}
          userId={userId}
        />
      )}
    </div>
  );
};

const OpportunityBody: React.FC<{
  o: HubOpportunity;
  item: RoadmapItemDetail | undefined;
  oldUnreadable: boolean;
  /** An import whose old item hasn't arrived yet: show loading, not the read-only fallback. */
  oldLoading: boolean;
  interviewHref: string | null;
  userId: number | null;
}> = ({ o, item, oldUnreadable, oldLoading, interviewHref, userId }) => {
  const imported = !!o.old;
  const stage = item ? hubStageOfIdea(item.ideaStage) : hubBornStage(o);
  const [patchHub] = usePatchHubOpportunityMutation();
  const [patchOld] = usePatchRoadmapItemMutation();
  const canEditTitle = imported ? !!item?.can?.editTitle : !!o.can?.edit;
  const saveTitle = async (title: string) => {
    try {
      if (item) await patchOld({ code: item.code, patch: { title } }).unwrap();
      else await patchHub({ code: o.code, patch: { title } }).unwrap();
      return true;
    } catch (e) {
      toast.error(hubErrorMessage(e, p.details.failed));
      return false;
    }
  };
  const title = item?.title ?? o.title;
  // Chunk 10p: an Opportunity whose PRD was interviewed shows it as a written document.
  const asDocument = !!o.ideaId && !!o.prd?.sections.some(s => s.needed);
  const decidedHref = asDocument ? hubPath.opportunityPrd(o.code) : interviewHref;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[13px] text-typography-700">{metaLine(o)}</span>
        <StageTag stage={stage} />
        <span className="ml-auto flex items-center gap-3">
          {item ? (
            <ImportedMenu item={item} />
          ) : imported ? (
            <OpportunityMenu
              items={[{ label: p.menu.copyLink, onSelect: () => void copyLink() }]}
            />
          ) : (
            <HubBornMenu o={o} />
          )}
        </span>
      </div>
      <div className="-mt-2 flex items-start gap-2">
        <h1
          className={`m-0 min-w-0 break-words font-normal text-typography-900 ${asDocument ? "text-[20px] leading-[1.3] md:text-[26px] md:leading-8" : "text-[24px] leading-8"}`}
          data-testid="opportunity-title"
        >
          {title}
        </h1>
        {canEditTitle && <TitleEdit title={title} max={imported ? 200 : 120} onSave={saveTitle} />}
      </div>
      {oldUnreadable && (
        <p className="m-0 bg-[#f4f4f4] px-3 py-2 text-[13px] text-typography-700">
          {p.imported.readOnly}
        </p>
      )}
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_460px] flex-col gap-4 md:gap-5">
          {asDocument ? (
            <PrdDocument code={o.code} title={title} interviewHref={interviewHref} />
          ) : (
            <>
              <section className={`${card} p-5`}>
                <h2 className={`${cardHead} mb-2`}>{c.summary}</h2>
                <p
                  className="m-0 font-serif text-[16px] leading-[1.6] text-typography-900"
                  data-testid="opportunity-case"
                >
                  {o.case || item?.summary?.problem || c.noCase}
                </p>
              </section>
              <PrdRow opportunity={o} ideaId={o.ideaId} interviewHref={interviewHref} defaultOpen />
            </>
          )}
          {asDocument ? (
            <>
              {item ? <ImportedComments item={item} /> : !imported && <HubBornComments o={o} />}
              <OpportunityActivity code={o.code} className={`${card} px-5 py-4`} />
            </>
          ) : (
            <>
              <OpportunityActivity code={o.code} className={`${card} px-5 py-4`} />
              {item ? <ImportedComments item={item} /> : !imported && <HubBornComments o={o} />}
            </>
          )}
        </div>
        <aside
          className={`flex min-w-0 flex-col ${asDocument ? "max-w-[340px] flex-[1_1_340px] gap-4" : "max-w-[400px] flex-[1_1_320px] gap-5"}`}
        >
          {item ? (
            <>
              <ImportedStageCard item={item} />
              <ImportedDetailsCard item={item} o={o} currentUserId={userId} />
              {asDocument && <PrdSectionsCard o={o} />}
              <HowDecided o={o} href={decidedHref} />
              <ImportedBuildCard item={item} />
            </>
          ) : oldLoading ? (
            <p
              className="m-0 text-[14px] text-typography-700"
              data-testid="opportunity-old-loading"
            >
              {c.loadingOpportunity}
            </p>
          ) : imported ? (
            <>
              <section className={`${card} flex flex-col gap-3 px-5 py-4`}>
                <h2 className={cardHead}>{p.stage.title}</h2>
                <StageStrip stage={stage} />
                <p className="m-0 text-[14px] text-typography-900" data-testid="opportunity-leader">
                  {o.leader.current ? p.details.ledBy(o.leader.current.name) : p.details.notNeeded}
                </p>
              </section>
              <HowDecided o={o} href={decidedHref} />
            </>
          ) : (
            <>
              <HubBornStageCard o={o} />
              <HubBornDetailsCard o={o} />
              {asDocument && <PrdSectionsCard o={o} />}
              <HowDecided o={o} href={decidedHref} />
              <HubBornBuildCard o={o} />
            </>
          )}
        </aside>
      </div>
    </>
  );
};
