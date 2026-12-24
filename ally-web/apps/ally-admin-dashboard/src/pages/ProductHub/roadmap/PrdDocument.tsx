import React, { useEffect, useId, useRef, useState } from "react";

import { Edit } from "@carbon/icons-react";
import ReactMarkdown, { type Components } from "react-markdown";
import { Link } from "react-router-dom";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubOpportunity,
  type HubPrdDocument,
  type HubPrdItem,
  type HubPrdSectionKey,
  useEditHubPrdSectionMutation,
  useGetHubPrdDocumentQuery,
  useReviewHubPrdSectionMutation,
  useWriteHubPrdDocumentMutation,
} from "@api/productHubRoadmap";

import { Button } from "../HubButton";
import { AddSection, Lock, download, prdSections } from "./Prd";
import { DecisionCard } from "../components/DecisionCard";
import { InfoDetails } from "../components/InfoDetails";
import {
  decisionCardCopy as dc,
  liveCopy,
  oppChatCopy as chatCopy,
  prdDocCopy as d,
  roadmapCopy as c,
  shortDate,
} from "../copy";
import { useInterview } from "../home/IdeaInterview";
import { SuggestionCard } from "../home/OpportunityChat";
import { HubLoadingLine, HubQueryState, hubWatch } from "../hubLive";
import { usePhone } from "../usePhone";

/**
 * Chunk 10p: the PRD as a written document, on the Opportunity page (boards "Opportunity PRD ·
 * document view", 1440 and 390). ally-be writes it (Gemini) from the met checks when a piece
 * locks; each version is kept and the Version menu reads them. "How it was decided ›" opens the
 * check-by-check view.
 */

const serif = "m-0 font-serif text-md leading-[1.55] text-typography-900 md:leading-[1.6]";
const h2 = "m-0 text-lg font-semibold text-typography-900 md:text-lg";
const h3 = "m-0 text-sm font-semibold text-typography-700";
const sectionCls =
  "flex scroll-mt-4 flex-col gap-1.5 border-0 border-t border-solid border-border-light px-4 py-3 md:gap-2.5 md:px-5 md:py-4";
// 12-15 (owner, canvas "Product Hub · design"): sources are quiet grey links, not boxed chips.
const chipCls =
  "whitespace-nowrap text-xs text-typography-700 underline decoration-dotted underline-offset-2 hover:text-typography-900";

// 12-24: Edit and who edited a section show while it is pointed at or holds the focus; always on a
// touch screen, which has neither.
const QUIET =
  "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100 [@media(hover:none)]:opacity-100";

type Version = NonNullable<HubPrdDocument["version"]>;

const anchor = (code: string, key: string) => `prd-${code}-${key}`;

/** A source's chip: a Hub or admin page opens in place, the web in a new tab. */
const Chip: React.FC<{ id: string; v: Version }> = ({ id, v }) => {
  const s = v.sources[id];
  if (!s) return null;
  if (!s.href)
    return (
      <span className={`${chipCls} no-underline`} data-testid="prd-chip">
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
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-typography-700">
      {d.sources}:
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
      className={`m-0 flex flex-col gap-1 font-serif text-md leading-[1.6] ${ordered ? "list-decimal pl-[22px]" : "list-disc pl-[18px]"}`}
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
    stroke="currentColor"
    className="text-success-400"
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
  <p className="m-0 text-base text-typography-700" data-testid="prd-section-waiting">
    {section.waitingOn
      ? section.waitingOn.added
        ? d.notSettled(section.waitingOn.label)
        : d.notAdded(section.waitingOn.label)
      : d.nothingFor}{" "}
    {interviewHref && section.waitingOn?.added === true && (
      <Link to={interviewHref} className="text-primary-500 no-underline hover:underline">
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
    case "users":
      return !!(x.users?.who || x.users?.context);
    case "existing":
      // Written in the new layout even when research found nothing: it says what it searched.
      return !!x.existing;
    case "requirements":
      return !!x.requirements?.length;
    case "assumptions":
      return !!x.assumptions?.length;
    case "configuration":
    case "dependsOn":
    case "alternatives":
      return !!x[k]?.length;
    case "reach":
      return !!x.reach?.text;
  }
  return false;
};

/** A label beside its paragraph, as Problem lays out who, the pain and why now. */
const Rows: React.FC<{ rows: [string, HubPrdItem | null | undefined][] }> = ({ rows }) => (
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

/** Chunk 10t: what research found the product already has, then what it searched. */
const Existing: React.FC<{ e: NonNullable<Version["content"]["existing"]> }> = ({ e }) => {
  const found = !!e.text?.text || e.items.length > 0;
  return (
    <>
      <Para item={e.text} />
      {e.items.length > 0 && <List items={e.items} />}
      {!found && (
        <p className="m-0 text-base text-typography-700" data-testid="prd-existing-none">
          {e.searched.length ? d.foundNothing : d.notSearched}
        </p>
      )}
      {/* 12-14: what it searched is background: behind an ⓘ, not a list in the PRD. */}
      {e.searched.length > 0 && (
        <span className="self-start">
          <InfoDetails label={d.searched} items={e.searched} testId="prd-existing-searched" />
        </span>
      )}
    </>
  );
};

const ToGather: React.FC<{ v: Version }> = ({ v }) =>
  v.evidenceToGather.length ? (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {v.evidenceToGather.map((plan, i) => (
        <li
          key={i}
          className="bg-warning-50 px-3 py-1.5 text-base text-warning-600"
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
    case "problem":
      return (
        <Rows
          rows={[
            [d.who, x.problem?.who],
            [d.pain, x.problem?.pain],
            [d.whyNow, x.problem?.whyNow],
          ]}
        />
      );
    case "users":
      return (
        <Rows
          rows={[
            [d.who, x.users?.who],
            [d.situation, x.users?.context],
          ]}
        />
      );
    case "existing":
      return x.existing ? <Existing e={x.existing} /> : null;
    case "requirements":
      return (
        <ol className="m-0 flex list-none flex-col gap-3 p-0" data-testid="prd-requirements">
          {(x.requirements ?? []).map((r, i) => (
            <li key={i} className="flex flex-col gap-1.5" data-testid="prd-requirement">
              <h3 className={h3}>
                {i + 1}. {r.title ?? d.requirementN(i + 1)}
              </h3>
              <Para item={r.text} />
              {r.acceptance.length > 0 && (
                <div className="flex flex-col gap-1 pl-3" data-testid="prd-requirement-criteria">
                  <span className="text-sm text-typography-700">{d.criteria}</span>
                  <List items={r.acceptance} />
                </div>
              )}
            </li>
          ))}
        </ol>
      );
    case "assumptions":
      return (
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-[18px] font-serif text-md leading-[1.6]">
          {(x.assumptions ?? []).map((a, i) => (
            <li key={i} data-testid="prd-assumption">
              {a.text.text}
              {a.check?.text && (
                <span className="block font-sans text-sm text-typography-700">
                  {d.howToCheck} {a.check.text}
                </span>
              )}
            </li>
          ))}
        </ul>
      );
    case "configuration":
    case "dependsOn":
    case "alternatives":
      return <List items={x[k] ?? []} />;
    case "reach":
      return <Para item={x.reach} />;
    case "goal": {
      const dec = x.goal?.decision;
      return (
        <>
          <Para item={x.goal?.text} />
          {dec && (
            <div
              className="flex items-center gap-2 bg-background-secondary px-3 py-2 text-base"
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
              <h3 className={`${h3} mb-1 !text-success-600`}>{d.inScope}</h3>
              <List items={x.scope.in} />
            </div>
          )}
          {!!x.scope?.out.length && (
            <div>
              <h3 className={`${h3} mb-1 !text-destructive-600`}>{d.outOfScope}</h3>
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
            <p className={`${serif} bg-primary-50 px-3.5 py-2.5`}>{x.success.target.text}</p>
          )}
          {b && (
            <div className="flex flex-col gap-1.5" data-testid="prd-baseline">
              <div className="text-sm text-typography-700">{d.whereItStarts(b.label)}</div>
              <div className="grid grid-cols-[70px_minmax(0,1fr)_44px] items-center gap-x-2.5 gap-y-1 text-sm">
                {b.bars.map((r, i) => (
                  <React.Fragment key={`${r.label}-${i}`}>
                    <span className="truncate">{r.label}</span>
                    <div className="h-2.5 bg-background-tertiary">
                      <div
                        className={`h-2.5 ${i === 0 ? "bg-neutral-400" : "bg-primary-500"}`}
                        style={{ width: `${Math.max(0, (r.value / max) * 100)}%` }}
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
                  className="grid grid-cols-[22px_minmax(0,1fr)] items-baseline gap-2.5 border-0 border-t border-solid border-border-light py-[7px] text-base leading-[1.45] md:grid-cols-[22px_minmax(0,1fr)_auto]"
                >
                  <span className="tabular-nums text-typography-500">{i + 1}</span>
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
  <label className="hidden min-w-0 items-center text-sm text-typography-700 md:inline-flex">
    <span className="sr-only">{d.version}</span>
    <select
      value={v.version}
      onChange={e => onPick(Number(e.target.value))}
      className="min-w-0 max-w-[150px] cursor-pointer truncate border-0 bg-transparent p-0 text-sm text-typography-700 hover:text-typography-900"
      data-testid="prd-version-menu"
    >
      {doc.versions.map(o => (
        <option key={o.version} value={o.version}>
          {d.versionOption(o.version, shortDate(o.writtenAt), o.label, o.author, o.changeSummary)}
        </option>
      ))}
    </select>
  </label>
);

/** A section a person wrote: their Markdown, set like the rest of the document. */
const md: Components = {
  p: ({ children }) => <p className={serif}>{children}</p>,
  ul: ({ children }) => (
    <ul className={`${serif} flex list-disc flex-col gap-1 pl-5`}>{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className={`${serif} flex list-decimal flex-col gap-1 pl-5`}>{children}</ol>
  ),
  blockquote: ({ children }) => (
    <blockquote className="m-0 bg-primary-50 px-3.5 py-2.5 [&>p]:m-0">{children}</blockquote>
  ),
  h1: ({ children }) => <h3 className={h3}>{children}</h3>,
  h2: ({ children }) => <h3 className={h3}>{children}</h3>,
  h3: ({ children }) => <h3 className={h3}>{children}</h3>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer" className="text-primary-500">
      {children}
    </a>
  ),
};

const EditedBody: React.FC<{ markdown: string }> = ({ markdown }) => (
  <div className="flex flex-col gap-2.5" data-testid="prd-edited-body">
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={md}>
      {markdown}
    </ReactMarkdown>
  </div>
);

/** Edit, in place: the section's Markdown, a line on what changed, Save and Cancel. */
const SectionEditor: React.FC<{
  code: string;
  heading: string;
  k: HubPrdSectionKey;
  v: Version;
  onClose: () => void;
}> = ({ code, heading, k, v, onClose }) => {
  const [text, setText] = useState(v.sectionMarkdown[k] ?? "");
  const [summary, setSummary] = useState("");
  const [save, { isLoading }] = useEditHubPrdSectionMutation();
  const submit = async () => {
    if (!text.trim()) {
      toast.error(d.emptyEdit);
      return;
    }
    try {
      const doc = await save({
        code,
        key: k,
        markdown: text,
        summary: summary.trim() || undefined,
        baseVersion: v.version,
      }).unwrap();
      toast.success(d.saved(doc.latest ?? v.version + 1));
      onClose();
    } catch (e) {
      toast.error(hubErrorMessage(e, d.saveFailed));
    }
  };
  return (
    <form
      className="flex flex-col gap-2.5"
      data-testid="prd-section-editor"
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
    >
      <textarea
        aria-label={d.markdownLabel(heading)}
        value={text}
        onChange={e => setText(e.target.value)}
        rows={Math.min(18, Math.max(5, text.split("\n").length + 1))}
        maxLength={8000}
        autoFocus
        className="w-full resize-y border-0 border-b border-solid border-border-dark bg-background-secondary px-3 py-2.5 font-mono text-sm leading-[1.55] text-typography-900 outline-none focus:outline focus:outline-2 focus:outline-primary-500"
      />
      <label className="flex flex-col gap-1 text-xs text-typography-700">
        {d.whatChanged}
        <input
          value={summary}
          onChange={e => setSummary(e.target.value)}
          maxLength={200}
          placeholder={d.whatChangedHint}
          className="h-8 border-0 border-b border-solid border-border-dark bg-background-secondary px-3 text-base text-typography-900 outline-none focus:outline focus:outline-2 focus:outline-primary-500"
        />
      </label>
      <div className="flex gap-2">
        <Button kind="primary" size="sm" type="submit" disabled={isLoading}>
          {isLoading ? d.saving : d.save}
        </Button>
        <button
          type="button"
          onClick={onClose}
          disabled={isLoading}
          className="h-8 cursor-pointer border border-solid border-border-medium bg-transparent px-4 text-base text-typography-900"
        >
          {d.cancel}
        </button>
      </div>
    </form>
  );
};

const KEEP_MINE = "mine";
const USE_HUB = "hub";

/**
 * Under a section a person edited: who and when. When a later pass wrote new text for it and the
 * reader decides (board D), the choice is the shared card inline: Keep mine (Recommended: people's
 * words win) or Use the Hub's text, with the Hub's text one click away. Anyone else keeps the quiet
 * "the Hub has new material · Review" line and can read the Hub's text.
 */
const EditedNote: React.FC<{
  code: string;
  k: HubPrdSectionKey;
  v: Version;
  canChoose: boolean;
}> = ({ code, k, v, canChoose }) => {
  const edit = v.edits[k];
  // Revamp R9: an edit suggested in the chat has its own card (ChatSuggestion).
  const proposal = v.proposals[k]?.from === "chat" ? undefined : v.proposals[k];
  const [open, setOpen] = useState(false);
  const [review, { isLoading }] = useReviewHubPrdSectionMutation();
  if (!edit) return null;
  const choose = async (choice: "hub" | "mine") => {
    try {
      await review({ code, key: k, choice, baseVersion: v.version }).unwrap();
      setOpen(false);
    } catch (e) {
      toast.error(hubErrorMessage(e, d.reviewFailed));
    }
  };
  const hubView: Version | null = proposal
    ? {
        ...v,
        content: { ...v.content, [k]: proposal.content } as Version["content"],
        sectionSources: { ...v.sectionSources, [k]: proposal.sources },
        edits: {},
      }
    : null;
  const hubText = open && hubView && (
    <div
      className="flex flex-col gap-2.5 border-0 border-l-[3px] border-solid border-warning-200 bg-background-secondary px-3.5 py-3"
      data-testid="prd-review"
    >
      <p className="m-0 text-sm text-typography-700">{d.reviewIntro}</p>
      <Body k={k} v={hubView} />
      <Sources ids={proposal!.sources} v={v} />
    </div>
  );

  if (proposal && canChoose)
    return (
      <div className="flex flex-col gap-2" data-testid="prd-edited-note">
        <DecisionCard
          kind="review"
          compact
          testId="prd-review-card"
          context={
            <>
              {dc.prd.context(dc.prd.edit(edit.name), shortDate(edit.at))} ·{" "}
              <span className="text-warning-500">{d.hubHasNew}</span>
            </>
          }
          question={dc.prd.question}
          options={[
            {
              key: KEEP_MINE,
              label: d.keepMine,
              description: dc.prd.keepWhat,
              recommended: true,
              reason: dc.prd.keepReason,
              sources: [dc.prd.version(v.version)],
            },
            { key: USE_HUB, label: d.useHub, description: dc.prd.hubWhat },
          ]}
          box={false}
          after={hubText}
          busy={isLoading}
          primary={{
            label: dc.confirm,
            ready: x => x.picked.length > 0,
            onConfirm: x => void choose(x.picked[0] === USE_HUB ? "hub" : "mine"),
          }}
          moves={[
            {
              label: open ? dc.prd.hideHub : dc.prd.showHub,
              tone: "link",
              onSelect: () => setOpen(o => !o),
            },
          ]}
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-2" data-testid="prd-edited-note">
      <p className="m-0 text-xs text-typography-700">
        {d.editedBy(edit.name, shortDate(edit.at))}
        {proposal && (
          <>
            {" · "}
            <span className="text-warning-500">{d.hubHasNew}</span>
            {" · "}
            <Button kind="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(o => !o)}>
              {open ? d.hideReview : d.review}
            </Button>
          </>
        )}
      </p>
      {hubText}
    </div>
  );
};

/**
 * Revamp R9 / 12-15: an edit the Hub suggested in the Opportunity's chat, in place of its section's
 * text while it waits: what changes, then Accept edit and Reject. The chat points here.
 */
const ChatSuggestion: React.FC<{
  code: string;
  k: HubPrdSectionKey;
  heading: string;
  v: Version;
  canChoose: boolean;
}> = ({ code, k, heading, v, canChoose }) => {
  const p = v.proposals[k];
  if (p?.from !== "chat" || !p.markdown) return null;
  return (
    <SuggestionCard
      code={code}
      canEdit={canChoose}
      inPrd={{ by: p.by ?? null }}
      s={{
        section: k,
        heading,
        markdown: p.markdown,
        before: v.sectionMarkdown[k] ?? "",
        note: p.note ?? null,
        version: v.version,
        state: "waiting",
      }}
    />
  );
};

const Refresh = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden
    className="mt-0.5 shrink-0 text-warning-500"
  >
    <path d="M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4" />
  </svg>
);

/**
 * The header's ⋯ (12-15): what used to crowd the header and the footer. Download, how this PRD was
 * decided, then a quiet line or two: the page's own note (its leader and build) and the checks this
 * version passed. Escape or a click outside closes it, and Escape puts focus back on ⋯.
 */
const MoreMenu: React.FC<{ doc: HubPrdDocument; headerNote?: React.ReactNode }> = ({
  doc,
  headerNote,
}) => {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const item =
    "block w-full cursor-pointer border-0 bg-transparent px-4 py-2 text-left text-sm text-typography-900 no-underline hover:bg-background-secondary";
  return (
    <div ref={wrap} className="relative shrink-0" data-testid="prd-more">
      <button
        ref={button}
        type="button"
        aria-label={d.more}
        title={d.more}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(v => !v)}
        className="flex size-8 cursor-pointer items-center justify-center border border-solid border-border-medium bg-white text-typography-900 hover:bg-background-secondary"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="19" cy="12" r="1.6" />
        </svg>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 top-[calc(100%+4px)] z-30 w-[280px] whitespace-normal border border-solid border-border-medium bg-white py-1.5 shadow-[0_4px_16px_rgba(0,0,0,0.16)]"
      >
        <button
          type="button"
          className={item}
          onClick={() => {
            download(doc.fileName, doc.markdown ?? "");
            setOpen(false);
          }}
        >
          {c.doc.download}
        </button>
        {(headerNote || doc.version) && (
          <div className="mt-1.5 flex flex-col gap-1 border-0 border-t border-solid border-border-light px-4 pb-1 pt-2.5 text-xs text-typography-700">
            {headerNote && <span data-testid="prd-header-note">{headerNote}</span>}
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
          </div>
        )}
      </div>
    </div>
  );
};

/** The PRD article: one header line, then the sections. */
export const PrdDocumentView: React.FC<{
  doc: HubPrdDocument;
  title: string;
  interviewHref: string | null;
  onPick: (n: number) => void;
  onRetry: () => void;
  retrying: boolean;
  /** 12-15: a short line in the header (the chat-and-PRD page: its leader and build). */
  headerNote?: React.ReactNode;
}> = ({ doc, title, interviewHref, onPick, onRetry, retrying, headerNote }) => {
  const v = doc.version;
  const [editing, setEditing] = useState<HubPrdSectionKey | null>(null);
  const phone = usePhone();
  // Only the latest version is edited; an older one is read as it was.
  const editable = doc.canEdit && !!v && v.version === doc.latest;
  const updating = doc.beingUpdated.length > 0 || doc.writing;
  // 12-15 (owner, canvas "Product Hub · design"): one quiet line. The PRD, its version, "Updating…"
  // while a pass writes, Copy for Claude Code, and ⋯ for the rest (Download,
  // the leader and build, the checks it passed).
  const header = (
    <div className="flex items-center gap-x-2.5 whitespace-nowrap border-0 border-b border-solid border-border-light px-4 py-2.5 md:px-5">
      <span className="text-base font-semibold md:text-md">{d.title}</span>
      {v && (
        <>
          <VersionMenu doc={doc} v={v} onPick={onPick} />
          <span className="text-xs text-typography-700 md:hidden">
            {d.versionShort(v.version, shortDate(v.writtenAt))}
          </span>
        </>
      )}
      {v && updating && (
        <span
          className="flex min-w-0 items-center gap-1 truncate text-sm text-warning-700"
          title={
            doc.beingUpdated.length
              ? d.beingUpdated(doc.beingUpdated, v.version)
              : d.writingNext(v.version + 1)
          }
          data-testid="prd-being-updated"
        >
          <Refresh />
          <span className="truncate">
            {doc.beingUpdated.length ? d.updatingShort(doc.beingUpdated) : d.writingShort}
          </span>
        </span>
      )}
      {v && (
        <>
          <span className="flex-1" />
          <button
            type="button"
            className="hidden shrink-0 cursor-pointer border-0 bg-transparent px-1 text-sm text-primary-500 hover:underline md:inline-block"
            onClick={() => void copyDoc(doc.code, title, doc.markdown ?? "")}
          >
            {c.doc.copyForClaude}
          </button>
          <button
            type="button"
            aria-label={c.doc.copyForClaude}
            className="flex h-8 w-9 shrink-0 cursor-pointer items-center justify-center border border-solid border-border-medium bg-transparent text-typography-900 md:hidden"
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
          <MoreMenu doc={doc} headerNote={headerNote} />
        </>
      )}
    </div>
  );

  if (!v) {
    return (
      <article
        aria-label={d.title}
        className="border border-solid border-border-light bg-white"
        data-testid="prd-document"
      >
        {header}
        <div className="px-4 py-4 md:px-5" data-testid={`prd-state-${doc.status}`}>
          {doc.status === "writing" && <HubLoadingLine label={d.writing} />}
          {doc.status === "failed" && (
            <p role="alert" className="m-0 text-base text-typography-900">
              {d.failed} ·{" "}
              <Button kind="ghost" size="sm" disabled={retrying} onClick={onRetry}>
                {retrying ? liveCopy.saving : liveCopy.retry}
              </Button>
            </p>
          )}
          {doc.status === "empty" && (
            <p className="m-0 text-base text-typography-700">
              {d.nothingLocked}{" "}
              {interviewHref && (
                <Link to={interviewHref} className="text-primary-500 no-underline hover:underline">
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
      className="-mx-4 border-0 border-y border-solid border-border-light bg-white md:mx-0 md:border-x"
      data-testid="prd-document"
    >
      {header}
      {doc.sections.map((s, i) => {
        const edit = v.edits[s.key];
        const written = !!edit || has(s.key, v);
        // 12-15 (owner): an edit suggested in the chat waits in its section, highlighted, with
        // what changes in place of the text and Accept edit / Reject there.
        const proposal = v.proposals[s.key];
        const suggested = proposal?.from === "chat" && !!proposal.markdown && editing !== s.key;
        const ids = v.sectionSources[s.key] ?? [];
        const editButton =
          editable && editing !== s.key ? (
            <Button
              kind="ghost"
              size="sm"
              aria-label={d.editLabel(s.heading)}
              onClick={() => setEditing(s.key)}
              data-testid={`prd-edit-${s.key}`}
            >
              {phone ? <Edit size={20} /> : d.edit}
            </Button>
          ) : null;
        // With a Hub version waiting too, who edited it is part of that choice (`EditedNote`).
        const editedBy =
          edit && editing !== s.key && !v.proposals[s.key] ? (
            <span className="text-xs text-typography-700 max-md:hidden" data-testid="prd-edited-by">
              {d.editedBy(edit.name, shortDate(edit.at))}
            </span>
          ) : null;
        // 12-24: too few people or sources back it so far (a person's edit settles it).
        const needsEvidence = v.needsEvidence?.includes(s.key) ? (
          <p className="m-0 text-sm text-warning-700" data-testid={`prd-needs-evidence-${s.key}`}>
            {d.needsEvidence}
          </p>
        ) : null;
        const head = (
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className={h2}>
              {s.heading}
              {suggested && (
                <span className="font-normal text-warning-700"> · {chatCopy.suggestedTag}</span>
              )}
            </h2>
            {s.key === "evidence" && !edit && v.content.evidence?.header && (
              <span className="text-sm text-typography-700">{v.content.evidence.header}</span>
            )}
            {(editButton || editedBy) && (
              <span className={`ml-auto flex items-center gap-3 ${QUIET}`}>
                {editedBy}
                {editButton}
              </span>
            )}
          </div>
        );
        return (
          <section
            key={s.key}
            id={anchor(doc.code, s.key)}
            className={`group ${sectionCls} ${i === 0 ? "!border-t-0" : ""} ${
              suggested ? "bg-warning-50" : ""
            }`}
            data-testid={`prd-section-${s.key}`}
            data-suggested={suggested ? "true" : undefined}
          >
            {head}
            {suggested ? (
              <ChatSuggestion
                code={doc.code}
                k={s.key}
                heading={s.heading}
                v={v}
                canChoose={editable}
              />
            ) : editing === s.key ? (
              <SectionEditor
                code={doc.code}
                heading={s.heading}
                k={s.key}
                v={v}
                onClose={() => setEditing(null)}
              />
            ) : edit ? (
              <>
                <EditedBody markdown={edit.markdown} />
                {needsEvidence}
                {s.key !== "evidence" && <Sources ids={ids} v={v} />}
                {v.proposals[s.key] && (
                  <EditedNote code={doc.code} k={s.key} v={v} canChoose={editable} />
                )}
              </>
            ) : written ? (
              <>
                <Body k={s.key} v={v} />
                {v.proposed?.includes(s.key) && (
                  <p
                    className="m-0 text-sm text-typography-700"
                    data-testid={`prd-proposed-${s.key}`}
                  >
                    {d.proposed}
                  </p>
                )}
                {needsEvidence}
                {s.key !== "evidence" && <Sources ids={ids} v={v} />}
              </>
            ) : (
              <Waiting section={s} interviewHref={interviewHref} />
            )}
          </section>
        );
      })}
    </article>
  );
};

const Footer: React.FC<{ doc: HubPrdDocument }> = ({ doc }) => (
  <div className="flex flex-wrap items-center gap-2.5 border-0 border-t border-solid border-border-light bg-background-secondary px-4 py-3 text-sm text-typography-700 md:px-5">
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
  headerNote?: React.ReactNode;
}> = ({ code, title, interviewHref, headerNote }) => {
  const [picked, setPicked] = useState<number | null>(null);
  const [watching, setWatching] = useState(false);
  const query = useGetHubPrdDocumentQuery({ code, version: picked }, hubWatch(watching, 4_000));
  const doc = query.data;
  const writing = doc?.status === "writing" || !!doc?.writing;
  // Poll while a pass writes; stop once it has written or failed (set while rendering).
  if (writing !== watching) setWatching(writing);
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
          headerNote={headerNote}
          onPick={n => setPicked(n === doc.latest ? null : n)}
          onRetry={() => void retry()}
          retrying={retrying}
        />
      )}
    </HubQueryState>
  );
};

/**
 * Whether an Opportunity reads as a written PRD document: its interview asked for sections
 * (chunk 10p), or a product owner accepted it from the Hub agent's draft, whose PRD was written
 * without an interview (chunk 13g).
 */
export const showsAsDocument = (o: HubOpportunity, interviewed: boolean): boolean =>
  interviewed || !!o.generatedDraftId;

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
      className="flex flex-col gap-2 border border-solid border-border-light bg-white px-4 pb-3.5 pt-3"
      data-testid="prd-sections-card"
    >
      <div className="text-base font-semibold">{d.sideTitle}</div>
      {needed.map(s => (
        <div key={s.pieceKey} className="flex items-center gap-2 text-sm">
          {s.state === "locked" ? (
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              className="text-success-400"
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
          <span className="whitespace-nowrap text-xs text-typography-500">
            {s.state === "locked"
              ? d.lockedOn(shortDate(s.lockedAt))
              : s.ideaPieceId && s.ideaPieceId === interviewing
                ? liveCopy.interviewing
                : d.stillOpen(s.met, s.total)}
          </span>
        </div>
      ))}
      {addable.map(s => (
        <div key={s.pieceKey} className="flex items-center gap-2 text-sm text-typography-700">
          <span aria-hidden className="inline-block w-3.5 text-center text-neutral-400">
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
