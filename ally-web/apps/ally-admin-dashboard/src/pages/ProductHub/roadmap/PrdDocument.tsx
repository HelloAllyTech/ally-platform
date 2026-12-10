import React, { useEffect, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubOpportunity,
  type HubPrdDocument,
  type HubPrdItem,
  type HubPrdSectionKey,
  useGetHubPrdDocumentQuery,
  useWriteHubPrdDocumentMutation,
} from "@api/productHubRoadmap";

import { liveCopy, prdDocCopy as d, roadmapCopy as c, shortDate } from "../copy";
import { useInterview } from "../home/IdeaInterview";
import { HubLoadingLine, HubQueryState, hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { AddSection, Lock, download, prdSections } from "./Prd";

/**
 * Chunk 10p: the PRD as a written document, on the Opportunity page (boards "Opportunity PRD ·
 * document view", 1440 and 390). ally-be writes it (Gemini) from the met checks when a piece
 * locks; each version is kept and the Version menu reads them. "How it was decided ›" opens the
 * check-by-check view.
 */

const serif = "m-0 font-serif text-[15px] leading-[1.55] text-[#161616] md:leading-[1.6]";
const h2 = "m-0 text-[16px] font-semibold text-[#161616] md:text-[17px]";
const h3 = "m-0 text-[13px] font-semibold text-[#525252]";
const sectionCls =
  "flex scroll-mt-4 flex-col gap-1.5 border-0 border-t border-solid border-[#e0e0e0] px-4 py-3 md:gap-2.5 md:px-5 md:py-4";
const blueOutline =
  "shrink-0 cursor-pointer whitespace-nowrap border border-solid border-[#0f62fe] bg-transparent px-2.5 py-[5px] text-[13px] text-[#0f62fe] hover:bg-[#edf5ff]";
const chipCls =
  "whitespace-nowrap border border-solid border-[#e0e0e0] bg-[#f4f4f4] px-1.5 py-px text-[12px] text-[#0043ce] no-underline hover:underline";

type Version = NonNullable<HubPrdDocument["version"]>;

const anchor = (code: string, key: string) => `prd-${code}-${key}`;

/** A source's chip: a Hub or admin page opens in place, the web in a new tab. */
const Chip: React.FC<{ id: string; v: Version }> = ({ id, v }) => {
  const s = v.sources[id];
  if (!s) return null;
  if (!s.href)
    return (
      <span className={`${chipCls} text-[#393939] hover:no-underline`} data-testid="prd-chip">
        {s.label}
      </span>
    );
  if (s.href.startsWith("/"))
    return (
      <Link to={s.href} className={chipCls} data-testid="prd-chip">
        {s.label}
      </Link>
    );
  return (
    <a href={s.href} target="_blank" rel="noreferrer" className={chipCls} data-testid="prd-chip">
      {s.label}
    </a>
  );
};

/** "Sources" and the section's chips, one per distinct label. */
const Sources: React.FC<{ ids: string[]; v: Version }> = ({ ids, v }) => {
  const seen = new Set<string>();
  const shown = ids.filter(id => {
    const label = v.sources[id]?.label;
    if (!label || seen.has(label)) return false;
    seen.add(label);
    return true;
  });
  if (!shown.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#6f6f6f]">
      {d.sources}
      {shown.map(id => (
        <Chip key={id} id={id} v={v} />
      ))}
    </div>
  );
};

const Para: React.FC<{ item: HubPrdItem | null | undefined; className?: string }> = ({
  item,
  className = "",
}) => (item?.text ? <p className={`${serif} ${className}`}>{item.text}</p> : null);

const List: React.FC<{ items: HubPrdItem[]; ordered?: boolean }> = ({ items, ordered }) => {
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag
      className={`m-0 flex flex-col gap-1 font-serif text-[15px] leading-[1.6] ${ordered ? "list-decimal pl-[22px]" : "list-disc pl-[18px]"}`}
    >
      {items.map((it, i) => (
        <li key={i}>{it.text}</li>
      ))}
    </Tag>
  );
};

const Check = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#24a148"
    strokeWidth="2"
    aria-hidden
  >
    <path d="M5 12l5 5 9-10" />
  </svg>
);

/** A section with nothing written: why, and where it is being settled. */
const Waiting: React.FC<{
  section: HubPrdDocument["sections"][number];
  interviewHref: string | null;
}> = ({ section, interviewHref }) => (
  <p className="m-0 text-[14px] text-[#525252]" data-testid="prd-section-waiting">
    {section.waitingOn
      ? section.waitingOn.added
        ? d.notSettled(section.waitingOn.label)
        : d.notAdded(section.waitingOn.label)
      : d.nothingFor}{" "}
    {interviewHref && section.waitingOn?.added === true && (
      <Link to={interviewHref} className="text-[#0f62fe] no-underline hover:underline">
        {d.toInterview}
      </Link>
    )}
  </p>
);

const has = (k: HubPrdSectionKey, v: Version): boolean => {
  const x = v.content;
  switch (k) {
    case "summary":
      return !!x.summary?.text;
    case "problem":
      return !!(x.problem?.who || x.problem?.pain || x.problem?.whyNow);
    case "goal":
      return !!(x.goal?.text || x.goal?.decision || x.goal?.wontDo);
    case "scope":
      return !!(x.scope?.in.length || x.scope?.out.length);
    case "userStory":
      return !!x.userStory?.text;
    case "acceptance":
      return !!x.acceptance?.length;
    case "success":
      return !!(x.success?.target || x.success?.baseline);
    case "evidence":
      return !!x.evidence?.items.length || v.evidenceToGather.length > 0;
    case "openQuestions":
      return !!x.openQuestions?.length || v.evidenceToGather.length > 0;
  }
  return false;
};

const ToGather: React.FC<{ v: Version }> = ({ v }) =>
  v.evidenceToGather.length ? (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {v.evidenceToGather.map((plan, i) => (
        <li
          key={i}
          className="bg-[#fcf4d6] px-3 py-1.5 text-[14px] text-[#684e00]"
          data-testid="prd-evidence-to-gather"
        >
          {d.evidenceToGather(plan)}
        </li>
      ))}
    </ul>
  ) : null;

const Body: React.FC<{ k: HubPrdSectionKey; v: Version }> = ({ k, v }) => {
  const x = v.content;
  switch (k) {
    case "summary":
      return <Para item={x.summary} />;
    case "problem": {
      const rows: [string, HubPrdItem | null | undefined][] = [
        [d.who, x.problem?.who],
        [d.pain, x.problem?.pain],
        [d.whyNow, x.problem?.whyNow],
      ];
      return (
        <div className="flex flex-col gap-1.5 md:grid md:grid-cols-[132px_minmax(0,1fr)] md:items-baseline md:gap-x-4 md:gap-y-2">
          {rows
            .filter(([, it]) => it?.text)
            .map(([label, it]) => (
              <React.Fragment key={label}>
                <h3 className={`${h3} mt-1 md:mt-0`}>{label}</h3>
                <Para item={it} />
              </React.Fragment>
            ))}
        </div>
      );
    }
    case "goal": {
      const dec = x.goal?.decision;
      return (
        <>
          <Para item={x.goal?.text} />
          {dec && (
            <div
              className="flex items-center gap-2 bg-[#f4f4f4] px-3 py-2 text-[14px]"
              data-testid="prd-bet-line"
            >
              <Check />
              <span>{d.betLine(dec.name, dec.bet, shortDate(dec.at))}</span>
            </div>
          )}
          <Para item={x.goal?.wontDo} />
        </>
      );
    }
    case "scope":
      return (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {!!x.scope?.in.length && (
            <div>
              <h3 className={`${h3} mb-1 !text-[#0e6027]`}>{d.inScope}</h3>
              <List items={x.scope.in} />
            </div>
          )}
          {!!x.scope?.out.length && (
            <div>
              <h3 className={`${h3} mb-1 !text-[#a2191f]`}>{d.outOfScope}</h3>
              <List items={x.scope.out} />
            </div>
          )}
        </div>
      );
    case "userStory":
      return <Para item={x.userStory} />;
    case "acceptance":
      return <List items={x.acceptance ?? []} ordered />;
    case "success": {
      const b = x.success?.baseline;
      const max = Math.max(...(b?.bars.map(r => r.value) ?? [0]), 0) || 1;
      return (
        <>
          {x.success?.target?.text && (
            <p className={`${serif} bg-[#edf5ff] px-3.5 py-2.5`}>{x.success.target.text}</p>
          )}
          {b && (
            <div className="flex flex-col gap-1.5" data-testid="prd-baseline">
              <div className="text-[13px] text-[#525252]">{d.whereItStarts(b.label)}</div>
              <div className="grid grid-cols-[70px_minmax(0,1fr)_44px] items-center gap-x-2.5 gap-y-1 text-[13px]">
                {b.bars.map((r, i) => (
                  <React.Fragment key={`${r.label}-${i}`}>
                    <span className="truncate">{r.label}</span>
                    <div className="h-2.5 bg-[#e0e0e0]">
                      <div
                        className="h-2.5"
                        style={{
                          width: `${Math.max(0, (r.value / max) * 100)}%`,
                          background: i === 0 ? "#8d8d8d" : "#0f62fe",
                        }}
                      />
                    </div>
                    <span className="text-right tabular-nums">{r.value}</span>
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}
        </>
      );
    }
    case "evidence":
      return (
        <>
          {!!x.evidence?.items.length && (
            <ol className="m-0 flex list-none flex-col p-0">
              {x.evidence.items.map((it, i) => (
                <li
                  key={i}
                  className="grid grid-cols-[22px_minmax(0,1fr)] items-baseline gap-2.5 border-0 border-t border-solid border-[#f0f0f0] py-[7px] text-[14px] leading-[1.45] md:grid-cols-[22px_minmax(0,1fr)_auto]"
                >
                  <span className="tabular-nums text-[#6f6f6f]">{i + 1}</span>
                  <span>{it.text}</span>
                  <span className="col-start-2 flex flex-wrap gap-1 md:col-start-auto">
                    {it.sources.slice(0, 2).map(id => (
                      <Chip key={id} id={id} v={v} />
                    ))}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <ToGather v={v} />
        </>
      );
    case "openQuestions":
      return (
        <>
          {!!x.openQuestions?.length && <List items={x.openQuestions} />}
          <ToGather v={v} />
        </>
      );
  }
  return null;
};

/** Copy for Claude Code (an icon on a phone) and Download: both carry this version. */
const copyDoc = async (code: string, title: string, markdown: string) => {
  try {
    await navigator.clipboard.writeText(c.doc.claudePromptPrd(code, title, markdown));
    toast.success(c.doc.copied);
  } catch {
    toast.error(c.doc.copyFailed);
  }
};

const VersionMenu: React.FC<{
  doc: HubPrdDocument;
  v: Version;
  onPick: (n: number) => void;
}> = ({ doc, v, onPick }) => (
  <label className="hidden min-w-0 items-center gap-1.5 text-[13px] text-[#525252] md:inline-flex">
    {d.version}
    <select
      value={v.version}
      onChange={e => onPick(Number(e.target.value))}
      className="min-w-0 max-w-[240px] cursor-pointer truncate border-0 border-b border-solid border-[#8d8d8d] bg-[#f4f4f4] px-1.5 py-[3px] text-[13px] text-[#161616]"
      data-testid="prd-version-menu"
    >
      {doc.versions.map(o => (
        <option key={o.version} value={o.version}>
          {d.versionOption(o.version, shortDate(o.writtenAt), o.label)}
        </option>
      ))}
    </select>
  </label>
);

const Refresh = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#8e6a00"
    strokeWidth="2"
    aria-hidden
    className="mt-0.5 shrink-0"
  >
    <path d="M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4" />
  </svg>
);

/** The PRD article: header, section links, the sections, the footer. */
export const PrdDocumentView: React.FC<{
  doc: HubPrdDocument;
  title: string;
  interviewHref: string | null;
  onPick: (n: number) => void;
  onRetry: () => void;
  retrying: boolean;
}> = ({ doc, title, interviewHref, onPick, onRetry, retrying }) => {
  const v = doc.version;
  const header = (
    <div className="flex items-center gap-2 border-0 border-b border-solid border-[#e0e0e0] px-4 py-2.5 md:gap-2.5 md:px-5 md:py-3">
      <span className="hidden md:inline-flex">
        <Lock locked={doc.status === "ready" && !doc.beingUpdated.length} />
      </span>
      <span className="text-[14px] font-semibold md:text-[15px]">{d.title}</span>
      {v && (
        <>
          <VersionMenu doc={doc} v={v} onPick={onPick} />
          <span className="text-[12px] text-[#525252] md:hidden">
            {d.versionShort(v.version, shortDate(v.writtenAt))}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            className={`${blueOutline} hidden md:inline-block`}
            onClick={() => void copyDoc(doc.code, title, doc.markdown ?? "")}
          >
            {c.doc.copyForClaude}
          </button>
          <button
            type="button"
            aria-label={c.doc.copyForClaude}
            className="flex h-8 w-9 cursor-pointer items-center justify-center border border-solid border-[#c6c6c6] bg-transparent text-[#161616] md:hidden"
            onClick={() => void copyDoc(doc.code, title, doc.markdown ?? "")}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden
            >
              <rect x="8" y="8" width="12" height="12" />
              <path d="M4 16V4h12" />
            </svg>
          </button>
          <button
            type="button"
            className={`${blueOutline} hidden md:inline-block`}
            onClick={() => download(doc.fileName, doc.markdown ?? "")}
          >
            {c.doc.download}
          </button>
        </>
      )}
    </div>
  );

  if (!v) {
    return (
      <article
        aria-label={d.title}
        className="border border-solid border-[#e0e0e0] bg-white"
        data-testid="prd-document"
      >
        {header}
        <div className="px-4 py-4 md:px-5" data-testid={`prd-state-${doc.status}`}>
          {doc.status === "writing" && <HubLoadingLine label={d.writing} />}
          {doc.status === "failed" && (
            <p role="alert" className="m-0 text-[14px] text-[#161616]">
              {d.failed} ·{" "}
              <button
                type="button"
                disabled={retrying}
                onClick={onRetry}
                className="cursor-pointer border-0 bg-transparent p-0 text-[14px] text-[#0f62fe] hover:underline disabled:opacity-50"
              >
                {retrying ? liveCopy.saving : liveCopy.retry}
              </button>
            </p>
          )}
          {doc.status === "empty" && (
            <p className="m-0 text-[14px] text-[#525252]">
              {d.nothingLocked}{" "}
              {interviewHref && (
                <Link to={interviewHref} className="text-[#0f62fe] no-underline hover:underline">
                  {d.toInterview}
                </Link>
              )}
            </p>
          )}
        </div>
        <Footer doc={doc} />
      </article>
    );
  }

  return (
    <article
      aria-label={d.title}
      className="-mx-4 border-0 border-y border-solid border-[#e0e0e0] bg-white md:mx-0 md:border-x"
      data-testid="prd-document"
    >
      {header}
      {(doc.beingUpdated.length > 0 || doc.writing) && (
        <div
          className="flex items-start gap-2 bg-[#fcf4d6] px-4 py-2 text-[13px] leading-[1.4] md:px-5"
          data-testid="prd-being-updated"
        >
          <Refresh />
          <span>
            {doc.beingUpdated.length
              ? d.beingUpdated(doc.beingUpdated, v.version)
              : d.writingNext(v.version + 1)}
          </span>
        </div>
      )}
      <nav
        aria-label={d.sectionsNav}
        className="flex gap-3.5 overflow-x-auto whitespace-nowrap border-0 border-b border-solid border-[#e0e0e0] px-4 py-2 text-[13px] md:px-5"
      >
        {doc.sections.map(s => (
          <a
            key={s.key}
            href={`#${anchor(doc.code, s.key)}`}
            onClick={e => {
              e.preventDefault();
              document
                .getElementById(anchor(doc.code, s.key))
                ?.scrollIntoView({ behavior: "smooth" });
            }}
            className={`text-[#0f62fe] no-underline hover:underline ${
              s.key === "success" || s.key === "openQuestions" ? "hidden md:inline" : ""
            }`}
          >
            <span className="hidden md:inline">{d.nav[s.key]?.[0] ?? s.heading}</span>
            <span className="md:hidden">{d.nav[s.key]?.[1] ?? s.heading}</span>
          </a>
        ))}
      </nav>
      {doc.sections.map((s, i) => {
        const written = has(s.key, v);
        const ids = v.sectionSources[s.key] ?? [];
        const head =
          s.key === "evidence" && v.content.evidence?.header ? (
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className={h2}>{s.heading}</h2>
              <span className="text-[13px] text-[#525252]">{v.content.evidence.header}</span>
            </div>
          ) : (
            <h2 className={h2}>{s.heading}</h2>
          );
        return (
          <section
            key={s.key}
            id={anchor(doc.code, s.key)}
            className={`${sectionCls} ${i === 0 ? "!border-t-0" : ""}`}
            data-testid={`prd-section-${s.key}`}
          >
            {head}
            {written ? (
              <>
                <Body k={s.key} v={v} />
                {s.key !== "evidence" && <Sources ids={ids} v={v} />}
              </>
            ) : (
              <Waiting section={s} interviewHref={interviewHref} />
            )}
          </section>
        );
      })}
      <Footer doc={doc} />
    </article>
  );
};

const Footer: React.FC<{ doc: HubPrdDocument }> = ({ doc }) => (
  <div className="flex flex-wrap items-center gap-2.5 border-0 border-t border-solid border-[#e0e0e0] bg-[#fafafa] px-4 py-3 text-[13px] text-[#525252] md:px-5">
    {doc.version && (
      <span data-testid="prd-footer">
        {d.footer(
          doc.version.checks,
          doc.version.pieces,
          doc.version.version,
          shortDate(doc.version.writtenAt),
        )}
      </span>
    )}
    <span className="flex-1" />
    <Link
      to={hubPath.opportunityPrd(doc.code)}
      className="text-[#0f62fe] no-underline hover:underline"
    >
      {d.howDecided}
    </Link>
  </div>
);

/**
 * The PRD document for an Opportunity: reads it (which starts the first pass when there is no
 * version yet), polls while a pass is writing, and offers Retry when one failed.
 */
export const PrdDocument: React.FC<{
  code: string;
  title: string;
  interviewHref: string | null;
}> = ({ code, title, interviewHref }) => {
  const [picked, setPicked] = useState<number | null>(null);
  const [watching, setWatching] = useState(false);
  const query = useGetHubPrdDocumentQuery({ code, version: picked }, hubWatch(watching, 4_000));
  const doc = query.data;
  const writing = doc?.status === "writing" || !!doc?.writing;
  // Poll while a pass writes; stop once it has written or failed.
  useEffect(() => setWatching(writing), [writing]);
  const [write, { isLoading: retrying }] = useWriteHubPrdDocumentMutation();
  const retry = async () => {
    try {
      await write(code).unwrap();
      setWatching(true);
    } catch (e) {
      toast.error(hubErrorMessage(e, d.failed));
    }
  };
  return (
    <HubQueryState query={query} loading={d.loading} failed={d.loadFailed} className="px-1">
      {doc && (
        <PrdDocumentView
          doc={doc}
          title={title}
          interviewHref={interviewHref}
          onPick={n => setPicked(n === doc.latest ? null : n)}
          onRetry={() => void retry()}
          retrying={retrying}
        />
      )}
    </HubQueryState>
  );
};

/** The aside's "PRD sections": each needed piece's lock, and the optional ones to add. */
export const PrdSectionsCard: React.FC<{ o: HubOpportunity }> = ({ o }) => {
  const all = prdSections(o);
  const needed = all.filter(s => s.needed);
  const addable = all.filter(s => !s.needed && s.canAdd && s.ideaPieceId);
  const locked = needed.filter(s => s.state === "locked").length;
  const interview = useInterview(o.ideaId ?? "", !o.ideaId || locked === needed.length);
  const running = !!interview.data?.working || interview.settling;
  const interviewing = running ? (interview.data?.piece?.id ?? null) : null;
  if (!all.length) return null;
  return (
    <section
      className="flex flex-col gap-2 border border-solid border-[#e0e0e0] bg-white px-4 pb-3.5 pt-3"
      data-testid="prd-sections-card"
    >
      <div className="text-[14px] font-semibold">{d.sideTitle}</div>
      {needed.map(s => (
        <div key={s.pieceKey} className="flex items-center gap-2 text-[13px]">
          {s.state === "locked" ? (
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#24a148"
              strokeWidth="2"
              aria-label={c.view.locked}
              role="img"
            >
              <path d="M5 12l5 5 9-10" />
            </svg>
          ) : (
            <Lock locked={false} size={14} />
          )}
          <span className="min-w-0 flex-1 break-words">{s.label}</span>
          <span className="whitespace-nowrap text-[12px] text-[#6f6f6f]">
            {s.state === "locked"
              ? d.lockedOn(shortDate(s.lockedAt))
              : s.ideaPieceId && s.ideaPieceId === interviewing
                ? liveCopy.interviewing
                : d.stillOpen(s.met, s.total)}
          </span>
        </div>
      ))}
      {addable.map(s => (
        <div key={s.pieceKey} className="flex items-center gap-2 text-[13px] text-[#525252]">
          <span aria-hidden className="inline-block w-3.5 text-center text-[#8d8d8d]">
            +
          </span>
          <span className="min-w-0 flex-1 break-words">
            {s.label} <span className="whitespace-nowrap text-xs">· {c.prd.optional}</span>
          </span>
          {o.ideaId && <AddSection ideaId={o.ideaId} section={s} />}
        </div>
      ))}
    </section>
  );
};
