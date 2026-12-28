import React from "react";

import { Link } from "react-router-dom";

import type { HubNote, HubNoteStep } from "@api/productHubNotes";

import { shortDateTime } from "../copy";
import { hubPath } from "../hubRoutes";
import { noteJourneyCopy as c, type StepOf } from "./noteJourneyCopy";
import { NoteStatusTag } from "./NoteStatusTag";

const linkCls = "text-primary-500 underline";
const subCls = "m-0 text-sm text-typography-700";

/** The notes grouped with this one, folded: who wrote each, when, and their words. */
const OtherNotes: React.FC<{ others: StepOf<"grouped">["others"] }> = ({ others }) =>
  others.length === 0 ? null : (
    <details className="text-sm">
      <summary className="cursor-pointer text-primary-500">{c.others(others.length)}</summary>
      <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
        {others.map(o => (
          <li
            key={o.id}
            className="border-0 border-l-2 border-solid border-border-light py-0.5 pl-3"
          >
            <p className="m-0 text-xs text-typography-700">
              {o.authorName ?? "Someone"} · {shortDateTime(o.createdAt)}
            </p>
            <Link
              to={hubPath.note(o.id)}
              className="line-clamp-4 whitespace-pre-wrap break-words text-typography-900 no-underline hover:underline"
            >
              {o.body}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );

/** What someone wrote, and who else can read it. */
const Quoted: React.FC<{ words: string; who: string }> = ({ words, who }) => (
  <>
    <blockquote className="m-0 whitespace-pre-wrap break-words border-0 border-l-2 border-solid border-border-light pl-3 text-sm text-typography-900">
      {words}
    </blockquote>
    <p className="m-0 text-xs text-typography-700">{who}</p>
  </>
);

/** One step's line, and what goes under it. */
const StepText: React.FC<{ step: HubNoteStep; note: HubNote }> = ({ step, note }) => {
  const mine = note.mine !== false;
  const line = (main: React.ReactNode, sub?: React.ReactNode) => (
    <>
      <p className="m-0 break-words text-base text-typography-900">{main}</p>
      {sub}
    </>
  );
  switch (step.kind) {
    case "posted":
      return line(
        (note.oldRoadmapCode ? c.suggested : c.posted)(
          mine ? "You" : (note.authorName ?? "Someone"),
        ),
      );
    case "read":
      return line(c.read);
    case "grouped":
      return line(
        <>
          {c.grouped(step.others.length)}
          <strong className="font-semibold">{step.topic}</strong>
        </>,
        <OtherNotes others={step.others} />,
      );
    case "not_enough":
      return line(c.notEnough, <p className={subCls}>{c.waited}</p>);
    case "bug":
      return line(c.bug);
    case "bug_reported":
      return line(
        <>
          {c.bugReported(step.by)}
          {step.reportId && (
            <>
              {" "}
              <Link to={hubPath.bugReport(step.reportId)} className={linkCls}>
                {c.openReport}
              </Link>
            </>
          )}
        </>,
      );
    case "not_a_bug":
      return line(c.notABug(step.by));
    case "passed":
      return line(c.passed);
    case "not_written":
      return line(c.triedTo(c.problems[step.why] ?? c.problems.unfinished));
    case "left_out":
      return line(c.leftOut(c.problems[step.why] ?? c.problems.unfinished));
    case "shortlisted":
      return line(
        <>
          {c.shortlisted}
          {step.title}
        </>,
      );
    case "asked":
      return line(c.asked, <p className={subCls}>{step.missing}</p>);
    case "no_answer":
      return line(c.noAnswer, <p className={subCls}>{step.missing}</p>);
    case "not_a_problem":
      return line(
        c.notAProblem(step.by),
        step.words && <Quoted words={step.words} who={c.answerPrivate(mine)} />,
      );
    case "same_as":
      return line(
        <>
          {c.sameAs(step.by)}
          <Link to={hubPath.opportunity(step.code)} className={linkCls}>
            {step.title ?? step.code}
          </Link>
        </>,
      );
    case "proposed":
      return line(
        <>
          {c.proposed}
          {step.draftId ? (
            <Link to={hubPath.generatedDraft(step.draftId)} className={linkCls}>
              {step.title}
            </Link>
          ) : (
            step.title
          )}
        </>,
        <p className={subCls}>{c.sources(mine, step.sources)}</p>,
      );
    case "accepted":
      return line(
        <>
          {c.accepted(step.by)}
          {step.code && (
            <>
              {c.onRoadmap}
              <Link to={hubPath.opportunity(step.code)} className={linkCls}>
                {step.code}
              </Link>
            </>
          )}
        </>,
      );
    case "moved":
      return line(
        <>
          {c.moved(step.by)}
          <Link to={hubPath.opportunity(step.code)} className={linkCls}>
            {step.code}
          </Link>
        </>,
      );
    case "building":
      return line(c.building, step.leader && <p className={subCls}>{c.ledBy(step.leader)}</p>);
    case "released":
      return line(c.released);
    case "declined":
      return line(
        c.declined(step.by),
        step.reason && <Quoted words={step.reason} who={c.reasonPrivate(mine)} />,
      );
    case "stopped":
      return line(c.stopped);
    default:
      return null;
  }
};

const KNOWN = new Set<HubNoteStep["kind"]>([
  "posted",
  "read",
  "grouped",
  "not_enough",
  "bug",
  "bug_reported",
  "not_a_bug",
  "passed",
  "not_written",
  "left_out",
  "shortlisted",
  "asked",
  "no_answer",
  "not_a_problem",
  "same_as",
  "proposed",
  "accepted",
  "moved",
  "building",
  "released",
  "declined",
  "stopped",
]);

/**
 * What happened to a note (12-24, owner; canvas "Product Hub · design" › "A note's journey"): the
 * steps the system took on it, oldest first with their dates, where it stands, and what comes next.
 */
export const NoteJourney: React.FC<{ note: HubNote }> = ({ note }) => {
  const journey = note.journey;
  if (!journey) return null;
  // A step this admin doesn't know yet (a newer ally-be) is left out.
  const steps = journey.steps.filter(s => KNOWN.has(s.kind));
  const next = c.comes(journey, note.mine !== false, !!note.oldRoadmapCode);
  return (
    <section
      aria-labelledby="hub-note-journey"
      data-testid="note-journey"
      className="flex flex-col gap-4 border border-solid border-border-light bg-white px-5 py-5 md:px-7 md:py-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="hub-note-journey" className="m-0 text-lg font-semibold text-typography-900">
          {c.title}
        </h2>
        <NoteStatusTag status={journey.status} />
      </div>
      <ol className="m-0 flex list-none flex-col p-0">
        {steps.map((step, i) => (
          <li key={`${step.kind}-${i}`} className="flex gap-4">
            <span aria-hidden className="flex w-3 shrink-0 flex-col items-center gap-1 pt-1">
              <span
                className={`size-3 shrink-0 rounded-full ${
                  step.kind === "released" ? "bg-success-500" : "bg-primary-500"
                }`}
              />
              {(i < steps.length - 1 || next) && <span className="w-px flex-1 bg-border-medium" />}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1 pb-5">
              <time dateTime={step.at} className="text-xs text-typography-700">
                {shortDateTime(step.at)}
              </time>
              <StepText step={step} note={note} />
            </div>
          </li>
        ))}
        {next && (
          <li className="flex gap-4" data-testid="note-next">
            <span aria-hidden className="flex w-3 shrink-0 flex-col items-center pt-1">
              <span className="size-3 rounded-full border-2 border-solid border-border-medium bg-white" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-xs text-typography-700">{c.next}</span>
              <p className="m-0 text-base text-typography-700">{next}</p>
            </div>
          </li>
        )}
      </ol>
    </section>
  );
};
