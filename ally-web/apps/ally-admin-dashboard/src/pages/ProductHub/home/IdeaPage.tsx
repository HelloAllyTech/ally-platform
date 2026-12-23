import React, { useRef, useState } from "react";

import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  useDeleteHubIdeaMutation,
  useGetHubIdeaQuery,
  useGetHubIdeasQuery,
  useHubIdeaActionMutation,
} from "@api/productHubIdeas";
import { useGetHubIdeaDraftQuery } from "@api/productHubOwnerDecisions";

import { IdeaActivity } from "../ActivityLog";
import {
  draftCopy,
  homeCopy,
  ideaCopy as c,
  liveCopy,
  oppChatCopy,
  ownerDecisionCopy as od,
  shortDate,
} from "../copy";
import { Button } from "../HubButton";
import { hubWatch, isNotFound } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { InterviewMeasure } from "./AnswerFirst";
import { CaseProgress, CaseSoFar } from "./CaseSoFar";
import { ChecksChip } from "./ChecksChip";
import { DRAFT_PANEL_PARAM, DraftPanel, draftReady } from "./DraftPanel";
import { IdeaDraft, hasDraft } from "./IdeaDraft";
import { IdeaInterview, InterviewComposer, useInterview } from "./IdeaInterview";
import { IdeaFacts, IdeaLink, SimilarIdeas } from "./IdeaParts";
import { IdeaPieces } from "./IdeaPieces";
import { IdeaDraftDocument } from "./OwnerDecision";
import { InlineLoading, Modal } from "../HubControls";
import { OpportunityMenu } from "../roadmap/OpportunityHubBorn";

/** The chat with no PRD beside it yet: centred, at a width that reads well. */
const ALONE = "px-4 md:px-[max(1.5rem,calc((100%-48rem)/2))]";

/**
 * One idea (`/product-hub/ideas/:id`), beside My ideas (canvas: Ideas · interview open). At the top,
 * the card so far: its title, type and area, its state, and the quiet progress line. Under it, the
 * interview as one conversation, and beside it on a wide screen, the case so far. Everything else
 * the page held (what was understood, editable; the words; what's linked; similar ideas; each
 * piece with its evidence, chunk 05) sits behind "Details", so the
 * conversation is the page. Chunk 10f: the conversation is one chat until the idea is an
 * Opportunity, with a composer fixed at the bottom that answers its waiting question.
 * Only its owner can open it; anyone else gets "We couldn't find that idea."
 * Chunk 10i: a ⋯ beside Details offers "Delete idea" when ally-be says it can go (never an
 * Opportunity or an old Roadmap import); it asks first, then goes back to Hub Home.
 */
export const IdeaPage: React.FC = () => {
  const { id = "" } = useParams();
  // 12-14: an idea in interview opens as its chat (Recent chats are chats); its Opportunity draft
  // opens beside it (`?draft=1`), or on its own page (`?view=draft`, comments in the margin).
  // Someone else's idea is still read as its draft only.
  const [params, setParams] = useSearchParams();
  const draftPage = params.get("view") === draftCopy.panel.pageView;
  const panelOpen = !!params.get(DRAFT_PANEL_PARAM);
  const setPanel = (open: boolean) =>
    setParams(
      p => {
        const next = new URLSearchParams(p);
        if (open) next.set(DRAFT_PANEL_PARAM, "1");
        else next.delete(DRAFT_PANEL_PARAM);
        next.delete("view");
        return next;
      },
      { replace: true },
    );
  const { data, isLoading, isError, error, refetch } = useGetHubIdeaQuery(id, { skip: !id });
  // Only my own ideas open for me: another owner's linked idea is plain text, not a dead end
  // (audit #24). The same list the Roadmap panel reads, so no extra request.
  const mine = new Set((useGetHubIdeasQuery(null).data ?? []).map(i => i.id));
  const interview = useInterview(id, !id || !data);
  const [details, setDetails] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteIdea, { isLoading: deleting }] = useDeleteHubIdeaMutation();
  const [ideaAction, { isLoading: acting }] = useHubIdeaActionMutation();
  const navigate = useNavigate();
  // 12-15 (HP11): my idea, past Not started and not yet an Opportunity, is its chat and its draft PRD.
  const drafting =
    !!data && data.mine !== false && !data.opportunity?.code && data.idea.state !== "not_started";
  // 12-23 (owner): an empty PRD takes no room. The chat has the page until the PRD has something to
  // show (a section, or its status while it is written or has failed); then the PRD stays.
  const [prdFor, setPrdFor] = useState<string | null>(null);
  const prdShown = prdFor === id;
  const prd = useGetHubIdeaDraftQuery(
    { ideaId: id, version: null },
    { ...hubWatch(drafting && !prdShown, 4_000), skip: !drafting },
  );
  if (drafting && !prdShown && (prd.isError || (prd.data && prd.data.status !== "empty")))
    setPrdFor(id);
  // Whether it was already an Opportunity when this visit first read it (12-15, below).
  const openedAsOpportunity = useRef<boolean | null>(null);
  if (data && openedAsOpportunity.current === null)
    openedAsOpportunity.current = !!data.opportunity?.code;

  const split = drafting && prdShown;
  const alone = drafting && !prdShown;
  // Only the page scrolls; the composer, when there is one, stays at the bottom (chunk 10f).
  // 12-15 (HP11, `split`): the draft PRD on the left, the chat on the right; a phone or a tablet
  // shows the chat and opens the draft over it (side by side from lg: below it the chat is too narrow).
  const frame = (
    children: React.ReactNode,
    composer?: React.ReactNode,
    side?: React.ReactNode,
    split?: { draft: React.ReactNode; open: boolean },
  ) => (
    // The chat's own elements stay the same when the PRD arrives, so what is typed stays too.
    <main data-testid="product-hub-idea" className="flex h-full min-h-0 w-full">
      {split && (
        <div
          data-testid="idea-draft-pane"
          className={`${
            split.open ? "fixed inset-0 z-30 flex" : "hidden"
          } min-h-0 min-w-0 flex-col overflow-y-auto bg-background-secondary lg:static lg:z-auto lg:flex lg:flex-1`}
        >
          {split.draft}
        </div>
      )}
      <div
        className={`flex min-h-0 min-w-0 flex-col ${
          split
            ? "flex-1 border-0 border-solid border-border-light lg:w-[min(460px,42%)] lg:flex-none lg:border-l"
            : "flex-1"
        }`}
      >
        <div
          data-testid="idea-scroll"
          className="relative flex min-h-0 flex-1 flex-col overflow-y-auto"
        >
          {children}
        </div>
        {composer && (
          <div
            data-testid="idea-composer"
            className={`shrink-0 border-0 border-t border-solid border-border-light bg-white pb-4 pt-3 empty:hidden ${alone ? ALONE : "px-4 md:px-6"}`}
          >
            {composer}
          </div>
        )}
      </div>
      {/* 12-14: the Opportunity draft beside the chat; a phone or a tablet shows it over the chat. */}
      {side && (
        <div className="fixed inset-0 z-30 flex lg:static lg:z-auto lg:w-[min(520px,45%)] lg:shrink-0">
          {side}
        </div>
      )}
    </main>
  );

  const pad = (children: React.ReactNode) => (
    <div className="flex flex-col gap-4 px-4 py-5 md:px-6">{children}</div>
  );
  if (isLoading) return frame(pad(<InlineLoading />));
  if (isError || !data) {
    const missing = (error as { status?: unknown } | undefined)?.status === 404;
    return frame(
      pad(
        <p className="m-0 border border-border-light bg-white p-5 text-sm text-typography-900">
          {missing ? c.notFound : c.loadFailed}{" "}
          {!missing && (
            <Button kind="ghost" size="sm" onClick={() => void refetch()}>
              {homeCopy.retry}
            </Button>
          )}
        </p>,
      ),
    );
  }

  const { idea, links, similar } = data;
  const remove = async () => {
    try {
      await deleteIdea(idea.id).unwrap();
      setConfirmDelete(false);
      navigate(hubPath.home());
      toast.success(c.remove.done);
    } catch (e) {
      toast.error(hubErrorMessage(e, c.remove.failed));
    }
  };
  const act = async (action: "close" | "reopen") => {
    const words = action === "close" ? c.close : c.reopen;
    try {
      await ideaAction({ id: idea.id, action }).unwrap();
      toast.success(words.done);
    } catch (e) {
      toast.error(hubErrorMessage(e, words.failed));
    }
  };
  const menu = [
    ...(data.canClose ? [{ label: c.close.menu, onSelect: () => void act("close") }] : []),
    ...(data.canReopen ? [{ label: c.reopen.menu, onSelect: () => void act("reopen") }] : []),
    ...(data.canDelete
      ? [{ label: c.remove.menu, onSelect: () => setConfirmDelete(true), danger: true }]
      : []),
  ];
  const code = data.opportunity?.code ?? null;
  // Board F §3: while the interview runs, its checks are a chip by the title, and the chat gets
  // the width; otherwise the case so far sits beside it as before.
  const checks =
    interview.data?.checks?.total && interview.data.ideaState !== "opportunity"
      ? interview.data.checks
      : null;
  // "Idea · Feature · roleplays": every chat is an idea until it is an Opportunity (chunk 10f, HP10).
  const meta = [
    c.note,
    idea.type?.name,
    idea.state === "closed"
      ? c.metaClosed
      : code
        ? c.metaBecame(code)
        : idea.fromOldRoadmap && idea.state === "not_started"
          ? c.metaOldRoadmap
          : idea.state === "in_interview"
            ? c.metaInInterview
            : idea.state === "not_started"
              ? c.metaNotStarted
              : null,
    code || idea.state === "closed" || (idea.fromOldRoadmap && idea.state === "not_started")
      ? null
      : idea.area,
  ]
    .filter(Boolean)
    .join(" · ");
  // Revamp R6: someone else's idea is read as its draft PRD only (no chat, no actions); once it is
  // an Opportunity, its page is where to read it.
  const reader = data.mine === false;
  // 12-15 (owner): an Opportunity's chat and its PRD are one page, the Opportunity's. An idea that
  // becomes one while I'm in its chat ends there, with the link to it, rather than jumping away.
  if (code && (reader || openedAsOpportunity.current))
    return <Navigate to={hubPath.opportunity(code)} replace />;
  const draft = hasDraft(interview.data) || (reader && !!interview.data);
  // Don't open on the chat alone and jump when the PRD is there already.
  if (drafting && !prdShown && prd.isLoading && !prd.data) return frame(pad(<InlineLoading />));
  // Don't flash the chat while a draft page is still loading.
  if (
    (draftPage || reader) &&
    idea.state === "in_interview" &&
    interview.isLoading &&
    !interview.data
  )
    return frame(pad(<InlineLoading />));
  if (draft && (draftPage || reader) && interview.data)
    return frame(
      <>
        <h2
          className="m-0 break-words bg-white px-4 pt-3 text-xl font-semibold leading-snug text-typography-900 md:hidden"
          data-testid="idea-title"
        >
          {idea.title}
        </h2>
        <IdeaDraft data={interview.data} />
      </>,
    );
  return frame(
    <>
      {/* The header: the full title (it wraps), one line of what it is, the progress, Details. */}
      <section
        aria-label={c.cardSoFar}
        className="flex flex-wrap items-start gap-x-4 gap-y-2 border-0 border-b border-solid border-border-light bg-white px-4 py-3 md:px-6 md:pb-3 md:pt-4"
      >
        {/* Basis 200px: where the buttons leave less, they go under the title, on a row of their own.
            A phone always gives the title its own row (12-18), so the buttons share the next. */}
        <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1 max-md:basis-full">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            {/* From md up the page top names the idea (canvas "Revamp · act first"); a phone keeps
                it here, where the full title wraps. */}
            <h2
              className="m-0 min-w-0 break-words text-xl font-semibold leading-snug text-typography-900 md:hidden"
              data-testid="idea-title"
            >
              {idea.title}
            </h2>
            {checks && <ChecksChip rail={checks} />}
          </div>
          <span data-testid="idea-meta" className="text-xs text-typography-700 md:text-sm">
            {code ? (
              <Link
                to={hubPath.opportunity(code)}
                className="text-typography-700 no-underline hover:underline"
                aria-label={c.openOpportunity(code)}
                data-testid="idea-opportunity-link"
              >
                {meta}
              </Link>
            ) : (
              meta
            )}
          </span>
          <CaseProgress data={interview.data} />
        </div>
        {code ? (
          <Link
            to={hubPath.opportunity(code)}
            data-testid="idea-open-prd"
            className="flex min-h-9 shrink-0 items-center border border-solid border-border-light bg-white px-3.5 text-sm text-typography-900 no-underline hover:bg-background-secondary"
          >
            {oppChatCopy.openPrd}
          </Link>
        ) : (
          (drafting ? split : draft) && (
            <button
              type="button"
              aria-pressed={panelOpen}
              onClick={() => setPanel(!panelOpen)}
              data-testid="idea-open-draft"
              className={`${split ? "lg:hidden " : ""}flex min-h-9 shrink-0 cursor-pointer items-center gap-2 border border-solid px-3.5 text-sm ${
                panelOpen
                  ? "border-primary-500 bg-primary-50 text-primary-600"
                  : "border-border-light bg-white text-typography-900 hover:bg-background-secondary"
              }`}
            >
              {draftCopy.panel.button}
              {interview.data?.checks?.total ? (
                <span
                  className={`px-1.5 text-xs ${
                    draftReady(interview.data)
                      ? "bg-success-50 text-success-700"
                      : "bg-gray-100 text-typography-700"
                  }`}
                >
                  {draftReady(interview.data)
                    ? "✓"
                    : draftCopy.panel.buttonProgress(
                        interview.data.checks.settled,
                        interview.data.checks.total,
                      )}
                </span>
              ) : null}
            </button>
          )
        )}
        <button
          type="button"
          aria-expanded={details}
          onClick={() => setDetails(v => !v)}
          className="min-h-9 shrink-0 border border-border-light bg-white px-3.5 text-sm text-typography-900 hover:bg-background-secondary"
        >
          {details ? (
            c.hideDetails
          ) : (
            <>
              {c.details}
              {c.detailsCounts(links.length, similar.length) && (
                <span className="ml-1.5 hidden text-typography-700 md:inline">
                  · {c.detailsCounts(links.length, similar.length)}
                </span>
              )}
            </>
          )}
        </button>
        {menu.length > 0 && (
          <div className="shrink-0" data-testid="idea-menu">
            {/* The Opportunity page's ⋯ menu, reused: Close or Reopen, and Delete. */}
            <OpportunityMenu items={menu} busy={acting ? liveCopy.saving : null} />
          </div>
        )}
      </section>
      <Modal
        open={confirmDelete}
        modalHeading={c.remove.title}
        primaryButtonText={c.remove.confirm}
        secondaryButtonText={c.remove.cancel}
        primaryButtonDisabled={deleting}
        danger
        onRequestSubmit={() => void remove()}
        onRequestClose={() => setConfirmDelete(false)}
        size="sm"
      >
        <p className="m-0 text-base text-typography-900" data-testid="idea-delete-dialog">
          {c.remove.body}
        </p>
      </Modal>

      <div className={`flex flex-col gap-4 pb-6 pt-4 ${alone ? ALONE : "px-4 md:px-6"}`}>
        {details && (
          <section
            aria-label={c.detailsTitle}
            data-testid="idea-details"
            // Beside the draft PRD the chat's column is too narrow for two.
            className={`grid grid-cols-1 items-start gap-4 ${drafting ? "" : "xl:grid-cols-[minmax(0,1fr)_320px]"}`}
          >
            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-col gap-3 border border-border-light bg-white p-4">
                <IdeaFacts idea={idea} />
                <span className="text-xs text-typography-700">
                  {c.captured(shortDate(idea.createdAt) ?? "")}
                </span>
              </div>
              <div className="flex flex-col gap-2">
                <h2 className="m-0 text-base font-semibold text-typography-900">{c.theirWords}</h2>
                <blockquote className="m-0 whitespace-pre-wrap border-l-4 border-primary-500 bg-white px-4 py-3 text-md leading-relaxed text-typography-900">
                  {idea.words}
                </blockquote>
                {idea.source === "spoken" && (
                  <p className="m-0 text-xs text-typography-700">{c.spokenNote}</p>
                )}
              </div>
              <IdeaPieces ideaId={idea.id} />
              <IdeaActivity ideaId={idea.id} />
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <InterviewMeasure metrics={interview.data?.metrics} />
              <div className="flex flex-col gap-2 border border-border-light bg-white p-4">
                <h2 className="m-0 text-sm font-semibold text-typography-900">{c.evidence}</h2>
                {links.length ? (
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {links.map(l => (
                      <li key={l.id} className="line-clamp-3 break-words text-sm" title={l.title}>
                        {mine.has(l.id) ? (
                          <IdeaLink
                            idea={{ id: l.id, title: l.title } as never}
                            className="text-primary-500 no-underline hover:underline"
                          >
                            {l.title}
                          </IdeaLink>
                        ) : (
                          <span className="text-typography-900">{l.title}</span>
                        )}
                        <span className="text-typography-700">
                          {" "}
                          · {l.ownerName ?? homeCopy.someone}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 text-sm text-typography-700">{c.noEvidence}</p>
                )}
              </div>
              <div className="flex flex-col gap-2 border border-border-light bg-white p-4">
                <h2 className="m-0 text-sm font-semibold text-typography-900">{c.similar}</h2>
                {similar.length ? (
                  <SimilarIdeas ideaId={idea.id} similar={similar} />
                ) : (
                  <p className="m-0 text-sm text-typography-700">{c.noSimilar}</p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* The conversation, and the case so far beside it, wrapping under it when narrow. */}
        <div className="flex flex-wrap items-start gap-6">
          <div className="min-w-0 flex-[999_1_520px]">
            {alone && idea.state === "in_interview" && (
              <p className="m-0 mb-4 text-sm text-typography-700" data-testid="idea-prd-coming">
                {od.draft.coming}
              </p>
            )}
            <IdeaInterview
              ideaId={idea.id}
              idea={idea}
              opportunityCode={code}
              similar={similar}
              draftLayout={drafting}
            />
          </div>
          {!checks && !drafting && (
            <div className="hidden min-w-0 max-w-[320px] flex-[1_1_280px] md:block lg:sticky lg:top-0">
              <CaseSoFar
                ideaId={idea.id}
                data={interview.data}
                loading={interview.isLoading}
                onRetry={
                  interview.isError && !interview.data && !isNotFound(interview.error)
                    ? interview.refetch
                    : undefined
                }
              />
            </div>
          )}
        </div>
      </div>
    </>,
    <InterviewComposer
      ideaId={idea.id}
      opportunityCode={code}
      idea={idea}
      draftLayout={drafting}
    />,
    !drafting && !code && draft && panelOpen && interview.data ? (
      <DraftPanel data={interview.data} onClose={() => setPanel(false)} />
    ) : undefined,
    split
      ? {
          open: panelOpen,
          draft: (
            <div className="flex flex-col gap-3 px-4 py-4 md:px-6">
              <div className="flex items-center justify-between lg:hidden">
                <span className="text-base font-semibold">{od.draft.title}</span>
                <button
                  type="button"
                  onClick={() => setPanel(false)}
                  className="min-h-9 border border-solid border-border-light bg-white px-3.5 text-sm"
                >
                  {od.draft.hide}
                </button>
              </div>
              <IdeaDraftDocument ideaId={idea.id} title={idea.title} />
            </div>
          ),
        }
      : undefined,
  );
};
