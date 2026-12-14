import React, { useState } from "react";

import { Link } from "react-router-dom";

import type { HubInterview } from "@api/productHubInterview";

import { draftCopy as c } from "../copy";
import { MakeOpportunity, SectionBody, draftSections, lookedAt } from "./IdeaDraft";

/** The query that opens an idea's chat with its Opportunity draft beside it (12-14). */
export const DRAFT_PANEL_PARAM = "draft";

const tone = {
  settled: "bg-success-50 text-success-700",
  confirm: "bg-primary-50 text-primary-600",
  needs_you: "bg-warning-50 text-warning-700",
  open: "bg-gray-100 text-typography-700",
} as const;

/** Whether the owner may make it an Opportunity now: every section settled, and it is theirs. */
export const draftReady = (data: HubInterview | undefined) =>
  !!data?.opportunityReady && !!data.canAcceptOpportunity;

/**
 * 12-14 (Gopi: "open recent chats as chats only … clicking that opens the draft as a panel with
 * make it an opportunity"): an idea in interview opens as its chat; its Opportunity draft opens
 * beside it, so the owner reads the draft and keeps answering without leaving the conversation.
 * The draft leads with where it stands, then each section in plain words, and "Make it an
 * Opportunity" stays at the bottom of the panel. The full page (comments in the margin) is a link
 * away.
 */
export const DraftPanel: React.FC<{ data: HubInterview; onClose: () => void }> = ({
  data,
  onClose,
}) => {
  const [making, setMaking] = useState(false);
  const sections = draftSections(data);
  const rail = data.checks;
  const ready = draftReady(data);
  const looked = lookedAt(data);
  const allSettled = !!rail && rail.total > 0 && rail.settled === rail.total;

  return (
    <aside
      aria-label={c.panel.title}
      data-testid="idea-draft-panel"
      className="flex h-full min-h-0 w-full flex-col border-0 border-l border-solid border-border-light bg-background-secondary"
    >
      <header className="flex shrink-0 items-center gap-3 border-0 border-b border-solid border-border-light bg-white px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="m-0 text-base font-semibold text-typography-900">{c.panel.title}</h2>
          {rail && (
            <span
              data-testid="idea-draft-panel-status"
              className={`self-start px-1.5 py-0.5 text-xs ${
                allSettled ? "bg-success-50 text-success-700" : "bg-gray-100 text-typography-700"
              }`}
            >
              {allSettled ? c.panel.allSettled : c.settled(rail.settled, rail.total)}
            </span>
          )}
        </div>
        <Link
          to={`?view=${c.panel.pageView}`}
          className="shrink-0 text-sm text-primary-500 underline"
          title={c.panel.openPageHint}
        >
          {c.panel.openPage}
        </Link>
        <button
          type="button"
          onClick={onClose}
          aria-label={c.panel.close}
          title={c.panel.close}
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent text-lg text-typography-700 hover:bg-background-secondary"
        >
          ×
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        <p className="m-0 text-sm text-typography-700">
          {ready ? c.panel.readyLead : allSettled ? c.panel.settledLead : c.panel.openLead}
        </p>
        <article className="flex flex-col border border-solid border-border-light bg-white">
          {sections.map(s => (
            <section
              key={s.id}
              aria-label={s.name}
              data-testid="idea-draft-section"
              className="border-0 border-b border-solid border-border-light px-4 py-3.5 last:border-b-0"
            >
              <header className="flex items-center gap-3">
                <h3 className="m-0 flex-1 text-sm font-semibold text-typography-900">{s.name}</h3>
                <span
                  data-testid="idea-draft-state"
                  className={`whitespace-nowrap px-1.5 py-0.5 text-xs ${tone[s.state]}`}
                >
                  {c.state[s.state]}
                </span>
              </header>
              <SectionBody rows={s.rows} marks={[]} />
              {/* The question is answered in the chat beside it: one place to answer. */}
              {s.questions.map(q => (
                <p
                  key={q.id}
                  data-testid="idea-draft-asked"
                  className="m-0 mt-2 border-0 border-l-2 border-solid border-warning-300 pl-2.5 text-sm text-typography-900"
                >
                  {c.panel.answerInChat(q.text)}
                </p>
              ))}
            </section>
          ))}
        </article>
        {looked.length > 0 && (
          <div
            aria-label={c.research}
            className="flex flex-col gap-1.5 border border-solid border-border-light bg-white px-3.5 py-3"
          >
            <span className="text-xs font-semibold text-success-700">
              {c.researched(looked.length)}
            </span>
            <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-typography-700">
              {looked.map(l => (
                <li key={l.id}>
                  {l.label}
                  {l.detail ? ` · ${l.detail}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {data.canAcceptOpportunity !== false && data.mine !== false && (
        <footer className="flex shrink-0 flex-col gap-1.5 border-0 border-t border-solid border-border-light bg-white px-4 py-3">
          <button
            type="button"
            data-testid="idea-draft-make"
            disabled={!ready}
            onClick={() => setMaking(true)}
            className="min-h-10 w-full cursor-pointer border-0 bg-primary-500 px-4 py-2 text-sm text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-typography-700"
          >
            {c.make}
          </button>
          {!ready && <span className="text-xs text-typography-700">{c.makeWaits}</span>}
        </footer>
      )}

      {making && (
        <MakeOpportunity
          ideaId={data.ideaId}
          sections={sections.length}
          onClose={() => setMaking(false)}
        />
      )}
    </aside>
  );
};

/**
 * In the chat, once every section is settled: the one next step, with the draft a click away.
 * Shown above the composer while the panel is closed.
 */
export const DraftReadyCard: React.FC<{ onOpen: () => void; onMake: () => void }> = ({
  onOpen,
  onMake,
}) => (
  <div
    data-testid="idea-draft-ready"
    className="flex flex-wrap items-center gap-3 border border-solid border-success-300 bg-success-50 px-4 py-3"
  >
    <span className="min-w-0 flex-1 text-sm text-typography-900">
      <strong className="font-semibold">{c.panel.readyCardTitle}</strong> {c.panel.readyCardBody}
    </span>
    <button
      type="button"
      onClick={onOpen}
      className="min-h-9 cursor-pointer border border-solid border-border-medium bg-white px-3.5 text-sm text-typography-900 hover:bg-background-secondary"
    >
      {c.panel.review}
    </button>
    <button
      type="button"
      onClick={onMake}
      className="min-h-9 cursor-pointer border-0 bg-primary-500 px-3.5 text-sm text-white hover:bg-primary-600"
    >
      {c.make}
    </button>
  </div>
);
