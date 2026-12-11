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
  const [anchor, setAnchor] = useState(() => ({ base, at: Date.now() }));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => setAnchor({ base, at: Date.now() }), [base]);
  useEffect(() => {
    if (base === null) return undefined;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [base]);
  if (anchor.base === null) return null;
  return anchor.base + Math.max(0, (now - anchor.at) / 1000);
};

/**
 * The live box. `data.researchSteps` running: its lines, the current one with "…", then the
 * drafting line still to come. A run with no steps yet (or from before steps were kept) shows
 * the header and "Getting started…", never a blank box. Once the run is done but the questions
 * haven't shown yet (settling), its lines have folded into the trail and drafting is the step.
 */
export const ResearchLive: React.FC<{ data: HubInterview }> = ({ data }) => {
  const steps = data.researchSteps ?? null;
  const live = steps?.running ? steps : null;
  // Settling: the run just finished and the page waits for the questions. Its lines have
  // already folded into "Looked at N sources" above, so only drafting is left here.
  const finished = !data.working && steps && !steps.running ? steps : null;
  const lines = live?.lines ?? [];
  const elapsed = useElapsed(live ? live.elapsedSec : null);
  const said = useAnnounce(lines);
  const drafting = !!finished;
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
