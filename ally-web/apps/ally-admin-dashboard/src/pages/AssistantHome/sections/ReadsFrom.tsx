import React from "react";

import { useGetSourcesQuery } from "@api";
import type { HomeDocument, HomeFact } from "@types";

import { READS_FROM_COPY as C } from "../copy/readsFrom";
import { useHomeList } from "../useHomeList";

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

type DocWithMessage = HomeDocument;

type Row = {
  key: string;
  kind: "page" | "document";
  title: string;
  url: string | null;
  status: "ready" | "reading" | "held" | "failed" | "partly" | "removed";
  reason: string | null;
  facts: HomeFact[];
};

const plural = (n: number, one: string, many: string) => (n === 1 ? one : fill(many, { n }));

/** The one summary line: "Learned from 4 web pages and 1 document · 37 facts". */
export const readsFromSummary = (pages: number, documents: number, facts: number): string => {
  if (!pages && !documents) return C.summaryNothing;
  const parts = [
    pages ? plural(pages, C.webPageOne, C.webPages) : "",
    documents ? plural(documents, C.documentOne, C.documents) : "",
  ].filter(Boolean);
  return fill(C.summary, {
    sources: parts.join(C.and),
    facts: plural(facts, C.factOne, C.facts),
  });
};

/** A document's state in plain words; a failed one whose facts were taken is "partly read". */
export const documentStatus = (doc: DocWithMessage, facts: number): Row["status"] => {
  if (doc.status === "indexed") return "ready";
  if (doc.status === "needs_review") return "held";
  if (doc.status === "failed") return facts > 0 ? "partly" : "failed";
  return "reading";
};

/**
 * UX2 (§4, P6): exactly what it read and what it took from each. One summary line, then each web
 * page and document with a plain status and its facts, opening into them. "Still reading" shows
 * only while something is. A file that failed says why and what to do; a file whose facts were
 * taken but couldn't be indexed says so, instead of "Couldn't read" next to facts it plainly used.
 */
export const ReadsFrom: React.FC<{ botId: string; facts: HomeFact[] }> = ({ botId, facts }) => {
  const { data: pages = [] } = useGetSourcesQuery(botId);
  const documents = useHomeList(botId, "documents");
  const docs = (documents.items as DocWithMessage[]).filter(d => !d.archived);

  const rows: Row[] = [
    ...pages.map(page => ({
      key: page.url,
      kind: "page" as const,
      title: page.title || page.url,
      url: page.url,
      status: (page.removed ? "removed" : "ready") as Row["status"],
      reason: null,
      facts: facts.filter(f => f.sourceUrl === page.url),
    })),
    ...docs.map(doc => {
      const taken = facts.filter(f => f.sourceUrl.startsWith(`document:${doc.id}`));
      return {
        key: doc.id,
        kind: "document" as const,
        title: doc.title,
        url: null,
        status: documentStatus(doc, taken.length),
        reason: doc.statusMessage ?? null,
        facts: taken,
      };
    }),
  ];
  const usedPages = rows.filter(r => r.kind === "page" && r.status !== "removed").length;
  const usedDocs = rows.filter(r => r.kind === "document" && r.status === "ready").length;
  const reading = rows.some(r => r.status === "reading");
  const learned = facts.filter(f => !f.byOwner && f.sourceUrl !== "owner").length;

  return (
    <div className="ally-reads" data-testid="reads-from">
      <p className="ally-reads__summary" data-testid="reads-from-summary">
        {readsFromSummary(usedPages, usedDocs, learned)}
        {reading && <span className="ally-reads__reading"> · {C.stillReading}</span>}
      </p>
      {rows.length > 0 && (
        <ul className="ally-reads__rows">
          {rows.map(row => (
            <li key={row.key} data-status={row.status} data-testid="reads-from-row">
              <details>
                <summary>
                  <span className="ally-reads__dot" aria-hidden="true" />
                  <span className="ally-reads__name">
                    <strong>{row.title}</strong>
                    <span className="ally-small">
                      {C.kinds[row.kind]} · {C.status[row.status]}
                      {row.facts.length > 0 && ` · ${plural(row.facts.length, C.factOne, C.facts)}`}
                    </span>
                    {row.status === "failed" && (
                      <span className="ally-reads__why">
                        {row.reason ? `${row.reason} ` : ""}
                        {C.failedNext}
                      </span>
                    )}
                    {row.status === "partly" && (
                      <span className="ally-reads__why">{C.partlyNext}</span>
                    )}
                    {row.status === "held" && <span className="ally-reads__why">{C.heldNext}</span>}
                  </span>
                </summary>
                <div className="ally-reads__facts">
                  {row.url && (
                    <a
                      className="ally-link ally-small"
                      href={row.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {C.open} ↗
                    </a>
                  )}
                  {row.facts.length ? (
                    <ul>
                      {row.facts.map(f => (
                        <li key={f.id}>{f.correction?.text ?? f.text}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ally-small">{C.noFacts}</p>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
