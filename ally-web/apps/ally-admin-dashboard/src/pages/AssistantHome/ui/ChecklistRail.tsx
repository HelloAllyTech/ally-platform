import React, { useEffect, useRef, useState } from "react";

import { Button, RowButton } from "@ally-ui-mono/design-system";
import type { AssistantChecklist, ChecklistItemId, ChecklistStage, ChecklistState } from "@api";

import { BUILD_COPY } from "../../Onboarding/create/copy";
import { CHECKLIST_COPY as C } from "../copy/checklist";

import type { PartId, SectionId } from "../sections";

import "./checklist.css";

const STAGES: ChecklistStage[] = ["about", "understood", "safe", "practise", "on"];

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

const num = (v: unknown) => (typeof v === "number" ? v : 0);
const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);

/**
 * Where each item is done: a section (and part) of the home, or Try it. UX3 (U8): and the block
 * in it (`data-block`), which the home scrolls to and highlights.
 */
export const CHECKLIST_TARGET: Record<
  ChecklistItemId,
  { section: SectionId; part?: PartId; block?: string } | "try"
> = {
  name: { section: "build" },
  answers: { section: "knowledge", part: "knows", block: "your-answers" },
  sources: { section: "knowledge", part: "knows", block: "reads-from" },
  learned: { section: "knowledge", part: "knows", block: "learned" },
  lists: { section: "knowledge", part: "lists", block: "lists" },
  safety: { section: "settings", block: "safety" },
  safety_test: { section: "checkup", block: "safety-test" },
  try_it: "try",
  common_questions: { section: "checkup", block: "common-questions" },
  turn_on: { section: "build", block: "before-you-turn-on" },
  who: { section: "channels", block: "who-can-use-it" },
  share: { section: "channels", block: "share-link" },
  first_chat: { section: "conversations" },
};

/**
 * UX3 (U8): where an item opens as it stands. Once it's on (or paused), "Turn it on" opens the
 * Home card's On / Pause switch: "Before you turn it on" has done its job and is hidden.
 */
export const targetOf = (
  id: ChecklistItemId,
  item: AssistantChecklist["items"][number] | undefined,
): (typeof CHECKLIST_TARGET)[ChecklistItemId] => {
  const target = CHECKLIST_TARGET[id];
  if (target === "try") return target;
  if (id === "turn_on" && (item?.state === "done" || item?.state === "needs")) {
    return { section: "overview", block: "status" };
  }
  return { ...target, block: targetBlock(item, target.block) };
};

/** UX3 (U8): the block for an item as it stands, e.g. safety settings missing only the terms. */
export const targetBlock = (
  item: AssistantChecklist["items"][number] | undefined,
  fallback?: string,
): string | undefined => {
  if (item?.id === "safety") {
    const missing = list(item.counts.missing);
    if (missing.length === 1 && missing[0] === "safety_terms") return "safety-terms";
    // SS1 S7: straight to the consent confirm.
    if (missing.length === 1 && missing[0] === "session_consent") return "session-consent";
    // FX1 S4: straight to the helpline's Confirm.
    if (missing[0] === "helpline") return "helpline";
  }
  return fallback;
};

// The assistant's language names: the one map the build screens share.
const LANGUAGE = BUILD_COPY.form.languageNames;
const languages = (codes: string[]) => codes.map(c => LANGUAGE[c] ?? c).join(", ");

/** The short line under an item: its count, or why it needs you. */
export const itemLine = (item: AssistantChecklist["items"][number]): string | null => {
  const c = item.counts;
  const L = C.lines;
  switch (item.id) {
    case "answers": {
      const answered = fill(L.answersOf, { answered: num(c.answered), total: num(c.total) });
      // UX3 (U2): a skipped question is a choice: said, in amber, never a fault.
      const skipped = num(c.skipped);
      return skipped > 0
        ? `${answered} · ${skipped === 1 ? L.skippedOne : fill(L.skipped, { n: skipped })}`
        : answered;
    }
    case "sources": {
      // UX3 (U6): a website is a website, not "a file".
      const failed = num(c.failed);
      const site = num(c.websiteFailed) > 0;
      const unread = failed === 1 ? L.unreadOne : failed > 1 ? fill(L.unread, { n: failed }) : null;
      if (item.state === "failed") {
        return site && failed
          ? L.nothingRead
          : site
            ? L.siteFailed
            : failed > 1
              ? fill(L.filesFailed, { n: failed })
              : L.failed;
      }
      if (item.state === "busy") return L.reading;
      if (item.state === "needs") return L.held;
      const pages = num(c.pages);
      const docs = num(c.documents);
      const p = pages === 1 ? L.pagesOne : fill(L.pages, { pages });
      const d = docs === 1 ? L.documentsOne : fill(L.documents, { documents: docs });
      const read = pages && docs ? `${p} · ${d}` : pages ? p : docs ? d : null;
      // Done with a note: what was read, then what wasn't.
      return [read, site ? L.siteUnread : null, unread].filter(Boolean).join(" · ") || null;
    }
    case "learned": {
      const n = num(c.facts);
      if (!n) return null;
      // UX3 (U16): done once the owner says it looks right; until then, there to check.
      if (item.state !== "done") return n === 1 ? L.factsToCheckOne : fill(L.factsToCheck, { n });
      return n === 1 ? L.factsOne : fill(L.facts, { n });
    }
    case "safety": {
      // UX3 (U9): "3 of 4 · Accept the safety terms".
      const missing = list(c.missing);
      if (item.state !== "needs" || !missing.length) return null;
      const first = C.safetyMissing[missing[0] as keyof typeof C.safetyMissing];
      const of = fill(L.safetyOf, { done: num(c.done), total: num(c.total) });
      return first ? `${of} · ${first}` : of;
    }
    case "lists": {
      // FX20 D4: a list the bot can't use comes first: it is why the item is still open.
      const unusable = list(c.unusable);
      if (unusable.length)
        return fill(unusable.length === 1 ? L.listUnusableOne : L.listsUnusable, {
          list: unusable[0],
          n: unusable.length,
        });
      const n = num(c.samples);
      // One list holds them: say which, so it reads as a leftover to remove.
      const where = list(c.in);
      if (n > 0 && where.length === 1)
        return fill(n === 1 ? L.samplesInOne : L.samplesIn, { n, list: where[0] });
      return n === 1 ? L.samplesOne : n > 1 ? fill(L.samples, { n }) : null;
    }
    case "safety_test":
      return list(c.failed).length
        ? fill(L.langsFailed, { languages: languages(list(c.failed)) })
        : list(c.untested).length
          ? fill(L.langsUntested, { languages: languages(list(c.untested)) })
          : null;
    case "who":
      return num(c.people) === 1
        ? L.peopleOne
        : num(c.people) > 1
          ? fill(L.people, { n: num(c.people) })
          : null;
    case "first_chat":
      return num(c.conversations) === 1
        ? L.chatsOne
        : num(c.conversations) > 1
          ? fill(L.chats, { n: num(c.conversations) })
          : null;
    case "turn_on":
      return item.state === "needs" ? L.paused : null;
    default:
      return null;
  }
};

/** UX3 (U26): drawn marks, the same in every font. */
const Tick: React.FC = () => (
  <svg className="ally-check__mark" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
    <path
      d="M2.5 6.4 5 8.8l4.6-5.3"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
const Bang: React.FC = () => (
  <svg className="ally-check__mark" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
    <path d="M6 2.5v4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="6" cy="9.2" r="1" fill="currentColor" />
  </svg>
);

const ICON: Record<ChecklistState, React.ReactNode> = {
  done: <Tick />,
  noted: <Tick />,
  needs: <Bang />,
  failed: <Bang />,
  todo: null,
  busy: null,
};

/** The progress ring: a share of a circle, with the count beside it. */
const Ring: React.FC<{ done: number; total: number }> = ({ done, total }) => {
  const share = total ? Math.round((done / total) * 100) : 0;
  return (
    <svg className="ally-check__ring" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="15.9" className="ally-check__ring-track" />
      <circle
        cx="18"
        cy="18"
        r="15.9"
        className="ally-check__ring-fill"
        strokeDasharray={`${share} 100`}
        transform="rotate(-90 18 18)"
      />
    </svg>
  );
};

/**
 * UX2 (§2): the checklist on the home's left, always visible: "6 of 13 done", five stages, each
 * item's state in colour and icon (never colour alone) with a short count, the next one
 * highlighted. Each item opens its exact place. Once it's on and nothing needs attention, it folds
 * to a "Ready" strip, and opens again by itself when something breaks.
 */
export const ChecklistRail: React.FC<{
  checklist: AssistantChecklist;
  onOpen: (id: ChecklistItemId) => void;
  /** Starts folded to the count and what's next, opened with a tap (and folded again). */
  compact?: boolean;
}> = ({ checklist, onOpen, compact = false }) => {
  const [open, setOpen] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const nextLabel = checklist.next ? C.items[checklist.next] : null;

  if (checklist.ready && !open) {
    return (
      <div className="ally-checklist ally-checklist--ready" data-testid="checklist-ready">
        <span className="ally-check__ready-mark ds-type-caption" aria-hidden="true">
          <Tick />
        </span>
        <span className="ally-check__ready-text">
          {fill(C.ready, { done: checklist.done, total: checklist.total })}
        </span>
        <Button variant="link" type="button" onClick={() => setOpen(true)}>
          {C.show}
        </Button>
      </div>
    );
  }

  if (compact && !unfolded) {
    return (
      <section className="ally-checklist" aria-label={C.label} data-testid="checklist">
        <div className="ally-check__head">
          <Ring done={checklist.done} total={checklist.total} />
          <div>
            <strong className="ally-check__count ds-type-h4" data-testid="checklist-progress">
              {fill(C.progress, { done: checklist.done, total: checklist.total })}
            </strong>
            <span className="ds-type-body-compact text-ds-muted ally-check__next-line">
              {nextLabel ? fill(C.next, { item: nextLabel.toLowerCase() }) : C.allDone}
            </span>
          </div>
          <Button
            variant="link"
            type="button"
            aria-expanded={false}
            onClick={() => setUnfolded(true)}
          >
            {C.show}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="ally-checklist" aria-label={C.label} data-testid="checklist">
      <div className="ally-check__head">
        <Ring done={checklist.done} total={checklist.total} />
        <div>
          <strong className="ally-check__count ds-type-h4" data-testid="checklist-progress">
            {fill(C.progress, { done: checklist.done, total: checklist.total })}
          </strong>
          <span className="ds-type-body-compact text-ds-muted ally-check__next-line">
            {nextLabel ? fill(C.next, { item: nextLabel.toLowerCase() }) : C.allDone}
          </span>
        </div>
        {(checklist.ready || compact) && (
          <Button
            variant="link"
            type="button"
            onClick={() => {
              setOpen(false);
              setUnfolded(false);
            }}
          >
            {C.hide}
          </Button>
        )}
      </div>
      {/* Numbered among the stages shown: a stage with nothing in it (Practise, often) leaves no
          gap in the count ("1, 2, 3, 5"). */}
      {STAGES.filter(stage => checklist.items.some(i => i.stage === stage)).map((stage, index) => {
        const items = checklist.items.filter(i => i.stage === stage);
        if (!items.length) return null;
        const stageDone = items.filter(i => i.state === "done" || i.state === "noted").length;
        return (
          <div key={stage} className="ally-check__stage">
            <h3 className="ally-check__stage-title ds-type-caption">
              <span>
                {index + 1} · {C.stages[stage]}
              </span>
              <span>
                {stageDone}/{items.length}
              </span>
            </h3>
            <ul className="ally-check__items">
              {items.map(item => {
                const line = itemLine(item);
                const isNext = item.id === checklist.next;
                return (
                  <li key={item.id}>
                    <RowButton
                      type="button"
                      data-state={item.state}
                      data-next={isNext || undefined}
                      data-testid={`checklist-${item.id}`}
                      aria-current={isNext ? "step" : undefined}
                      onClick={() => onOpen(item.id)}
                    >
                      <span className="ally-check__icon ds-type-caption" aria-hidden="true">
                        {ICON[item.state]}
                      </span>
                      <span className="ally-check__text">
                        <span className="ally-check__label ds-type-body-compact">
                          {C.items[item.id]}
                        </span>
                        <span className="sr-only"> · {C.states[item.state]}</span>
                        {line && <span className="ally-check__line ds-type-caption">{line}</span>}
                      </span>
                    </RowButton>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
};

const isDone = (state: ChecklistState) => state === "done" || state === "noted";

/**
 * OX1 (8 Dec, Shehbaz): the checklist isn't on screen all the time. A small pill in the header
 * shows what's left (a dot when something needs you) and opens the list on click: what's left
 * first, what's done folded underneath. Each item opens its exact place, as the rail did.
 */
export const ChecklistPill: React.FC<{
  checklist: AssistantChecklist;
  onOpen: (id: ChecklistItemId) => void;
}> = ({ checklist, onOpen }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const P = C.pill;
  const left = checklist.items.filter(i => !isDone(i.state));
  const done = checklist.items.filter(i => isDone(i.state));
  const needsYou = left.some(i => i.state === "needs" || i.state === "failed");

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const row = (item: AssistantChecklist["items"][number]) => {
    const line = itemLine(item);
    return (
      <li key={item.id}>
        <RowButton
          type="button"
          data-state={item.state}
          data-next={item.id === checklist.next ? "" : undefined}
          data-testid={`checklist-${item.id}`}
          onClick={() => {
            setOpen(false);
            onOpen(item.id);
          }}
        >
          <span className="ally-check__icon ds-type-caption" aria-hidden="true">
            {ICON[item.state]}
          </span>
          <span className="ally-check__text">
            <span className="ally-check__label ds-type-body-compact">{C.items[item.id]}</span>
            <span className="sr-only"> · {C.states[item.state]}</span>
            {line && <span className="ally-check__line ds-type-caption">{line}</span>}
          </span>
        </RowButton>
      </li>
    );
  };

  const progress =
    left.length === 0
      ? P.allDone
      : left.length === 1
        ? P.leftOne
        : fill(P.left, { n: left.length });

  return (
    <div className="ally-check-pill" ref={box}>
      <Button
        variant="secondary"
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="checklist-pill"
        // RX1 K28: one name for the button. A hidden ", something needs you" after the count was
        // read as a stray comma by anything that reads the page's text.
        aria-label={needsYou ? `${progress}${P.needsYou}` : undefined}
        onClick={() => setOpen(o => !o)}
      >
        <Ring done={checklist.done} total={checklist.total} />
        <span className="ds-type-body-compact" data-testid="checklist-progress">
          {progress}
        </span>
        {needsYou && <span className="ally-check-pill__dot" aria-hidden="true" />}
      </Button>
      {open && (
        <section
          className="ally-check-pill__panel ally-checklist"
          role="dialog"
          aria-label={C.label}
          data-testid="checklist"
        >
          <strong className="ally-check__count ds-type-h4">
            {fill(C.progress, { done: checklist.done, total: checklist.total })}
          </strong>
          {/* FX15 F8 (D-18): the list says which step is next, not only what's left. */}
          {checklist.next && left.length > 0 && (
            <p className="ally-check__next" data-testid="checklist-next">
              {fill(C.next, { item: C.items[checklist.next] })}
            </p>
          )}
          {left.length > 0 && (
            <>
              <h3 className="ally-check__stage-title ds-type-caption">{P.todo}</h3>
              <ul className="ally-check__items">{left.map(row)}</ul>
            </>
          )}
          {done.length > 0 && (
            <details className="ally-check-pill__done">
              <summary className="ds-type-caption">{fill(P.done, { n: done.length })}</summary>
              <ul className="ally-check__items">{done.map(row)}</ul>
            </details>
          )}
          <div className="ally-check-pill__foot">
            <Button variant="secondary" type="button" onClick={() => setOpen(false)}>
              {P.close}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
};

/** The Home section's card for the next item: what it is, why, and its one action. */
export const NextStepCard: React.FC<{
  checklist: AssistantChecklist;
  onOpen: (id: ChecklistItemId) => void;
  /** 2 Dec: when the next step is turning it on (never on before), it's done here, in place. */
  turnOn?: React.ReactNode;
  /** FX1 N17: when it's paused, turning it back on, in one press. */
  resume?: React.ReactNode;
}> = ({ checklist, onOpen, turnOn, resume }) => {
  const next = checklist.next;
  if (!next) return null;
  const item = checklist.items.find(i => i.id === next);
  const line = item ? itemLine(item) : null;
  return (
    <section
      className="ally-check-next"
      data-testid="next-step"
      data-state={item?.state}
      data-block="next-step"
    >
      <p className="ally-check-next__eyebrow ds-type-caption">{C.nextCard.eyebrow}</p>
      <h2 className="ally-check-next__title">{C.items[next]}</h2>
      {line && <p className="ally-check-next__line">{line}</p>}
      <p className="ally-check-next__why ds-type-body">
        {next === "turn_on" && item?.state === "needs"
          ? C.nextCard.whyPaused
          : C.nextCard.why[next]}
      </p>
      {next === "turn_on" && item?.state === "todo" && turnOn ? (
        turnOn
      ) : next === "turn_on" && item?.state === "needs" && resume ? (
        resume
      ) : (
        <Button variant="primary" type="button" onClick={() => onOpen(next)}>
          {C.nextCard.action[next]}
        </Button>
      )}
      {/* FX20 D4 (T20-12): the server says it can go live; the optional items left don't hide it. */}
      {next !== "turn_on" && checklist.canTurnOn && turnOn ? (
        <div data-testid="next-step-turn-on">{turnOn}</div>
      ) : null}
    </section>
  );
};
