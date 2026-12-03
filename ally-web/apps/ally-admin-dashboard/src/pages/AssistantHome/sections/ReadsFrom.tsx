import React, { useEffect, useRef, useState } from "react";

import {
  useForgetFailedSiteMutation,
  useGetAssistantChecklistQuery,
  useGetBotDraftSourcesQuery,
  useGetChatbotWorkingCopyQuery,
  useGetSourcesQuery,
} from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";
import type { HomeDocument, HomeFact } from "@types";

import { crawlFailureText, looksLikeAddress } from "../../Onboarding/create/logic";
import {
  FORMATS,
  SOURCE_ACCEPT,
  SOURCE_MAX_BYTES,
  SOURCE_MAX_MB,
  useSources,
} from "../../Onboarding/create/useSources";
import { ReadingLine } from "../../Onboarding/flow/ReadingLine";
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

/** UX3 (U17): a parser's own words ("Could not open the PDF (Invalid PDF structure.)") in plain ones. */
export const plainReason = (reason: string | null): string | null => {
  if (!reason) return null;
  if (/could not open|invalid pdf|corrupt|damaged|unexpected end|bad xref/i.test(reason)) {
    return C.damaged;
  }
  return reason;
};

/** UX3 (U17): what's wrong with a file before it's sent, in its own name; null when it's fine. */
export const fileProblem = (file: File): string | null => {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!FORMATS[ext]) return fill(C.add.wrongType, { name: file.name });
  if (file.size === 0) return fill(C.add.empty, { name: file.name });
  if (file.size > SOURCE_MAX_BYTES)
    return fill(C.add.tooLarge, { name: file.name, mb: SOURCE_MAX_MB });
  return null;
};

/**
 * UX3 (U7): adding, right where the checklist sends you: a website, or a document. A website is
 * read through the working copy like Edit's; a file goes the same way as setup's.
 */
const AddSource: React.FC<{
  botId: string;
  draftId: string;
  onAdded: () => void;
  /** The checklist's sources state: when reading ends, "Reading {address}…" has had its day. */
  sourcesState?: string;
}> = ({ botId, draftId, onAdded, sourcesState }) => {
  const { addAddress, addFiles } = useSources(draftId, botId);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const settled = useRef(sourcesState);
  useEffect(() => {
    if (settled.current !== sourcesState && sourcesState !== "busy") setSaid(null);
    settled.current = sourcesState;
  }, [sourcesState]);
  const run = async (
    label: string,
    action: () => Promise<{ failure?: { errorCode: string; message: string } | null }>,
    done: string,
  ) => {
    setBusy(label);
    setSaid(null);
    try {
      const out = await action();
      if (out?.failure)
        setSaid({ ok: false, text: crawlFailureText(out.failure.errorCode, out.failure.message) });
      else {
        setSaid({ ok: true, text: done });
        onAdded();
      }
    } catch {
      setSaid({ ok: false, text: C.add.failed });
    } finally {
      setBusy(null);
    }
  };
  const read = (event: React.FormEvent) => {
    event.preventDefault();
    if (!looksLikeAddress(address)) return setSaid({ ok: false, text: C.add.notAddress });
    void run(address, () => addAddress(address), fill(C.add.reading, { address: address.trim() }));
  };
  const choose = (picked: File | undefined) => {
    if (file.current) file.current.value = "";
    if (!picked) return;
    const problem = fileProblem(picked);
    if (problem) return setSaid({ ok: false, text: problem });
    void run(picked.name, () => addFiles([picked]), fill(C.add.added, { name: picked.name }));
  };
  return (
    <div className="ally-reads__add" data-testid="reads-from-add">
      <form className="ally-reads__add-site" onSubmit={read}>
        <label className="ally-field__label" htmlFor={`add-site-${botId}`}>
          {C.add.website}
        </label>
        <div className="ally-reads__add-row">
          <Input
            id={`add-site-${botId}`}
            className="ally-input"
            inputMode="url"
            value={address}
            placeholder={C.add.websitePlaceholder}
            onChange={e => setAddress(e.target.value)}
          />
          <Button variant={ButtonVariant.SECONDARY} type="submit" disabled={Boolean(busy)}>
            {C.add.read}
          </Button>
        </div>
      </form>
      <div className="ally-reads__add-doc">
        <span className="ally-field__label">{C.add.document}</span>
        <div className="ally-reads__add-row">
          <Button
            variant={ButtonVariant.SECONDARY}
            type="button"
            disabled={Boolean(busy)}
            onClick={() => file.current?.click()}
          >
            {C.add.choose}
          </Button>
          <span className="ally-small">{fill(C.add.hint, { mb: SOURCE_MAX_MB })}</span>
        </div>
        <Input
          ref={file}
          type="file"
          className="ally-sr-only"
          accept={SOURCE_ACCEPT}
          aria-label={C.add.choose}
          data-testid="reads-from-file"
          onChange={e => choose(e.target.files?.[0])}
        />
      </div>
      {(busy || said) && (
        <p
          className={said && !said.ok ? "ally-error" : "ally-small"}
          role={said && !said.ok ? "alert" : "status"}
          data-testid="reads-from-add-said"
        >
          {busy ? fill(C.add.uploading, { name: busy }) : said?.text}
        </p>
      )}
    </div>
  );
};

/**
 * UX2 (§4, P6): exactly what it read and what it took from each. One summary line, then each web
 * page and document with a plain status and its facts, opening into them. "Still reading" shows
 * only while something is. A file that failed says why and what to do; a file whose facts were
 * taken but couldn't be indexed says so, instead of "Couldn't read" next to facts it plainly used.
 */
export const ReadsFrom: React.FC<{ botId: string; facts: HomeFact[]; canEdit?: boolean }> = ({
  botId,
  facts,
  canEdit = false,
}) => {
  const { data: pages = [], refetch: refetchPages } = useGetSourcesQuery(botId);
  const documents = useHomeList(botId, "documents");
  const docs = (documents.items as DocWithMessage[]).filter(d => !d.archived);
  // UX3 (U6): the working copy says whether the last website it tried couldn't be reached.
  const { data: wc } = useGetChatbotWorkingCopyQuery(botId);
  const draftId = wc?.draftId ?? null;
  const { data: sources, refetch: refetchSources } = useGetBotDraftSourcesQuery(draftId ?? "", {
    skip: !draftId,
  });
  // UX3 (U15): reading ends in the background, with no change of the owner's to refresh on. The
  // checklist polls while reading; when its sources state moves, these lists follow at once.
  const { data: checklist } = useGetAssistantChecklistQuery(botId);
  const sourcesState = checklist?.items.find(i => i.id === "sources")?.state;
  const seen = useRef(sourcesState);
  useEffect(() => {
    if (seen.current === sourcesState) return;
    seen.current = sourcesState;
    if (draftId) void refetchSources();
    documents.refetch();
    void refetchPages();
  }, [sourcesState]); // eslint-disable-line react-hooks/exhaustive-deps
  const { addAddress } = useSources(draftId, botId);
  const [forget, { isLoading: forgetting }] = useForgetFailedSiteMutation();
  const [retrying, setRetrying] = useState(false);
  const failedSite =
    sources?.crawl.status === "failed" && sources.crawl.domain
      ? {
          domain: sources.crawl.domain,
          why: crawlFailureText(sources.crawl.failure?.errorCode, sources.crawl.failure?.message),
        }
      : null;
  const added = () => {
    documents.refetch();
    void refetchPages();
  };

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
      {canEdit && draftId && (
        <AddSource botId={botId} draftId={draftId} onAdded={added} sourcesState={sourcesState} />
      )}
      {/* UX3 Part 2: the onboarding's reading line, here too while something is being read. */}
      {reading && (
        <ReadingLine
          what={rows.find(r => r.status === "reading")?.title ?? ""}
          items={rows
            .filter(r => r.status !== "removed")
            .map(r => ({
              key: r.key,
              title: r.title,
              state: r.status === "reading" ? "busy" : r.status === "failed" ? "failed" : "done",
            }))}
          facts={learned}
        />
      )}
      <p className="ally-reads__summary" data-testid="reads-from-summary">
        {readsFromSummary(usedPages, usedDocs, learned)}
        {reading && <span className="ally-reads__reading"> · {C.stillReading}</span>}
      </p>
      {failedSite && (
        <div className="ally-reads__site" data-status="failed" data-testid="reads-from-site-failed">
          <span className="ally-reads__dot" aria-hidden="true" />
          <span className="ally-reads__name">
            <strong>{failedSite.domain}</strong>
            <span className="ally-small">
              {C.site.kind} · {C.site.failed}
            </span>
            <span className="ally-reads__why">{failedSite.why}</span>
            {canEdit && (
              <span className="ally-btn-row">
                <Button
                  variant={ButtonVariant.SECONDARY}
                  size="sm"
                  type="button"
                  disabled={retrying}
                  onClick={() => {
                    setRetrying(true);
                    void addAddress(failedSite.domain).finally(() => setRetrying(false));
                  }}
                >
                  {C.site.retry}
                </Button>
                <Button
                  variant={ButtonVariant.TEXT}
                  size="sm"
                  type="button"
                  disabled={forgetting}
                  onClick={() => void forget(botId)}
                >
                  {C.site.remove}
                </Button>
              </span>
            )}
          </span>
        </div>
      )}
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
                        {plainReason(row.reason) ? `${plainReason(row.reason)} ` : ""}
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
                  {/* UX3 (U17): a file that couldn't be read can be removed from here. */}
                  {canEdit && row.kind === "document" && row.status === "failed" && (
                    <Button
                      variant={ButtonVariant.TEXT}
                      size="sm"
                      type="button"
                      aria-label={fill(C.removeFileNamed, { name: row.title })}
                      onClick={() => void documents.change({ op: "remove", id: row.key })}
                    >
                      {C.removeFile}
                    </Button>
                  )}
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
