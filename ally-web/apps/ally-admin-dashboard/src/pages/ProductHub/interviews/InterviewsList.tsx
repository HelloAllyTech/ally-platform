import React, { useId } from "react";

import { Link, useLocation } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";

import { shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { interviewsCopy as c } from "./copy";
import {
  NOTES_VIEWS,
  type NotesView,
  canSeeInterviews,
  useInterviewNotes,
  useNotesView,
} from "./useInterviewNotes";

/** Whether the Interviews button belongs in the Hub's panel for the signed-in person. */
export const useCanSeeInterviews = (): boolean => {
  const { permissions, features } = useRoadmapAccess();
  return canSeeInterviews(permissions, features);
};

const chevron = (
  <svg
    width="12"
    height="12"
    viewBox="0 0 12 12"
    aria-hidden
    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
  >
    <path d="M2 4l4 4 4-4" fill="currentColor" className="text-typography-700" />
  </svg>
);

/**
 * The left panel's middle on Interviews (board HubInterviewNote): "Interviews" and "+ New note",
 * the view field (All notes, Mine) with its count, and the notes, newest first. Each row is who
 * was spoken to, then the date and who wrote it. On a phone the same list is the page itself
 * (board HubInterviewPhone), with "+ New note" as a full-width button under it.
 */
export const InterviewsList: React.FC<{ onNavigate?: () => void; phone?: boolean }> = ({
  onNavigate,
  phone = false,
}) => {
  const { notes, loaded, isError, refetch, canWrite, me, authorOf } = useInterviewNotes();
  const [view, setView] = useNotesView();
  const { pathname } = useLocation();
  const selectId = useId();

  const shown: Record<NotesView, typeof notes> = {
    all: notes,
    mine: notes.filter(n => me !== null && n.createdBy === me),
  };
  const rows = shown[view];

  let body: React.ReactNode;
  if (rows.length) {
    body = (
      <ul className="m-0 list-none p-0 py-1">
        {rows.map(n => {
          const to = hubPath.interviewNote(n.id);
          const open = pathname === to || pathname.startsWith(`${to}/`);
          const by = authorOf(n);
          return (
            <li key={n.id}>
              <Link
                to={to}
                onClick={onNavigate}
                aria-current={open ? "page" : undefined}
                data-testid="hub-interview-row"
                className={`block border-0 border-l-[3px] border-solid py-2.5 pl-[13px] pr-3.5 text-typography-900 no-underline ${
                  open
                    ? "border-primary-500 bg-primary-50"
                    : "border-transparent hover:bg-background-secondary"
                }`}
              >
                <span className="block truncate text-sm font-medium" title={n.title}>
                  {n.title}
                </span>
                <span className="mt-1 block truncate text-xs text-typography-700">
                  {[shortDate(n.createdAt), by].filter(Boolean).join(" · ")}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  } else if (isError && !loaded) {
    body = (
      <p className="m-0 px-4 py-3 text-sm text-typography-700">
        {c.failed}{" "}
        <button
          type="button"
          onClick={() => void refetch()}
          className="border-0 bg-transparent p-0 text-sm text-primary-500 underline"
        >
          {c.retry}
        </button>
      </p>
    );
  } else if (!loaded) {
    body = (
      <div className="px-4 py-3">
        <InlineLoading />
      </div>
    );
  } else {
    body = <p className="m-0 px-4 py-3 text-sm text-typography-700">{c.empty[view]}</p>;
  }

  return (
    <section
      data-testid="hub-interviews-list"
      aria-label={c.heading}
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-white"
    >
      {!phone && (
        <div className="flex shrink-0 items-center px-[18px] pb-2 pt-3.5">
          <h2 className="m-0 flex-1 text-xs font-semibold text-typography-700">{c.heading}</h2>
          {canWrite && (
            <Link
              to={hubPath.newInterviewNote()}
              onClick={onNavigate}
              className="text-sm text-primary-500 no-underline hover:text-primary-600"
            >
              {c.newNote}
            </Link>
          )}
        </div>
      )}
      <div
        className={`shrink-0 border-0 border-b border-solid border-border-light ${
          phone ? "px-3.5 py-2.5" : "px-4 pb-2.5"
        }`}
      >
        <div className="relative">
          <label htmlFor={selectId} className="sr-only">
            {c.viewLabel}
          </label>
          <select
            id={selectId}
            data-testid="hub-interviews-view"
            value={view}
            onChange={e => setView(e.target.value as NotesView)}
            className={`w-full cursor-pointer appearance-none border border-solid border-border-medium bg-background-secondary pl-2.5 pr-14 text-sm font-medium text-typography-900 ${
              phone ? "h-10" : "h-9"
            }`}
          >
            {NOTES_VIEWS.map(v => (
              <option key={v} value={v}>
                {c.views[v]}
              </option>
            ))}
          </select>
          {loaded && (
            <span
              className="pointer-events-none absolute right-7 top-1/2 -translate-y-1/2 text-xs text-typography-500"
              data-testid="hub-interviews-count"
            >
              {rows.length}
            </span>
          )}
          {chevron}
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto">{body}</div>
      {phone && canWrite && (
        <Link
          to={hubPath.newInterviewNote()}
          className="mx-3.5 mb-4 mt-2.5 block shrink-0 bg-primary-500 p-3 text-center text-md text-white no-underline"
        >
          {c.newNote}
        </Link>
      )}
    </section>
  );
};
