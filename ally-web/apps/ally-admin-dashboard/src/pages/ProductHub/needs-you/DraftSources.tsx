import React, { useEffect, useRef, useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { type HubGeneratedDraft, useGetHubGeneratedDraftQuery } from "@api/productHubGenerator";

import { hubAgentCopy, shortDate } from "../copy";

const c = hubAgentCopy.draft;

export type DraftSignal = HubGeneratedDraft["signals"][number];

/** A web source's link: http(s) only, never a script or a malformed address. */
export const webLink = (sourceRef: string): { href: string; host: string } | null => {
  if (!sourceRef.startsWith("web:")) return null;
  try {
    const url = new URL(sourceRef.slice(4));
    return url.protocol === "https:" || url.protocol === "http:"
      ? { href: url.href, host: url.hostname }
      : null;
  } catch {
    return null;
  }
};

const MAX = 240;

/** One source in words: what kind it is, who and when, and what it says (a person's in quotes). */
export const sourceView = (s: DraftSignal) => {
  const text = (s.note?.body ?? s.quote ?? "").replace(/\s+/g, " ").trim();
  const words = text.length > MAX ? `${text.slice(0, MAX).trimEnd()}…` : text;
  return {
    kind: c.sourceKinds[s.source] ?? s.source,
    by: [s.note?.authorName, shortDate(s.seenAt)].filter(Boolean).join(", "),
    words: words && s.note ? `“${words}”` : words,
    link: s.source === "web" ? webLink(s.sourceRef) : null,
  };
};

const SourceLink: React.FC<{ link: { href: string; host: string } }> = ({ link }) => (
  <a href={link.href} target="_blank" rel="noreferrer noopener" className="text-primary-500">
    {link.host}
  </a>
);

const SHOWN = 3;

/**
 * 12-24 (drawing 6): "Where this came from", beside a proposal's card in Decisions: each source
 * the Hub agent cites, three shown. Nothing at all when it has none (or they can't be read): the
 * card then keeps one column.
 */
export const WhereFrom: React.FC<{ draftId: string }> = ({ draftId }) => {
  const { data } = useGetHubGeneratedDraftQuery(draftId);
  const [all, setAll] = useState(false);
  const signals = data?.signals ?? [];
  if (!signals.length) return null;
  const shown = all ? signals : signals.slice(0, SHOWN);
  return (
    <aside
      aria-label={c.whereFrom}
      data-testid="decision-sources"
      className="flex flex-col border-0 border-t border-solid border-border-light p-4 sm:p-6 lg:w-[440px] lg:shrink-0 lg:border-l lg:border-t-0"
    >
      <h3 className="m-0 pb-3 text-sm font-semibold text-typography-900">{c.whereFrom}</h3>
      <ul className="m-0 flex list-none flex-col p-0">
        {shown.map(s => {
          const v = sourceView(s);
          return (
            <li
              key={s.ref}
              data-testid="decision-source"
              className="flex flex-col gap-1 border-0 border-t border-solid border-border-light py-3"
            >
              <span className="text-xs text-typography-700">
                {[v.kind, v.by].filter(Boolean).join(" · ")}
              </span>
              {v.words && (
                <span className="break-words text-sm text-typography-900">{v.words}</span>
              )}
              {v.link && (
                <span className="text-sm">
                  <SourceLink link={v.link} />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {!all && signals.length > SHOWN && (
        <div className="border-0 border-t border-solid border-border-light pt-2">
          <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
            {c.moreSources(signals.length - SHOWN)}
          </Button>
        </div>
      )}
    </aside>
  );
};

/**
 * 12-24 (drawing 7): "3 sources ▾" at the right of a section's heading. Pointing at it shows the
 * sources; clicking (or a tap, or Enter) keeps them open until Escape, a click outside or another
 * click on it.
 */
export const SourcesButton: React.FC<{ section: string; signals: DraftSignal[] }> = ({
  section,
  signals,
}) => {
  const [pinned, setPinned] = useState(false);
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const open = pinned || over;
  useEffect(() => {
    if (!open) return undefined;
    const close = () => {
      setPinned(false);
      setOver(false);
    };
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div
      ref={ref}
      className="relative shrink-0"
      // A finger's tap is a click: only a mouse opens it by pointing.
      onPointerEnter={e => e.pointerType !== "touch" && setOver(true)}
      onPointerLeave={() => setOver(false)}
    >
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-label={c.sourcesOf(signals.length, section)}
        onClick={() => {
          if (pinned) setOver(false);
          setPinned(!pinned);
        }}
      >
        {`${c.sources(signals.length)} ▾`}
      </Button>
      {open && (
        <dl
          data-testid="hub-section-sources"
          className="absolute right-0 top-full z-20 m-0 flex max-h-80 w-[min(520px,calc(100vw-3rem))] flex-col gap-2 overflow-y-auto border border-solid border-border-medium bg-white p-4 text-xs shadow-lg"
        >
          {signals.map(s => {
            const v = sourceView(s);
            return (
              <div key={s.ref} className="flex gap-3">
                <dt className="w-20 shrink-0 text-typography-700">{v.kind}</dt>
                <dd className="m-0 min-w-0 flex-1 break-words text-typography-900">
                  {[v.by, v.words].filter(Boolean).join(": ")}
                  {v.link && (
                    <>
                      {" "}
                      <SourceLink link={v.link} />
                    </>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
};
