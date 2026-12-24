import React from "react";

import { useLocation } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { useGetHubIdeaQuery } from "@api/productHubIdeas";
import { type HubOpportunity, usePatchHubOpportunityMutation } from "@api/productHubRoadmap";

import { OpportunityActivity } from "../ActivityLog";
import { oppChatCopy as oc, parityCopy as p, roadmapCopy as c } from "../copy";
import {
  HubBornBuildCard,
  HubBornComments,
  HubBornDetailsCard,
  HubBornMenu,
  HubBornStageCard,
  StageActions,
  TitleEdit,
  hubBornStage,
} from "./OpportunityHubBorn";
import { HowDecided, metaLine } from "./OpportunityParts";
import { StageTag, card, cardHead } from "./OpportunityStage";
import { PrdRow } from "./Prd";
import { PrdDocument, PrdSectionsCard, showsAsDocument } from "./PrdDocument";
import { IdeaInterview, useInterview } from "../home/IdeaInterview";
import { OpportunityChat, OpportunityChatComposer, SHOW_PRD_EVENT } from "../home/OpportunityChat";

/** The PRD header's line: who leads it and where its build is. */
export const prdHeaderLine = (o: HubOpportunity) =>
  `${oc.leaderLine(o.leader.current?.name ?? null)} · ${oc.buildLine(
    o.build ? oc.buildShort(o.build.status) : null,
  )}`;

/**
 * 12-15 (owner, canvas "Layout ideas"): a Hub-born Opportunity's chat and its PRD as one page. The
 * title row carries the next step (Accept for building, Not pursuing…, Send to Builder, Mark
 * released) and the ⋯ menu. The PRD is on the left and the chat on the right, the same sides and widths as the
 * idea page (owner, 12-23). The chat: how it was decided, replayed, then what was said since, with
 * the box to ask or tell the Hub what to change. The PRD has its leader and build on its header line; a change can come from the chat (it waits highlighted in
 * its section, with Accept edit / Reject there) or from editing a section in place. Its stage,
 * leader, build, comments and activity follow the PRD. 12-15 (owner): on a narrow screen the two
 * stacked read badly (the box mid-page, the PRD hanging under it), so below `lg` a PRD | Chat switch
 * under the title shows one at a time, the box docked at the bottom of the chat. "Show it" on a
 * suggestion switches to the PRD (`SHOW_PRD_EVENT`).
 *
 * The interview is the idea's, which only the person who raised it can read: anyone else gets the
 * chat since it became an Opportunity, without the earlier messages.
 */
export const OpportunityWorkspace: React.FC<{
  o: HubOpportunity;
  interviewHref: string | null;
}> = ({ o, interviewHref }) => {
  const ideaId = o.ideaId ?? "";
  const raiser = !!interviewHref;
  const interview = useInterview(ideaId, !raiser || !ideaId);
  const { data: ideaRead } = useGetHubIdeaQuery(ideaId, { skip: !raiser || !ideaId });
  const [patchHub] = usePatchHubOpportunityMutation();
  const stage = hubBornStage(o);
  const saveTitle = async (title: string) => {
    try {
      await patchHub({ code: o.code, patch: { title } }).unwrap();
      return true;
    } catch (e) {
      toast.error(hubErrorMessage(e, p.details.failed));
      return false;
    }
  };
  // Chunk 10p: an Opportunity whose PRD was interviewed reads as a written document.
  // Chunk 13g: or one accepted from the Hub agent's draft, with a written PRD and no interview.
  const asDocument = showsAsDocument(o, !!o.prd?.sections.some(s => s.needed));
  const { hash } = useLocation();
  // 12-24: a narrow screen opens on the PRD, with the chat one tap away.
  const [pane, setPane] = React.useState<"chat" | "prd">("prd");
  // A link to the PRD from this same page only changes the hash.
  React.useEffect(() => {
    if (hash === "#prd") setPane("prd");
  }, [hash]);
  React.useEffect(() => {
    const show = () => setPane("prd");
    window.addEventListener(SHOW_PRD_EVENT, show);
    return () => window.removeEventListener(SHOW_PRD_EVENT, show);
  }, []);

  return (
    <div
      className="flex w-full flex-1 flex-col lg:h-full lg:flex-none"
      data-testid="opportunity-workspace"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-0 border-b border-solid border-border-light px-4 py-3 md:px-6">
        {/* 12-15: on a phone the ⋯ sits beside the title and the stage and its buttons take the
            next line. 12-18: there the buttons share a full-width row under the stage (nothing
            scrolls sideways); from md they sit on the title row. */}
        <div className="flex min-w-0 flex-[1_1_calc(100%-3.5rem)] flex-col gap-0.5 md:flex-[1_1_320px]">
          <span className="text-xs text-typography-700">{metaLine(o)}</span>
          <div className="flex min-w-0 items-start gap-2">
            <h1
              className="m-0 min-w-0 break-words text-xl font-normal leading-[1.3] text-typography-900 md:text-2xl"
              data-testid="opportunity-title"
            >
              {o.title}
            </h1>
            {o.can?.edit && <TitleEdit title={o.title} max={120} onSave={saveTitle} />}
          </div>
        </div>
        <div className="order-2 flex min-w-0 max-w-full flex-wrap items-center gap-3 md:order-none md:flex-nowrap md:whitespace-nowrap max-md:w-full">
          <StageTag stage={stage} />
          <StageActions o={o} inline />
        </div>
        <div className="order-1 shrink-0 md:order-none">
          <HubBornMenu o={o} />
        </div>
      </div>
      <div
        role="tablist"
        aria-label={oc.paneLabel}
        data-testid="workspace-pane-switch"
        className="flex border-0 border-b border-solid border-border-light bg-white px-4 lg:hidden"
      >
        {(["prd", "chat"] as const).map(k => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={pane === k}
            onClick={() => setPane(k)}
            className={`flex-1 cursor-pointer border-0 border-b-2 border-solid bg-transparent px-3 py-2.5 text-sm max-md:min-h-12 ${
              pane === k
                ? "border-primary-500 font-semibold text-typography-900"
                : "border-transparent text-typography-700"
            }`}
          >
            {k === "chat" ? oc.chatTitle : c.prd.title}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section
          aria-label={c.prd.title}
          className={`${pane === "prd" ? "flex" : "hidden"} min-w-0 flex-col gap-4 bg-white px-4 py-4 md:px-6 lg:flex lg:min-h-0 lg:flex-1 lg:overflow-y-auto`}
          data-testid="workspace-prd"
        >
          {asDocument ? (
            <PrdDocument
              code={o.code}
              title={o.title}
              interviewHref={interviewHref}
              headerNote={prdHeaderLine(o)}
            />
          ) : (
            <>
              <p className="m-0 text-sm text-typography-700" data-testid="prd-header-note">
                {prdHeaderLine(o)}
              </p>
              <section className={`${card} p-5`}>
                <h2 className={`${cardHead} mb-2`}>{c.summary}</h2>
                <p
                  className="m-0 font-serif text-lg leading-[1.6] text-typography-900"
                  data-testid="opportunity-case"
                >
                  {o.case || c.noCase}
                </p>
              </section>
              <PrdRow opportunity={o} ideaId={o.ideaId} interviewHref={interviewHref} defaultOpen />
            </>
          )}
          {/* What the old page's right column held, under the PRD: the stage (its buttons are on
              the title row), who leads it, its sections, the build, comments and activity. */}
          <div className="flex flex-col gap-4" data-testid="workspace-more">
            <HubBornStageCard o={o} actions={false} />
            <HubBornDetailsCard o={o} />
            {asDocument && <PrdSectionsCard o={o} />}
            <HowDecided
              o={o}
              href={o.generatedDraftId ? null : interviewHref}
              checks={asDocument}
            />
            <HubBornBuildCard o={o} />
            <HubBornComments o={o} />
            <OpportunityActivity code={o.code} className={`${card} px-5 py-4`} />
          </div>
        </section>
        <section
          aria-label={oc.chatTitle}
          className={`${pane === "chat" ? "flex" : "hidden"} min-w-0 flex-1 flex-col border-0 border-solid border-border-light bg-background-secondary lg:flex lg:min-h-0 lg:w-[min(460px,42%)] lg:flex-none lg:border-l`}
          data-testid="workspace-chat"
        >
          <div className="flex flex-1 flex-col gap-4 px-4 py-4 md:px-6 lg:min-h-0 lg:overflow-y-auto">
            <OpportunityChat
              code={o.code}
              interview={interview.data}
              earlier={
                // 12-24: the Hub agent wrote it, so nobody was interviewed.
                raiser && !o.generatedDraftId ? (
                  <IdeaInterview
                    ideaId={ideaId}
                    idea={ideaRead?.idea}
                    opportunityCode={o.code}
                    similar={ideaRead?.similar}
                  />
                ) : null
              }
            />
          </div>
          <div className="sticky bottom-0 z-10 shrink-0 border-0 border-t border-solid border-border-light bg-white px-4 pb-4 pt-3 md:px-6 lg:static">
            <OpportunityChatComposer code={o.code} />
          </div>
        </section>
      </div>
    </div>
  );
};
