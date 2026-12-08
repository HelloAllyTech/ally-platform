import React from "react";

import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  useGetHubOpportunityDocumentQuery,
  useGetHubOpportunityQuery,
} from "@api/productHubRoadmap";

import { ComingSoonTag } from "../ComingSoon";
import { roadmapCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { linkButton } from "./OpportunityParts";

const outline =
  "min-h-10 cursor-pointer border border-solid border-[#c6c6c6] bg-white px-3.5 text-[14px] text-typography-900";
const outlineBlue =
  "min-h-10 cursor-pointer border border-solid border-primary-500 bg-white px-3.5 text-[14px] text-primary-500";
const asideCard = "border border-solid border-border-light bg-white p-4";
const asideHead = "m-0 mb-2 text-[14px] font-semibold uppercase text-typography-700";

const Lock: React.FC<{ locked: boolean }> = ({ locked }) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke={locked ? "#198038" : "#8d8d8d"}
    strokeWidth="2"
    role="img"
    aria-label={locked ? c.view.locked : c.view.open}
    className="shrink-0"
  >
    <rect x="5" y="11" width="14" height="10" />
    <path d={locked ? "M8 11V7a4 4 0 0 1 8 0v4" : "M8 11V7a4 4 0 0 1 7.5-2"} />
  </svg>
);

const verdictMark: Record<string, string> = { met: "✓", partly_met: "◐", missing: "○" };

/** Saves the document as Markdown on this computer; nothing is written anywhere else. */
const download = (fileName: string, markdown: string) => {
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
};

/**
 * One of an Opportunity's documents (chunk 08, design board "Document"): its sections with the
 * evidence behind each, the checks beside them. Download as Markdown, or copy it for Claude Code;
 * reopening happens on the idea's page, where pieces are reopened today.
 */
export const DocumentPage: React.FC = () => {
  const { code = "", pieceKey = "" } = useParams();
  const { data: o } = useGetHubOpportunityQuery(code, { skip: !code });
  const {
    data: doc,
    isLoading,
    isError,
    refetch,
  } = useGetHubOpportunityDocumentQuery({ code, pieceKey }, { skip: !code || !pieceKey });

  const copy = async () => {
    if (!doc) return;
    try {
      await navigator.clipboard.writeText(
        c.doc.claudePrompt(doc.code, doc.title, doc.pieceName, doc.markdown),
      );
      toast.success(c.doc.copied);
    } catch {
      toast.error(c.doc.copyFailed);
    }
  };

  const current = o?.documents.find(d => d.pieceKey === pieceKey);
  return (
    <div className="flex w-full flex-col" data-testid="opportunity-document">
      <div className="border-0 border-b border-solid border-border-light bg-white">
        <div className="flex flex-col gap-2.5 px-6 pt-3">
          <Link
            to={hubPath.opportunity(code)}
            className="self-start text-[13px] text-primary-500 no-underline"
          >
            ← {o ? `${o.code} · ${o.title}` : code}
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="m-0 flex-1 text-[28px] font-light leading-9 text-typography-900">
              {doc?.pieceName ?? current?.name ?? ""}
            </h1>
            {doc && (
              <>
                <button
                  type="button"
                  className={outline}
                  onClick={() => download(doc.fileName, doc.markdown)}
                >
                  {c.doc.download}
                </button>
                <button type="button" className={outlineBlue} onClick={copy}>
                  {c.doc.copyForClaude}
                </button>
              </>
            )}
            {o && (
              <Link
                to={hubPath.idea(o.ideaId)}
                className="flex min-h-10 items-center px-2 text-[14px] text-typography-700 no-underline"
              >
                {c.doc.reopen}
              </Link>
            )}
          </div>
          {o && (
            <nav aria-label={c.view.documents} className="mt-1 flex overflow-x-auto">
              {o.documents.map(d => {
                const on = d.pieceKey === pieceKey;
                return (
                  <Link
                    key={d.pieceKey}
                    to={hubPath.opportunityDocument(o.code, d.pieceKey)}
                    aria-current={on ? "page" : undefined}
                    className={`flex items-center gap-1.5 whitespace-nowrap border-0 border-b-[3px] border-solid px-3.5 py-3 text-[14px] no-underline ${
                      on
                        ? "border-primary-500 font-medium text-typography-900"
                        : "border-transparent text-typography-700"
                    }`}
                  >
                    <Lock locked={d.state === "locked"} />
                    {d.name}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>
      </div>
      {isLoading && (
        <p className="m-0 px-6 py-4 text-[14px] text-typography-700">{c.doc.loading}</p>
      )}
      {isError && (
        <div className="flex items-center gap-3 px-6 py-4 text-[14px]" role="alert">
          <span>{c.doc.failed}</span>
          <button type="button" className={linkButton} onClick={() => refetch()}>
            {c.retry}
          </button>
        </div>
      )}
      {doc && (
        <div className="flex flex-wrap items-start gap-6 px-6 pb-8 pt-4">
          <nav
            aria-label={c.doc.onThisPage}
            className="flex max-w-[200px] flex-[1_1_180px] flex-col text-[14px]"
          >
            <span className="px-3 pb-2 text-xs font-semibold uppercase text-typography-700">
              {c.doc.onThisPage}
            </span>
            {doc.sections.map((s, i) => (
              <a
                key={s.key}
                href={`#doc-${s.key}`}
                className={`px-3 py-1.5 no-underline ${
                  i === 0
                    ? "font-medium text-typography-900 shadow-[inset_2px_0_0_#0f62fe]"
                    : "text-typography-700"
                }`}
              >
                {s.label}
              </a>
            ))}
          </nav>
          <article className="flex min-w-0 max-w-[760px] flex-[999_1_560px] flex-col gap-7 border border-solid border-border-light bg-white px-10 py-8 font-serif text-[16px] leading-[1.7] text-[#262626]">
            <div className="flex flex-wrap items-center gap-2 font-sans text-[13px] text-typography-700">
              {doc.state === "locked" ? (
                <span className="whitespace-nowrap bg-[#defbe6] px-2 py-0.5 text-xs text-[#0e6027]">
                  {c.doc.lockedOn(shortDate(doc.lockedAt))}
                </span>
              ) : (
                <span className="whitespace-nowrap bg-[#edf5ff] px-2 py-0.5 text-xs text-[#0043ce]">
                  {c.doc.stillOpen}
                </span>
              )}
              <span>{c.doc.metaShort(doc.met, doc.total, doc.criteriaVersion)}</span>
            </div>
            {doc.sections.map(s => {
              const shown = s.evidence.filter(e => e.counts && e.grade !== "missing");
              return (
                <section key={s.key} id={`doc-${s.key}`} className="flex flex-col gap-2.5">
                  <h2 className="m-0 font-sans text-[18px] font-medium text-typography-900">
                    {s.label}
                    {!s.required && (
                      <span className="font-normal text-typography-700"> · {c.doc.optional}</span>
                    )}
                  </h2>
                  {shown.length === 0 ? (
                    <p className="m-0 text-typography-700">{c.doc.nothing}</p>
                  ) : (
                    shown.map((e, i) => (
                      <div key={i} className="flex flex-col gap-1">
                        {e.text && <p className="m-0">{e.text}</p>}
                        <span className="flex flex-wrap gap-2 font-sans text-xs text-[#6f6f6f]">
                          {(e.sourceLabel || e.sourceRef) && (
                            <span className="bg-[#f4f4f4] px-1.5 py-0.5">
                              {[e.sourceLabel, e.sourceRef].filter(Boolean).join(", ")}
                            </span>
                          )}
                          {[e.by, shortDate(e.at)].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                    ))
                  )}
                </section>
              );
            })}
          </article>
          <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
            <section className={asideCard}>
              <h2 className={asideHead}>{c.doc.checks}</h2>
              <ul className="m-0 list-none p-0">
                {doc.sections.map(s => (
                  <li
                    key={s.key}
                    className="flex gap-2.5 border-0 border-t border-solid border-border-light py-2.5"
                  >
                    <span
                      aria-label={c.verdict[s.verdict]}
                      className={`shrink-0 ${s.verdict === "met" ? "font-semibold text-[#198038]" : "text-[#8d8d8d]"}`}
                    >
                      {verdictMark[s.verdict]}
                    </span>
                    <a
                      href={`#doc-${s.key}`}
                      className="min-w-0 text-[14px] text-typography-900 no-underline hover:underline"
                    >
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
            <section className={`${asideCard} text-[14px] leading-normal`}>
              <h2 className={asideHead}>{c.doc.howWritten}</h2>
              <p className="m-0">{c.doc.howWrittenBody(doc.met, doc.total, doc.criteriaVersion)}</p>
              {/* Board: "Compare versions". Versions aren't kept side by side yet. */}
              <span
                aria-disabled
                className="mt-2.5 flex items-center gap-1.5 text-[13px] text-[#8d8d8d]"
              >
                {c.doc.compare} <ComingSoonTag />
              </span>
            </section>
            <section className={`${asideCard} text-[13px] leading-normal text-typography-700`}>
              {c.doc.reopenNote}
            </section>
          </aside>
        </div>
      )}
    </div>
  );
};
