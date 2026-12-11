import React, { useState } from "react";

import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Modal } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage, isHubConflict } from "@api/productHub";
import {
  type HubCheckRow,
  type HubInterview,
  type HubQuestionCard,
  useAcceptHubOpportunityMutation,
} from "@api/productHubInterview";

import { draftCopy as c } from "../copy";
import { hubPath } from "../hubRoutes";
import { RoundOneByOne } from "./AnswerFirst";

/**
 * An idea in interview as its draft PRD (revamp R5, canvas "Draft" and "Draft · Make it an
 * Opportunity"): a section per piece the idea's type needs, each with what is settled so far, its
 * sources and where it stands (Settled, Proposed · confirm or edit, Needs you, Open). A question
 * waiting on the owner is asked inside its section. "Make it an Opportunity" is the owner's accept
 * (chunk 10s) once every section is settled, after a short check. The chat stays a click away.
 *
 * Ask the Hub and Comment in the margin (R6) are not built yet, so the margin holds only what
 * research looked at.
 */
export type SectionState = "settled" | "confirm" | "needs_you" | "open";

export interface DraftSection {
  id: string;
  name: string;
  state: SectionState;
  rows: HubCheckRow[];
  questions: HubQuestionCard[];
}

/**
 * Whether the idea has a draft to show: it is in interview, research isn't running (the chat shows
 * that live), and something is written or asked. Until then the chat is the page.
 */
export const hasDraft = (data: HubInterview | undefined) =>
  !!data &&
  data.ideaState === "in_interview" &&
  !data.working &&
  !!data.checks?.rows.length &&
  (data.checks.rows.some(r => r.quote) || !!data.batch?.length);

/** The draft's sections, in the interview's turn order, from what the interview serves. */
export const draftSections = (data: HubInterview): DraftSection[] => {
  const rows = data.checks?.rows ?? [];
  const waiting = data.batch ?? [];
  return data.pieces
    .filter(p => p.needed !== false && p.status !== "not_needed")
    .map(p => {
      const mine = rows.filter(r => r.pieceId === p.id || r.piece === p.name);
      const questions = waiting.filter(q => q.piece === p.name);
      let state: SectionState = "open";
      if (p.state === "locked") state = "settled";
      else if (questions.length || mine.some(r => r.status === "needs_you")) state = "needs_you";
      else if (mine.some(r => r.status === "confirm")) state = "confirm";
      else if (mine.length && mine.every(r => r.status === "settled")) state = "settled";
      return { id: p.id, name: p.name, state, rows: mine, questions };
    });
};

const tone: Record<SectionState, string> = {
  settled: "bg-success-50 text-success-700",
  confirm: "bg-primary-50 text-primary-600",
  needs_you: "bg-warning-50 text-warning-700",
  open: "bg-gray-100 text-typography-700",
};

const SECTION_ID = (id: string) => `draft-${id}`;

export const IdeaDraft: React.FC<{ data: HubInterview }> = ({ data }) => {
  const [making, setMaking] = useState(false);
  const sections = draftSections(data);
  const rail = data.checks;
  const questions = data.batch ?? [];
  const firstAsk = sections.find(s => s.questions.length);
  const ready = !!data.opportunityReady && !!data.canAcceptOpportunity;
  const looked = (data.researchSteps?.lines ?? []).filter(l => l.source && l.status === "done");

  return (
    <div data-testid="idea-draft" className="flex min-h-full flex-col bg-background-secondary">
      <div
        data-testid="idea-draft-bar"
        className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-0 border-b border-solid border-border-light bg-white px-4 py-2 text-sm md:px-6"
      >
        {rail && (
          <span
            data-testid="idea-draft-settled"
            className={`px-1.5 py-0.5 text-xs ${
              rail.settled === rail.total
                ? "bg-success-50 text-success-700"
                : "bg-gray-100 text-typography-700"
            }`}
          >
            {c.settled(rail.settled, rail.total)}
          </span>
        )}
        {firstAsk && (
          <a
            href={`#${SECTION_ID(firstAsk.id)}`}
            onClick={e => {
              e.preventDefault();
              document
                .getElementById(SECTION_ID(firstAsk.id))
                ?.scrollIntoView?.({ block: "start", behavior: "smooth" });
            }}
            className="text-primary-500 underline"
          >
            {c.questions(questions.length)}
          </a>
        )}
        <Link to="?view=chat" className="text-primary-500 underline">
          {c.openChat}
        </Link>
        <span className="flex-1" />
        <button
          type="button"
          data-testid="idea-draft-make"
          disabled={!ready}
          title={ready ? undefined : c.makeWaits}
          onClick={() => setMaking(true)}
          className="cursor-pointer border-0 bg-primary-500 px-4 py-2 text-sm text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-typography-700"
        >
          {c.make}
        </button>
      </div>

      <div className="flex flex-1 gap-5 px-4 py-4 md:px-6">
        <article
          aria-label={c.title}
          className="flex min-w-0 max-w-[860px] flex-1 flex-col border border-solid border-border-light bg-white"
        >
          {sections.map(s => (
            <section
              key={s.id}
              id={SECTION_ID(s.id)}
              aria-label={s.name}
              data-testid="idea-draft-section"
              className="scroll-mt-14 border-0 border-b border-solid border-border-light px-5 py-4 last:border-b-0"
            >
              <header className="flex items-center gap-3">
                <h2 className="m-0 flex-1 text-base font-semibold text-typography-900">{s.name}</h2>
                <span
                  data-testid="idea-draft-state"
                  className={`whitespace-nowrap px-1.5 py-0.5 text-xs ${tone[s.state]}`}
                >
                  {c.state[s.state]}
                </span>
              </header>
              <SectionBody rows={s.rows} />
              {s.questions.length > 0 && (
                <div className="mt-3 border border-solid border-warning-300">
                  <RoundOneByOne ideaId={data.ideaId} batch={s.questions} />
                </div>
              )}
            </section>
          ))}
        </article>
        {looked.length > 0 && (
          <aside
            aria-label={c.research}
            className="hidden w-[260px] shrink-0 self-start border border-solid border-border-light bg-white px-3.5 py-3 text-sm lg:block"
          >
            <p className="m-0 font-semibold text-success-700">{c.researched(looked.length)}</p>
            <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0 text-xs text-typography-700">
              {looked.map(l => (
                <li key={l.id}>
                  {l.label}
                  {l.detail ? ` · ${l.detail}` : ""}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>

      {making && (
        <MakeOpportunity
          ideaId={data.ideaId}
          sections={sections.length}
          onClose={() => setMaking(false)}
        />
      )}
    </div>
  );
};

/** What a section says so far: each settled or proposed line with its sources, then what's open. */
const SectionBody: React.FC<{ rows: HubCheckRow[] }> = ({ rows }) => {
  const said = rows.filter(r => r.quote);
  const open = rows.filter(r => !r.quote);
  return (
    <div className="mt-1.5 flex flex-col gap-2">
      {said.map(r => (
        <div key={r.key}>
          <p className="m-0 font-serif text-base leading-relaxed text-typography-900">{r.quote}</p>
          {(r.chips.length > 0 || r.status === "confirm") && (
            <p className="m-0 mt-0.5 text-xs text-typography-700">
              {[...r.chips, r.status === "confirm" ? c.toConfirm : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
      ))}
      {open.map(r => (
        <p key={r.key} className="m-0 text-sm text-typography-700">
          {c.stillOpen(r.label)}
        </p>
      ))}
    </div>
  );
};

/** "Make it an Opportunity" (canvas "Draft · Make it an Opportunity"): what the Hub checked, then accept. */
const MakeOpportunity: React.FC<{ ideaId: string; sections: number; onClose: () => void }> = ({
  ideaId,
  sections,
  onClose,
}) => {
  const [accept, accepting] = useAcceptHubOpportunityMutation();
  const navigate = useNavigate();
  const go = () =>
    accept(ideaId)
      .unwrap()
      .then(out => {
        toast.success(c.made(out.code));
        navigate(hubPath.opportunity(out.code));
      })
      .catch(e => {
        onClose();
        toast.error(isHubConflict(e) ? c.changed : hubErrorMessage(e, c.makeFailed));
      });
  return (
    <Modal
      open
      onRequestClose={onClose}
      modalHeading={c.make}
      primaryButtonText={accepting.isLoading ? c.making : c.make}
      secondaryButtonText={c.notYet}
      primaryButtonDisabled={accepting.isLoading}
      onRequestSubmit={() => void go()}
      size="sm"
    >
      <div data-testid="idea-draft-make-dialog" className="flex flex-col gap-3 text-sm">
        <p className="m-0 text-typography-900">{c.makeWhat}</p>
        <div className="bg-background-secondary px-3 py-2.5">
          <p className="m-0 text-xs font-semibold text-typography-700">{c.hubChecked}</p>
          <p className="m-0 mt-1 text-success-700">✓ {c.allSettled(sections)}</p>
        </div>
      </div>
    </Modal>
  );
};
