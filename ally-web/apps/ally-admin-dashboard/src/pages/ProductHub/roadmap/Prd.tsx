import React, { useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubDocEvidence,
  type HubOpportunity,
  type HubPrd,
  type HubPrdSection,
  useAddHubSectionMutation,
  useGetHubOpportunityPrdQuery,
} from "@api/productHubRoadmap";
import { TooltipIcon } from "@assets";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";

import { checkHeading, listCopy, liveCopy, prdDocCopy, roadmapCopy as c, shortDate } from "../copy";
import { useInterview } from "../home/IdeaInterview";
import { Button } from "../HubButton";
import { HubQueryState } from "../hubLive";

export const Lock: React.FC<{ locked: boolean; size?: number }> = ({ locked, size = 16 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    role="img"
    aria-label={locked ? c.view.locked : c.view.open}
    className={`shrink-0 ${locked ? "text-success-500" : "text-neutral-400"}`}
  >
    <rect x="5" y="11" width="14" height="10" />
    <path d={locked ? "M8 11V7a4 4 0 0 1 8 0v4" : "M8 11V7a4 4 0 0 1 7.5-2"} />
  </svg>
);

/**
 * The PRD's sections for an Opportunity. An older ally-be has no `prd`: its documents stand in,
 * each needed, none addable.
 */
export const prdSections = (o: HubOpportunity): HubPrdSection[] =>
  o.prd?.sections ??
  o.documents.map(d => ({
    pieceKey: d.pieceKey,
    ideaPieceId: "",
    label: d.name,
    needed: true,
    requirement: "required",
    addable: false,
    state: d.state,
    lockedAt: d.lockedAt,
    met: d.met,
    total: d.total,
    addLabel: null,
    canAdd: false,
  }));

/** Saves the PRD as Markdown on this computer; nothing is written anywhere else. */
export const download = (fileName: string, markdown: string) => {
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  // Not at once: Safari and Firefox can cancel a download whose URL is revoked straight away.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast.success(c.doc.downloaded(fileName));
};

const copyForClaude = async (prd: HubPrd) => {
  try {
    await navigator.clipboard.writeText(c.doc.claudePromptPrd(prd.code, prd.title, prd.markdown));
    toast.success(c.doc.copied);
  } catch {
    toast.error(c.doc.copyFailed);
  }
};

/** Copy for Claude Code, Download: the whole PRD, every section. */
export const PrdActions: React.FC<{ prd: HubPrd }> = ({ prd }) => (
  <div className="flex flex-wrap items-center gap-2">
    <Button kind="tertiary" size="sm" onClick={() => void copyForClaude(prd)}>
      {c.doc.copyForClaude}
    </Button>
    <Button kind="tertiary" size="sm" onClick={() => download(prd.fileName, prd.markdown)}>
      {c.doc.download}
    </Button>
  </div>
);

const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** A piece of a sentence rather than an answer: too short, or starting mid-sentence. */
const isFragment = (t: string) => {
  const x = t.trim();
  return x.split(/\s+/).length < 4 || /^[a-z,;:)]/.test(x);
};

/**
 * Chunk 10p, the check view: one entry per distinct quote. A quote already shown under an earlier
 * check (or one that an earlier, longer quote contains) becomes "Same answer as under …";
 * fragments are skipped. Keys are `<check key>:<index>` into its shown evidence.
 */
export const checkViewEntries = (
  prd: HubPrd,
): Map<string, { skip: boolean; sameAs: string | null }> => {
  const out = new Map<string, { skip: boolean; sameAs: string | null }>();
  const seen: { text: string; under: string }[] = [];
  for (const s of prd.sections)
    for (const k of s.sections) {
      const heading = checkHeading(k.key, k.label);
      // 12-14: "Same answer as under …" once per check, however many quotes repeat it.
      const pointedTo = new Set<string>();
      const shown = k.evidence.filter(e => e.counts && e.grade !== "missing");
      shown.forEach((e, i) => {
        const id = `${s.pieceKey}:${k.key}:${i}`;
        if (!e.text || isFragment(e.text)) {
          out.set(id, { skip: !!e.text, sameAs: null });
          return;
        }
        const t = norm(e.text);
        const before = seen.find(x => x.text === t || x.text.includes(t));
        if (before) {
          // Said again under the same check, or already pointed to: once is enough.
          const skip = before.under === heading || pointedTo.has(before.under);
          pointedTo.add(before.under);
          out.set(id, { skip, sameAs: before.under });
          return;
        }
        seen.push({ text: t, under: heading });
        out.set(id, { skip: false, sameAs: null });
      });
    }
  return out;
};

/** The chip under one piece of evidence: its readable source, never a raw reference. */
const sourceChip = (e: HubDocEvidence) => {
  if (e.source !== undefined) return e.source;
  return e.sourceLabel ? { label: e.sourceLabel, href: null } : null;
};

/** Each section's text: its checks, the evidence behind each, in the PRD's order. */
export const PrdBody: React.FC<{
  prd: HubPrd;
  headingLevel?: "h2" | "h3";
  /** The idea's interview, for whoever may open it: each section links there. */
  interviewHref?: string | null;
}> = ({ prd, headingLevel = "h3", interviewHref }) => {
  const H = headingLevel;
  const entries = checkViewEntries(prd);
  if (!prd.sections.length) return <p className="m-0 text-typography-700">{c.prd.none}</p>;
  return (
    <>
      {prd.sections.map(s => (
        <section
          key={s.pieceKey}
          id={`prd-${s.pieceKey}`}
          className="flex scroll-mt-4 flex-col gap-3"
          data-testid={`prd-section-${s.pieceKey}`}
        >
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-sans">
            <H className="m-0 text-xl font-medium text-typography-900">{s.label}</H>
            <span className="text-xs text-typography-700">
              {s.state === "locked" ? c.doc.lockedOn(shortDate(s.lockedAt)) : c.doc.stillOpen} ·{" "}
              {c.prd.row(s.met, s.total, null).split(" · ")[0]}
            </span>
            {interviewHref && (
              <Link
                to={interviewHref}
                className="ml-auto text-xs text-primary-500 no-underline"
                data-testid="prd-from-interview"
              >
                {listCopy.fromInterview}
              </Link>
            )}
          </div>
          {s.sections.map(k => {
            const all = k.evidence
              .filter(e => e.counts && e.grade !== "missing")
              .map((e, i) => ({ e, entry: entries.get(`${s.pieceKey}:${k.key}:${i}`) }));
            const kept = all.filter(x => !x.entry?.skip);
            // Hub-fixes 12-10: a check met only by a short quote (the grader quoting a phrase of the
            // idea's words) or by words said twice under it used to read "Nothing recorded yet."
            // Skipping never empties a check that has evidence: its first quote shows as it is.
            const shown =
              kept.length || !all.length
                ? kept
                : all.slice(0, 1).map(x => ({ e: x.e, entry: { skip: false, sameAs: null } }));
            return (
              <div key={k.key} className="flex flex-col gap-1.5">
                <p className="m-0 font-sans text-base font-medium text-typography-900">
                  {checkHeading(k.key, k.label)}
                  {!k.required && (
                    <span className="font-normal text-typography-700"> · {c.doc.optional}</span>
                  )}
                </p>
                {k.settledBy && (
                  <p
                    className={`m-0 font-sans text-sm ${k.settledBy.by === "plan" ? "text-warning-600" : "text-typography-700"}`}
                    data-testid={`prd-settled-${k.key}`}
                  >
                    {k.settledBy.by === "plan"
                      ? c.doc.evidenceToGather(k.settledBy.plan)
                      : c.doc.backedBy(k.settledBy.sources)}
                  </p>
                )}
                {shown.length === 0 ? (
                  <p className="m-0 text-typography-700">{c.doc.nothing}</p>
                ) : (
                  shown.map(({ e, entry }, i) => {
                    const chip = sourceChip(e);
                    if (entry?.sameAs)
                      return (
                        <p
                          key={i}
                          className="m-0 font-sans text-sm text-typography-700"
                          data-testid="prd-same-as"
                        >
                          {prdDocCopy.checkView.sameAs(entry.sameAs)}
                        </p>
                      );
                    return (
                      <div key={i} className="flex flex-col gap-1" data-testid="prd-check-evidence">
                        {e.text && <p className="m-0">{e.text}</p>}
                        <span className="flex flex-wrap gap-2 font-sans text-xs text-typography-500">
                          {chip &&
                            (chip.href?.startsWith("/") ? (
                              <Link
                                to={chip.href}
                                className="bg-background-secondary px-1.5 py-0.5 text-primary-600 no-underline hover:underline"
                              >
                                {chip.label}
                              </Link>
                            ) : chip.href ? (
                              <a
                                href={chip.href}
                                target="_blank"
                                rel="noreferrer"
                                className="bg-background-secondary px-1.5 py-0.5 text-primary-600 no-underline hover:underline"
                              >
                                {chip.label}
                              </a>
                            ) : (
                              <span className="bg-background-secondary px-1.5 py-0.5">
                                {chip.label}
                              </span>
                            ))}
                          {[e.by, shortDate(e.at)].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
};

/**
 * 12-24: the PRD's checks, one by one, inside "How it was decided" (it was a page of its own).
 * Shows nothing for a PRD written without an interview.
 */
export const PrdChecks: React.FC<{ code: string }> = ({ code }) => {
  const query = useGetHubOpportunityPrdQuery(code, { skip: !code });
  return (
    <HubQueryState query={query} loading={c.prd.loading} failed={c.prd.failed}>
      {!!query.data?.sections.length && (
        <div className="flex flex-col gap-6 pb-4 text-base" data-testid="opportunity-checks">
          <PrdBody prd={query.data} />
        </div>
      )}
    </HubQueryState>
  );
};

/** "Add requirements & scope": makes the section needed and starts its interview. */
export const AddSection: React.FC<{ ideaId: string; section: HubPrdSection }> = ({
  ideaId,
  section: s,
}) => {
  const [add, adding] = useAddHubSectionMutation();
  const run = async () => {
    try {
      const out = await add({ ideaId, ideaPieceId: s.ideaPieceId }).unwrap();
      toast.success(out.started ? c.prd.added(s.label) : c.prd.addedNotStarted(s.label));
    } catch (e) {
      toast.error(hubErrorMessage(e, c.prd.addFailed));
    }
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <Button kind="ghost" size="sm" disabled={adding.isLoading} onClick={() => void run()}>
        {adding.isLoading ? c.prd.adding : s.addLabel}
      </Button>
      <Tooltip label={c.prd.addHint} align="top">
        <span className="inline-flex">
          <DsButton
            variant="ghost"
            size="sm"
            iconOnly
            aria-label={c.prd.addHint}
            icon={<TooltipIcon />}
          />
        </span>
      </Tooltip>
    </span>
  );
};

const card = "border border-solid border-border-light bg-white";

/**
 * The PRD on the Opportunity page: one row that opens in place (the section texts, then Copy for
 * Claude Code and Download). Under the row, one line per section with its lock and
 * "n of m"; a section the type leaves optional shows "Add …" for who may add it.
 */
export const PrdRow: React.FC<{
  opportunity: HubOpportunity;
  ideaId?: string;
  interviewHref?: string | null;
  defaultOpen?: boolean;
}> = ({ opportunity: o, ideaId, interviewHref, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const all = prdSections(o);
  const needed = all.filter(s => s.needed);
  const addable = all.filter(s => !s.needed && s.canAdd && s.ideaPieceId);
  const locked = needed.filter(s => s.state === "locked").length;
  // A needed section still open is being (or about to be) interviewed: read the interview, which
  // polls while a pass runs; when one finishes the Opportunity reads again (audit 12-10 #15).
  const interview = useInterview(ideaId ?? "", !ideaId || locked === needed.length);
  const running = !!interview.data?.working || interview.settling;
  const interviewing = running ? (interview.data?.piece?.id ?? null) : null;
  const {
    data: prd,
    isLoading,
    isError,
    refetch,
  } = useGetHubOpportunityPrdQuery(o.code, {
    skip: !open,
  });
  return (
    <section className={card} data-testid="opportunity-documents">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`prd-${o.code}`}
        onClick={() => setOpen(v => !v)}
        className="flex w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-5 py-4 text-left hover:bg-background-secondary"
      >
        <Lock locked={needed.length > 0 && locked === needed.length} />
        <span className="text-lg font-medium text-typography-900">{c.prd.title}</span>
        <span className="flex-1 text-sm text-typography-700">
          {c.prd.sections(locked, needed.length)}
        </span>
        <span className="text-sm text-primary-500">{open ? c.prd.hide : c.prd.show}</span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
          className={`shrink-0 text-typography-700 transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <ul className="m-0 list-none p-0">
        {needed.map(s => (
          <li
            key={s.pieceKey}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-0 border-t border-solid border-border-light px-5 py-2.5"
          >
            <Lock locked={s.state === "locked"} size={14} />
            <span className="min-w-0 flex-1 break-words text-base text-typography-900">
              {s.label}
            </span>
            <span className="whitespace-nowrap text-sm text-typography-700">
              {s.state !== "locked" && s.ideaPieceId && s.ideaPieceId === interviewing
                ? liveCopy.interviewing
                : c.prd.row(s.met, s.total, s.state === "locked" ? shortDate(s.lockedAt) : null)}
            </span>
            {(s.evidenceToGather ?? []).map((plan, i) => (
              <span
                key={i}
                className="basis-full pl-[26px] text-sm text-warning-600"
                data-testid="prd-evidence-to-gather"
              >
                {c.doc.evidenceToGather(plan)}
              </span>
            ))}
          </li>
        ))}
        {addable.map(s => (
          <li
            key={s.pieceKey}
            className="flex items-center gap-3 border-0 border-t border-dashed border-border-light px-5 py-2.5"
          >
            <span aria-hidden className="inline-block w-3.5 text-center text-neutral-400">
              +
            </span>
            <span className="min-w-0 flex-1 break-words text-base text-typography-700">
              {s.label} <span className="whitespace-nowrap text-xs">· {c.prd.optional}</span>
            </span>
            {ideaId && <AddSection ideaId={ideaId} section={s} />}
          </li>
        ))}
      </ul>
      {open && (
        <div
          id={`prd-${o.code}`}
          className="flex flex-col gap-6 border-0 border-t border-solid border-border-light px-5 py-5 font-serif text-md leading-[1.65] text-gray-800"
          data-testid="prd-expanded"
        >
          {isLoading && (
            <p className="m-0 font-sans text-base text-typography-700">{c.prd.loading}</p>
          )}
          {isError && (
            <div className="flex items-center gap-3 font-sans text-base" role="alert">
              <span>{c.prd.failed}</span>
              <Button kind="ghost" size="sm" onClick={() => refetch()}>
                {c.retry}
              </Button>
            </div>
          )}
          {prd && (
            <>
              <PrdBody prd={prd} interviewHref={interviewHref} />
              <div className="font-sans">
                <PrdActions prd={prd} />
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
