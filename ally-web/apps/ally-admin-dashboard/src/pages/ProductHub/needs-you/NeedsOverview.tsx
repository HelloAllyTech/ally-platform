import React, { useEffect, useRef } from "react";

import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { type HubNeedsYou, useReadHubUpdatesMutation } from "@api/productHubNeedsYou";

import { decisionCardCopy as dc, needsYouCopy as c } from "../copy";
import { hubPath } from "../hubRoutes";
import { useHubSignedIn } from "../useHubSignedIn";
import { useReadOne } from "./needsLocal";
import {
  MarkReadButton,
  NEEDS_DECISION_PARAM,
  NEEDS_QUESTION_PARAM,
  decisionCode,
  decisionTitle,
  splitNeeds,
  updateHref,
} from "./needsModel";
import { type WaitingCard, useWaitingCards } from "./useWaitingCards";

const q = c.line;
const age = (iso: string | null) => c.ago(iso).replace(" ago", "");

/** One waiting item as a row of the list (canvas board 3). */
export interface QueueRow {
  id: string;
  type: WaitingCard["type"];
  title: string;
  meta: string;
  why: string | null;
  at: string | null;
  /** 12-14: where the row opens when not the focused queue (my own idea's question: its chat). */
  to?: string;
}

/** What each waiting item says in the list: its question, where it comes from, and why me. */
export const queueRows = (data: HubNeedsYou, me: number | null = null): Map<string, QueueRow> => {
  const rows = new Map<string, QueueRow>();
  for (const i of data.items)
    rows.set(i.id, {
      id: i.id,
      type: "question",
      title: i.question.text,
      meta: [i.ideaTitle, i.piece ? q.forPiece(i.piece.name) : null].filter(Boolean).join(" · "),
      why: i.sentBack
        ? c.overview.sentBackBy(i.from.name ?? c.someone)
        : q.passedBy(i.from.name ?? c.someone, i.from.note),
      at: i.heldSince,
      to: questionHref(i, me),
    });
  for (const b of data.betDecisions ?? [])
    rows.set(b.id, {
      id: b.id,
      type: "decision",
      title: dc.needs.betTitle,
      meta: b.ideaTitle,
      why: b.reason || null,
      at: b.createdAt,
    });
  for (const u of splitNeeds(data).decisions) {
    const code = decisionCode(u);
    rows.set(u.id, {
      id: u.id,
      type: "decision",
      title: code ? dc.leader.question(code) : u.text,
      meta: [code, decisionTitle(u)].filter(Boolean).join(" · "),
      why: code ? q.leaderWhy : null,
      at: u.createdAt,
    });
  }
  return rows;
};

/**
 * 12-14: a question on my own idea (one I passed on that came back) opens in the idea's chat,
 * where the rest of the conversation and its draft are; one passed to me opens on its own.
 */
export const questionHref = (item: HubNeedsYou["items"][number], me: number | null): string =>
  me !== null && item.owner?.userId === me
    ? hubPath.idea(item.ideaId)
    : queueHref({ id: item.id, type: "question" });

/** The link that opens one item on its own. */
export const queueHref = (row: Pick<QueueRow, "id" | "type">) =>
  `${hubPath.needsYou()}?${
    row.type === "question" ? NEEDS_QUESTION_PARAM : NEEDS_DECISION_PARAM
  }=${encodeURIComponent(row.id)}`;

/**
 * Needs you (revamp R3, canvas board 3): what only you can answer as a list, oldest first, with
 * "Start with the first →"; each row opens on its own under a "Question 1 of N" bar with Back to
 * the list and Skip to next, and the next ones on the right. Answering there folds the card to
 * "✓ Answered: … · Undo" (its send waits `UNDO_MS` [FP-1425]) and moves you to the next one. The
 * updates follow the list, one line each, ✓ to mark read.
 *
 * Until the PRD page (R5) can hold a question at its section, a question is answered here, on
 * the shared card, not "in the PRD" as the board draws it.
 */
export const NeedsOverview: React.FC<{ data: HubNeedsYou; stale?: React.ReactNode }> = ({
  data,
  stale,
}) => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const lit = params.get(NEEDS_DECISION_PARAM) ?? params.get(NEEDS_QUESTION_PARAM);
  const { userId: me } = useHubSignedIn();
  const rows = queueRows(data, me);

  // Answering moves on to the next one still open (or back to the list after the last).
  const openRef = useRef<WaitingCard[]>([]);
  const { open, isAnswered, answeredLines, items } = useWaitingCards(data, "oldest", id => {
    const list = openRef.current;
    const at = list.findIndex(i => i.id === id);
    const next = list[at + 1] ?? list.find(i => i.id !== id);
    navigate(next ? queueHref(next) : hubPath.needsYou(), { replace: true });
  });
  openRef.current = open;

  const focusAt = lit ? open.findIndex(i => i.id === lit) : -1;
  const answeredHere = !!lit && isAnswered(lit);

  return focusAt >= 0 || answeredHere ? (
    <QueueFocus
      items={items}
      open={open}
      at={focusAt}
      rows={rows}
      answeredLines={answeredLines}
      isAnswered={isAnswered}
    />
  ) : (
    <div
      data-testid="needs-overview"
      className="flex max-w-[1000px] flex-col gap-3.5 px-4 pb-6 pt-4 md:px-6 md:pt-5"
    >
      {stale}
      {answeredLines}
      {/* 12-14: an empty Questions tab says so, instead of only an empty Updates box. */}
      {open.length === 0 && (
        <p
          data-testid="needs-no-questions"
          className="m-0 border border-solid border-border-light bg-white px-4 py-3 text-sm text-typography-700"
        >
          {c.noQuestions}
        </p>
      )}
      {open.length > 0 && (
        <>
          <div className="flex items-center gap-3">
            <span className="bg-gray-900 px-3 py-1.5 text-sm font-medium text-white">
              {q.open(open.length)}
            </span>
            <span className="flex-1" />
            <Link
              to={queueHref(open[0])}
              data-testid="needs-start"
              className="bg-primary-500 px-4 py-2 text-sm text-white no-underline hover:bg-primary-600"
            >
              {q.start}
            </Link>
          </div>
          <ul
            data-testid="needs-list"
            className="m-0 list-none border border-solid border-border-light bg-white p-0"
          >
            {open.map(i => {
              const row = rows.get(i.id);
              if (!row) return null;
              return (
                <li
                  key={i.id}
                  data-testid="needs-row"
                  className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-0 border-b border-solid border-border-light px-4 py-3 last:border-b-0 md:flex-nowrap"
                >
                  {/* 12-15: on a phone the question takes the line; its age and Answer go under it. */}
                  <span className="flex min-w-0 flex-1 basis-full flex-col gap-0.5 md:basis-auto">
                    <Link
                      to={row.to ?? queueHref(row)}
                      className="break-words text-base font-medium text-typography-900 no-underline hover:underline"
                    >
                      {row.title}
                    </Link>
                    {row.meta && (
                      <span className="truncate text-xs text-typography-700" title={row.meta}>
                        {row.meta}
                      </span>
                    )}
                    {row.why && <span className="text-xs text-warning-600">{row.why}</span>}
                  </span>
                  <span className="flex-1 text-xs text-typography-700 md:w-20 md:flex-none md:shrink-0">
                    {age(row.at)}
                  </span>
                  <Link
                    to={row.to ?? queueHref(row)}
                    className="shrink-0 text-sm text-primary-500 no-underline hover:underline"
                  >
                    {q.answer}
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="m-0 text-xs text-typography-700">{q.note}</p>
        </>
      )}
      <NeedsUpdates data={data} />
    </div>
  );
};

/** One item on its own (board 3, "Needs you · Question 1 of 3"), the next ones on the right. */
const QueueFocus: React.FC<{
  items: WaitingCard[];
  open: WaitingCard[];
  at: number;
  rows: Map<string, QueueRow>;
  answeredLines: React.ReactNode[];
  isAnswered: (id: string) => boolean;
}> = ({ items, open, at, rows, answeredLines, isAnswered }) => {
  const { key: visit } = useLocation();
  const current = at >= 0 ? open[at] : null;
  const next = current ? open[at + 1] : undefined;
  const after = open.slice(at + 1, at + 4);
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [visit]);

  return (
    <div data-testid="needs-focus" className="flex min-h-full flex-col">
      <div
        data-testid="needs-bar"
        className="sticky top-0 z-10 flex h-10 shrink-0 items-center gap-3 whitespace-nowrap bg-gray-900 px-4 text-sm text-white sm:gap-4 md:px-6"
      >
        <span className="hidden font-semibold sm:inline">{q.bar}</span>
        {current && (
          <>
            <span>{q.step(current.type, at + 1, open.length)}</span>
            <span aria-hidden className="hidden gap-1 sm:flex">
              {open.map((i, n) => (
                <span
                  key={i.id}
                  className={`h-[3px] w-5 ${n <= at ? "bg-white" : "bg-gray-500"}`}
                />
              ))}
            </span>
          </>
        )}
        <span className="flex-1" />
        <Link
          to={hubPath.needsYou()}
          aria-label={q.backLabel}
          className="text-white no-underline hover:underline"
        >
          <span className="sm:hidden" aria-hidden>
            ←
          </span>
          <span className="hidden sm:inline">{q.back}</span>
        </Link>
        {next && (
          <Link
            to={queueHref(next)}
            replace
            className="font-semibold text-white no-underline hover:underline"
          >
            {q.skip}
          </Link>
        )}
      </div>
      <div className="flex flex-1 gap-5 bg-background-secondary px-4 py-4 md:px-6">
        <main className="flex min-w-0 max-w-[860px] flex-1 flex-col gap-3">
          {answeredLines}
          {/* Every card stays mounted (hidden) so Undo brings it back as it was. */}
          {items.map(i => (
            <div key={`${i.type}-${i.id}`} hidden={i.id !== current?.id || isAnswered(i.id)}>
              {i.node(true)}
            </div>
          ))}
          {!current && (
            <p
              role="status"
              className="m-0 border border-solid border-border-light bg-white px-4 py-3 text-sm text-typography-900"
            >
              {q.allDone}
            </p>
          )}
        </main>
        {after.length > 0 && (
          <aside
            aria-label={q.upNext}
            data-testid="needs-up-next"
            className="hidden w-[260px] shrink-0 self-start border border-solid border-border-light bg-white px-3.5 py-3 lg:block"
          >
            <h2 className="m-0 mb-1.5 text-xs font-semibold text-typography-700">{q.upNext}</h2>
            <ol className="m-0 flex list-none flex-col gap-1 p-0">
              {after.map((i, n) => (
                <li key={i.id} className="text-sm">
                  <Link
                    to={queueHref(i)}
                    replace
                    className="text-typography-900 no-underline hover:underline"
                  >
                    {at + n + 2} · {rows.get(i.id)?.title}
                  </Link>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>
    </div>
  );
};

/**
 * The updates on what you raised or lead, one line each: the title goes to the idea or
 * Opportunity, ✓ marks it read in place, and Mark all read clears them.
 */
const NeedsUpdates: React.FC<{ data: HubNeedsYou }> = ({ data }) => {
  const { userId: me } = useHubSignedIn();
  const { readIds, markRead } = useReadOne(me);
  const [readAll, readingAll] = useReadHubUpdatesMutation();
  const { updates } = splitNeeds(data);
  const shownUpdates = updates.filter(u => !readIds.has(u.id));
  // 12-14: no box at all when nothing is new ("Updates · 0 · No updates yet" read as the page).
  if (shownUpdates.length === 0) return null;
  return (
    <section
      aria-label={c.updates}
      className="border border-solid border-border-light bg-white"
      data-testid="needs-updates"
    >
      <div className="flex items-center gap-2.5 px-4 py-2.5">
        <h2 className="m-0 flex-1 text-sm font-semibold text-typography-900">
          {dc.needs.updatesTitle(shownUpdates.length)}
        </h2>
        {shownUpdates.length > 0 && (
          <button
            type="button"
            disabled={readingAll.isLoading}
            className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50"
            onClick={() => {
              shownUpdates.forEach(u => markRead(u.id));
              void readAll()
                .unwrap()
                .catch(e => toast.error(hubErrorMessage(e, c.failed)));
            }}
          >
            {dc.needs.markAllRead}
          </button>
        )}
      </div>
      {shownUpdates.length === 0 ? (
        <p className="m-0 border-0 border-t border-solid border-border-light px-4 py-2.5 text-base text-typography-700">
          {c.noUpdates}
        </p>
      ) : (
        shownUpdates.map(u => {
          const to = updateHref(u);
          const words = (
            <span
              className={`break-words ${u.unread ? "font-medium" : ""}`}
              title={u.text}
              data-testid="needs-overview-update"
            >
              {u.text}
            </span>
          );
          return (
            <div
              key={u.id}
              className="flex items-center gap-3 border-0 border-t border-solid border-border-light px-4 py-2.5 text-base"
            >
              <span
                aria-hidden
                className={`size-2 shrink-0 rounded-full ${u.unread ? "bg-primary-500" : "bg-gray-300"}`}
              />
              <span className="min-w-0 flex-1 text-typography-900">
                {to ? (
                  <Link to={to} className="text-typography-900 no-underline hover:underline">
                    {words}
                  </Link>
                ) : (
                  words
                )}
              </span>
              <span className="whitespace-nowrap text-xs text-typography-500">
                {age(u.createdAt)}
              </span>
              <MarkReadButton size="md" onClick={() => markRead(u.id)} />
            </div>
          );
        })
      )}
    </section>
  );
};
