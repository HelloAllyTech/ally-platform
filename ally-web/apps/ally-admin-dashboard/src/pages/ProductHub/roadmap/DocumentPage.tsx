import React from "react";

import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  useGetHubOpportunityDocumentQuery,
  useGetHubOpportunityQuery,
} from "@api/productHubRoadmap";

import { roadmapCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { linkButton, primaryButton, secondaryButton } from "./OpportunityParts";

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

  return (
    <div
      className="mx-auto flex max-w-[1100px] flex-col gap-4 p-6"
      data-testid="opportunity-document"
    >
      <Link to={hubPath.opportunity(code)} className="self-start text-sm text-primary-500">
        ← {o ? `${o.code} · ${o.title}` : code}
      </Link>
      {isLoading && <p className="m-0 text-sm text-typography-700">{c.doc.loading}</p>}
      {isError && (
        <div className="flex items-center gap-3 text-sm" role="alert">
          <span>{c.doc.failed}</span>
          <button type="button" className={linkButton} onClick={() => refetch()}>
            {c.retry}
          </button>
        </div>
      )}
      {doc && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="m-0 flex-1 text-2xl font-semibold text-typography-900">
              {doc.pieceName}
            </h1>
            <button
              type="button"
              className={primaryButton}
              onClick={() => download(doc.fileName, doc.markdown)}
            >
              {c.doc.download}
            </button>
            <button type="button" className={secondaryButton} onClick={copy}>
              {c.doc.copyForClaude}
            </button>
            {o && (
              <Link to={hubPath.idea(o.ideaId)} className="text-sm text-primary-500">
                {c.doc.reopen}
              </Link>
            )}
          </div>
          {o && o.documents.length > 1 && (
            <nav className="flex flex-wrap gap-1 border-0 border-b border-solid border-border-light">
              {o.documents.map(d => (
                <Link
                  key={d.pieceKey}
                  to={hubPath.opportunityDocument(o.code, d.pieceKey)}
                  aria-current={d.pieceKey === doc.pieceKey ? "page" : undefined}
                  className={`px-3 py-2 text-sm no-underline ${
                    d.pieceKey === doc.pieceKey
                      ? "border-0 border-b-2 border-solid border-primary-500 text-typography-900"
                      : "text-typography-700"
                  }`}
                >
                  {d.name}
                </Link>
              ))}
            </nav>
          )}
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <nav
              aria-label={c.doc.onThisPage}
              className="hidden w-[180px] shrink-0 flex-col gap-1 lg:flex"
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-typography-700">
                {c.doc.onThisPage}
              </span>
              {doc.sections.map(s => (
                <a key={s.key} href={`#doc-${s.key}`} className="text-[13px] text-typography-700">
                  {s.label}
                </a>
              ))}
            </nav>
            <article className="flex min-w-0 flex-1 flex-col gap-5">
              {doc.sections.map(s => {
                const shown = s.evidence.filter(e => e.counts && e.grade !== "missing");
                return (
                  <section key={s.key} id={`doc-${s.key}`} className="flex flex-col gap-2">
                    <h2 className="m-0 text-base font-semibold text-typography-900">
                      {s.label}
                      {!s.required && (
                        <span className="font-normal text-typography-700"> · {c.doc.optional}</span>
                      )}
                    </h2>
                    {shown.length === 0 ? (
                      <p className="m-0 text-sm text-typography-700">{c.doc.nothing}</p>
                    ) : (
                      shown.map((e, i) => (
                        <div key={i} className="flex flex-col gap-1">
                          {e.text && (
                            <p className="m-0 font-serif text-[15px] leading-relaxed">{e.text}</p>
                          )}
                          <span className="flex flex-wrap gap-2 text-xs text-[#6f6f6f]">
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
            <aside className="flex w-full flex-col gap-4 lg:w-[260px] lg:shrink-0">
              <section className="flex flex-col gap-1">
                <h2 className="m-0 text-xs font-semibold uppercase tracking-wide text-typography-700">
                  {c.doc.checks}
                </h2>
                <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
                  {doc.sections.map(s => (
                    <li key={s.key} className="flex gap-2">
                      <span
                        aria-hidden
                        className={s.verdict === "met" ? "text-[#24a148]" : "text-typography-700"}
                      >
                        {verdictMark[s.verdict]}
                      </span>
                      <span>
                        {s.label}
                        <span className="sr-only"> · {c.verdict[s.verdict]}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="flex flex-col gap-1">
                <h2 className="m-0 text-xs font-semibold uppercase tracking-wide text-typography-700">
                  {c.doc.howWritten}
                </h2>
                <p className="m-0 text-[13px] text-typography-700">
                  {c.doc.howWrittenBody(doc.met, doc.total, doc.criteriaVersion)}
                </p>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
};
