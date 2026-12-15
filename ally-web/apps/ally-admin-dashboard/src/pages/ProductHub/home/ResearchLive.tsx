import React, { useEffect, useRef, useState } from "react";

import type { HubInterview, HubResearchLine } from "@api/productHubInterview";

import { researchLiveCopy as r } from "../copy";

/**
 * Board I, research you can watch: while a run works, one plain line per step it takes, as it
 * happens (ally-be writes them from each tool call; never the model's thinking). The idea page
 * and Home show the same box. Once the run is done the lines fold into "Looked at N sources ·
 * See" (`ResearchStrip`), which opens these same lines [FP-3136: show progress while an AI
 * model works].
 */

/** After this long a quiet note says the person can leave (board I §2). */
export const RESEARCH_LONG_RUN_SEC = 60;

const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const Mark: React.FC<{ status: HubResearchLine["status"] | "next" }> = ({ status }) => (
  <span aria-hidden="true" className="w-3.5 shrink-0 text-center">
    {status === "done" && <span className="font-semibold text-success-400">✓</span>}
    {status === "failed" && <span className="font-semibold text-warning-500">!</span>}
    {status === "running" && <span className="text-primary-500 motion-safe:animate-pulse">●</span>}
    {status === "next" && <span className="text-neutral-400">○</span>}
  </span>
);

const Dots = () => (
  <span className="idea-dots" aria-hidden="true">
    <span>.</span>
    <span>.</span>
    <span>.</span>
  </span>
);

const rowClass = "flex items-baseline gap-2.5 py-1 text-sm leading-[1.45]";

/** One step: "✓ Searched the Roadmap — 1 similar idea (OPP-0038)". */
const Line: React.FC<{ line: HubResearchLine }> = ({ line }) => (
  <li
    className={`${rowClass} ${line.status === "failed" ? "text-warning-600" : "text-typography-900"}`}
    data-testid={`research-line-${line.status}`}
  >
    <Mark status={line.status} />
    <span className="min-w-0 break-words">
      {line.label}
      {line.status === "running" ? (
        <Dots />
      ) : line.detail ? (
        <span className="text-typography-700"> — {line.detail}</span>
      ) : null}
    </span>
  </li>
);

/** The steps, in order: the live box and the folded trail read the same lines. */
export const ResearchLines: React.FC<{ lines: HubResearchLine[]; className?: string }> = ({
  lines,
  className = "",
}) => (
  <ul className={`m-0 list-none p-0 ${className}`} data-testid="research-lines">
    {lines.map(l => (
      <Line key={l.id} line={l} />
    ))}
  </ul>
);

/** The lines a screen reader hasn't heard: each finished line once, never the timer. */
const useAnnounce = (lines: HubResearchLine[]) => {
  const heard = useRef<Set<string> | null>(null);
  const [said, setSaid] = useState("");
  useEffect(() => {
    const ended = lines.filter(l => l.status !== "running");
    // What was there when the box appeared isn't read out as a burst.
    if (!heard.current) {
      heard.current = new Set(ended.map(l => l.id));
      return;
    }
    const fresh = ended.filter(l => !heard.current!.has(l.id));
    if (!fresh.length) return;
    fresh.forEach(l => heard.current!.add(l.id));
    setSaid(fresh.map(l => (l.detail ? `${l.label}: ${l.detail}` : l.label)).join(". "));
  }, [lines]);
  return said;
};

/** Seconds since the run started: the answer's count, carried on locally between polls. */
const useElapsed = (base: number | null) => {
  // Seconds counted locally since this `base` arrived; a new base starts again from 0.
  const [tick, setTick] = useState<{ base: number | null; secs: number }>({ base, secs: 0 });
  useEffect(() => {
    if (base === null) return undefined;
    const at = Date.now();
    const t = window.setInterval(() => setTick({ base, secs: (Date.now() - at) / 1000 }), 1000);
    return () => window.clearInterval(t);
  }, [base]);
  if (base === null) return null;
  return base + (tick.base === base ? Math.max(0, tick.secs) : 0);
};

/**
 * The live box. `data.researchSteps` running: its lines, the current one with "…", then the
 * drafting line still to come. A run with no steps yet (or from before steps were kept) shows
 * the header and "Getting started…", never a blank box. Once the run is done but the questions
 * haven't shown yet (settling), its lines have folded into the trail and drafting is the step.
 */
export const ResearchLive: React.FC<{
  data: HubInterview;
  /**
   * Revamp R9 (Chat board): right after Home read the words as an idea. The box says so, shows
   * each step as a ticked circle with what it found, ends with the draft PRD, and offers
   * `onNotAnIdea` ("Not an idea, just chat") while the words may still go back to chat.
   */
  fresh?: boolean;
  /**
   * HP11 draft layout: one line and a timer, no list of what it checked (the draft PRD beside
   * the chat is where the research shows).
   */
  compact?: boolean;
  onNotAnIdea?: () => void;
}> = ({ data, fresh = false, compact = false, onNotAnIdea }) => {
  const steps = data.researchSteps ?? null;
  const live = steps?.running ? steps : null;
  // Settling: the run just finished and the page waits for the questions. Its lines have
  // already folded into "Looked at N sources" above, so only drafting is left here.
  const finished = !data.working && steps && !steps.running ? steps : null;
  const lines = live?.lines ?? [];
  const elapsed = useElapsed(live ? live.elapsedSec : null);
  const said = useAnnounce(lines);
  const drafting = !!finished;
  if (compact)
    return (
      <div
        role="status"
        data-testid="research-live"
        data-compact="true"
        className="flex items-center gap-2 text-sm text-typography-700"
      >
        <Mark status="running" />
        <span className="min-w-0">
          {drafting ? r.writing : r.title}
          <Dots />
        </span>
        {elapsed !== null && (
          <span
            aria-hidden="true"
            data-testid="research-timer"
            className="text-typography-500 [font-variant-numeric:tabular-nums]"
          >
            {clock(elapsed)}
          </span>
        )}
      </div>
    );
  if (fresh)
    return (
      <FreshBox
        lines={lines}
        drafting={drafting}
        long={elapsed !== null && elapsed >= RESEARCH_LONG_RUN_SEC}
        said={said}
        onNotAnIdea={onNotAnIdea}
      />
    );
  return (
    <section
      aria-label={r.title}
      data-testid="research-live"
      className="flex min-w-0 flex-col gap-1.5 border border-solid border-border-light bg-white px-4 py-3.5"
    >
      <div className="flex items-baseline gap-2.5">
        <strong className="text-md font-semibold text-typography-900">{r.title}</strong>
        {elapsed !== null && (
          <span
            aria-hidden="true"
            data-testid="research-timer"
            className="text-sm text-typography-500 [font-variant-numeric:tabular-nums]"
          >
            {clock(elapsed)}
          </span>
        )}
      </div>
      <ul className="m-0 list-none p-0">
        {lines.length === 0 && !drafting && (
          <li className={`${rowClass} text-typography-900`} data-testid="research-starting">
            <Mark status="running" />
            <span className="min-w-0">
              {r.starting}
              <Dots />
            </span>
          </li>
        )}
        {lines.map(l => (
          <Line key={l.id} line={l} />
        ))}
        <li
          className={`${rowClass} ${drafting ? "text-typography-900" : "text-typography-500"}`}
          data-testid="research-then"
        >
          <Mark status={drafting ? "running" : "next"} />
          <span className="min-w-0">
            {drafting ? r.drafting : r.then}
            {drafting && <Dots />}
          </span>
        </li>
      </ul>
      {elapsed !== null && elapsed >= RESEARCH_LONG_RUN_SEC && (
        <div
          data-testid="research-long"
          className="bg-background-secondary px-2.5 py-2 text-sm leading-normal text-typography-700"
        >
          {r.longRun}
        </div>
      )}
      {/* Each new line, once; the timer is never in here. */}
      <div className="sr-only" aria-live="polite" data-testid="research-announce">
        {said}
      </div>
    </section>
  );
};

/** The folded trail's count: the sources a finished run looked at (a failed one wasn't). */
export const sourcesLookedAt = (lines: HubResearchLine[]) =>
  lines.filter(l => l.source && l.status === "done").length;

/** The board's step mark: a ticked green circle, a blue ring for now, a grey ring for next. */
const Circle: React.FC<{ status: HubResearchLine["status"] | "next" }> = ({ status }) => (
  <span
    aria-hidden="true"
    className={`flex size-4 shrink-0 items-center justify-center rounded-full text-xs font-bold leading-none ${
      status === "done"
        ? "bg-success-500 text-white"
        : status === "failed"
          ? "bg-warning-500 text-white"
          : status === "running"
            ? "border-[1.5px] border-solid border-primary-500 bg-primary-50"
            : "border border-solid border-gray-300 bg-white"
    }`}
  >
    {status === "done" ? "✓" : status === "failed" ? "!" : null}
  </span>
);

const FreshStep: React.FC<{
  status: HubResearchLine["status"] | "next";
  label: string;
  detail?: string | null;
  testId: string;
}> = ({ status, label, detail, testId }) => (
  <li data-testid={testId} className="flex items-center gap-2.5 py-1 text-sm leading-[1.45]">
    <Circle status={status} />
    <span
      className={`min-w-0 flex-1 break-words ${
        status === "running"
          ? "text-primary-600"
          : status === "next"
            ? "text-typography-500"
            : status === "failed"
              ? "text-warning-600"
              : "text-typography-900"
      }`}
    >
      {label}
    </span>
    {detail && status !== "running" && (
      <span className="shrink-0 text-xs text-typography-700">{detail}</span>
    )}
  </li>
);

/** Revamp R9, the Chat board's research card (see `ResearchLive`'s `fresh`). */
const FreshBox: React.FC<{
  lines: HubResearchLine[];
  drafting: boolean;
  long: boolean;
  said: string;
  onNotAnIdea?: () => void;
}> = ({ lines, drafting, long, said, onNotAnIdea }) => (
  <section
    aria-label={r.freshTitle}
    data-testid="research-live"
    className="flex min-w-0 max-w-[640px] flex-col gap-2 border border-l-[3px] border-solid border-border-light border-l-primary-500 bg-white px-4 py-3.5"
  >
    <div className="flex items-baseline justify-between gap-3">
      <strong className="text-md font-semibold text-typography-900">{r.freshTitle}</strong>
      <span className="shrink-0 text-xs text-typography-700">{r.aboutAMinute}</span>
    </div>
    <p className="m-0 text-sm leading-normal text-typography-700">{r.freshAbout}</p>
    <ul className="m-0 list-none p-0">
      {lines.length === 0 && !drafting && (
        <FreshStep status="running" label={r.starting} testId="research-starting" />
      )}
      {lines.map(l => (
        <FreshStep
          key={l.id}
          status={l.status}
          label={l.label}
          detail={l.detail}
          testId={`research-line-${l.status}`}
        />
      ))}
      <FreshStep status={drafting ? "running" : "next"} label={r.writing} testId="research-then" />
    </ul>
    {long && (
      <div
        data-testid="research-long"
        className="bg-background-secondary px-2.5 py-2 text-sm leading-normal text-typography-700"
      >
        {r.longRun}
      </div>
    )}
    {onNotAnIdea && (
      <div>
        <button
          type="button"
          onClick={onNotAnIdea}
          data-testid="research-not-idea"
          className="h-8 cursor-pointer border border-solid border-border-medium bg-white px-3 text-sm text-typography-900 hover:bg-background-secondary"
        >
          {r.notAnIdea}
        </button>
      </div>
    )}
    <div className="sr-only" aria-live="polite" data-testid="research-announce">
      {said}
    </div>
  </section>
);
