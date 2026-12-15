import React, { useRef, useState } from "react";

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
import { DraftMargin, type DraftSelection, useDraftNotes } from "./DraftMargin";
import { OWNER_DECIDES } from "./OwnerDecision";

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
/**
 * 12-14: what research read, each source once. Two passes both "Read your idea and what is settled
 * so far · 4 of 5 checks settled": the check counts are the Hub's bookkeeping, not what it read.
 */
export const lookedAt = (data: HubInterview) => {
  const seen = new Set<string>();
  return (data.researchSteps?.lines ?? [])
    .filter(l => l.source && l.status === "done")
    .map(l => ({
      ...l,
      detail: l.detail && !/\bchecks? settled\b/i.test(l.detail) ? l.detail : null,
    }))
    .filter(l => {
      const k = `${l.label}|${l.detail ?? ""}`.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
};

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

/** Where the selection toolbar sits, over the section the text was selected in. */
interface Picked {
  quote: string;
  pieceId: string;
  top: number;
  left: number;
}

export const IdeaDraft: React.FC<{ data: HubInterview }> = ({ data }) => {
  const [making, setMaking] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [selection, setSelection] = useState<DraftSelection | null>(null);
  const { notes, owner } = useDraftNotes(data.ideaId);
  const article = useRef<HTMLElement>(null);
  // An older ally-be sends no `mine`: only the owner could read it then.
  const mine = data.mine !== false;
  const marks = notes
    .filter(n => !n.resolvedAt && n.quote)
    .map(n => ({ quote: n.quote!, kind: n.kind }));

  // Select any text in a section: a small toolbar offers Ask the Hub and Comment (canvas "Draft").
  const onPick = () => {
    const sel = window.getSelection?.();
    const text = sel?.toString().replace(/\s+/g, " ").trim() ?? "";
    const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    const host = range?.commonAncestorContainer;
    const el = (host instanceof Element ? host : host?.parentElement)?.closest<HTMLElement>(
      "[data-piece-id]",
    );
    if (!text || text.length < 2 || !el || !range || !article.current) return setPicked(null);
    const box = range.getBoundingClientRect();
    const frame = article.current.getBoundingClientRect();
    setPicked({
      quote: text.slice(0, 1000),
      pieceId: el.dataset.pieceId ?? "",
      top: Math.max(0, box.top - frame.top - 44),
      left: Math.min(Math.max(0, box.left - frame.left), frame.width - 200),
    });
  };
  const choose = (kind: "hub" | "comment") => {
    if (!picked) return;
    setSelection({ kind, quote: picked.quote, pieceId: picked.pieceId || null });
    setPicked(null);
    window.getSelection?.()?.removeAllRanges();
  };
  const sections = draftSections(data);
  const rail = data.checks;
  const questions = data.batch ?? [];
  const firstAsk = sections.find(s => s.questions.length);
  const ready = !!data.opportunityReady && !!data.canAcceptOpportunity;
  const looked = lookedAt(data);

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
        {mine && (
          <Link to={`${hubPath.idea(data.ideaId)}?draft=1`} className="text-primary-500 underline">
            {c.openChat}
          </Link>
        )}
        <span className="flex-1" />
        {!mine && (
          <span data-testid="idea-draft-owner" className="text-xs text-typography-700">
            {c.ownersDraft(owner?.name ?? null)}
          </span>
        )}
        {mine && !OWNER_DECIDES && (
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
        )}
      </div>

      <div className="flex flex-1 gap-5 px-4 py-4 md:px-6">
        <article
          ref={article}
          aria-label={c.title}
          onMouseUp={onPick}
          onKeyUp={e => e.shiftKey && onPick()}
          className="relative flex min-w-0 max-w-[860px] flex-1 flex-col border border-solid border-border-light bg-white"
        >
          {picked && (
            <div
              role="toolbar"
              aria-label={c.margin.selection}
              data-testid="draft-selection"
              onMouseUp={e => e.stopPropagation()}
              style={{ top: picked.top, left: picked.left }}
              className="absolute z-20 flex gap-0.5 bg-gray-900 p-1 shadow-lg"
            >
              <button
                type="button"
                onClick={() => choose("hub")}
                className="h-8 cursor-pointer border-0 bg-gray-700 px-2.5 text-xs text-white hover:bg-gray-600"
              >
                {c.margin.askHub}
              </button>
              <button
                type="button"
                onClick={() => choose("comment")}
                className="h-8 cursor-pointer border-0 bg-transparent px-2.5 text-xs text-white hover:bg-gray-700"
              >
                {c.margin.comment}
              </button>
            </div>
          )}
          {sections.map(s => (
            <section
              key={s.id}
              id={SECTION_ID(s.id)}
              aria-label={s.name}
              data-testid="idea-draft-section"
              data-piece-id={s.id}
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
              <SectionBody rows={s.rows} marks={marks} />
              {s.questions.length > 0 &&
                (mine ? (
                  <div className="mt-3 border border-solid border-warning-300">
                    <RoundOneByOne ideaId={data.ideaId} batch={s.questions} />
                  </div>
                ) : (
                  <p
                    data-testid="idea-draft-asked"
                    className="m-0 mt-2 text-sm text-typography-700"
                  >
                    {c.askedOwner(s.questions[0].text)}
                  </p>
                ))}
            </section>
          ))}
        </article>
        <DraftMargin
          ideaId={data.ideaId}
          notes={notes}
          order={sections.map(x => x.id)}
          selection={selection}
          onDone={() => setSelection(null)}
          research={
            looked.length > 0 ? (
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
            ) : null
          }
        />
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

/** The text with every open note's quote in it marked (blue: asked the Hub; yellow: a comment). */
export const marked = (
  text: string,
  marks: { quote: string; kind: "hub" | "comment" }[],
): React.ReactNode => {
  const hits = marks
    .map(m => ({ ...m, at: text.indexOf(m.quote) }))
    .filter(m => m.at >= 0)
    .sort((a, b) => a.at - b.at);
  if (!hits.length) return text;
  const out: React.ReactNode[] = [];
  let from = 0;
  for (const h of hits) {
    if (h.at < from) continue;
    out.push(text.slice(from, h.at));
    out.push(
      <mark
        key={h.at}
        className={`text-typography-900 ${h.kind === "hub" ? "bg-primary-100" : "bg-warning-100"}`}
      >
        {h.quote}
      </mark>,
    );
    from = h.at + h.quote.length;
  }
  out.push(text.slice(from));
  return out;
};

/** One statement of a section: what it says, the checks it answers, and where it came from. */
export interface DraftLine {
  text: string;
  headings: string[];
  chips: string[];
  confirm: boolean;
}

const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * 12-14: a section as a reader reads it. Each statement once (the idea's own sentence settled four
 * checks and was printed four times), under the plain headings of every check it answers, with its
 * sources; then what is still needed, asked as a question.
 */
export const draftLines = (rows: HubCheckRow[]): { said: DraftLine[]; open: string[] } => {
  const said: DraftLine[] = [];
  const byText = new Map<string, DraftLine>();
  for (const r of rows) {
    if (!r.quote) continue;
    const heading = c.checks[r.key]?.heading ?? r.label;
    const k = norm(r.quote);
    const line = byText.get(k);
    if (line) {
      if (!line.headings.includes(heading)) line.headings.push(heading);
      for (const chip of r.chips) if (!line.chips.includes(chip)) line.chips.push(chip);
      line.confirm = line.confirm || r.status === "confirm";
      continue;
    }
    const fresh = {
      text: r.quote,
      headings: [heading],
      chips: [...r.chips],
      confirm: r.status === "confirm",
    };
    byText.set(k, fresh);
    said.push(fresh);
  }
  const open = rows
    .filter(r => !r.quote)
    .map(r => c.checks[r.key]?.ask ?? `${r.label.charAt(0).toUpperCase()}${r.label.slice(1)}`)
    .filter((q, i, all) => all.indexOf(q) === i);
  return { said, open };
};

export const SectionBody: React.FC<{
  rows: HubCheckRow[];
  marks: { quote: string; kind: "hub" | "comment" }[];
}> = ({ rows, marks }) => {
  const { said, open } = draftLines(rows);
  return (
    <div className="mt-2 flex flex-col gap-3">
      {said.map(l => (
        <div key={norm(l.text)} data-testid="idea-draft-line">
          <p className="m-0 text-xs font-semibold text-typography-700">{l.headings.join(" · ")}</p>
          <p className="m-0 mt-0.5 font-serif text-sm leading-relaxed text-typography-900">
            {marked(l.text, marks)}
          </p>
          {(l.chips.length > 0 || l.confirm) && (
            <p className="m-0 mt-0.5 text-xs text-typography-700">
              {[...l.chips, l.confirm ? c.toConfirm : null].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
      ))}
      {open.map(q => (
        <p key={q} data-testid="idea-draft-open" className="m-0 text-sm text-typography-700">
          {c.stillNeeded(q)}
        </p>
      ))}
    </div>
  );
};

/** "Make it an Opportunity" (canvas "Draft · Make it an Opportunity"): what the Hub checked, then accept. */
export const MakeOpportunity: React.FC<{
  ideaId: string;
  sections: number;
  onClose: () => void;
}> = ({ ideaId, sections, onClose }) => {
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
