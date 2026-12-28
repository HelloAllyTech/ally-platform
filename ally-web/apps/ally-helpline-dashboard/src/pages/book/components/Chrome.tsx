import { Fragment, useEffect, useRef } from "react";

import { Maximize2, NotebookPen, PanelLeft, RefreshCw, X } from "lucide-react";
import { Link } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";

import { MarksLegend } from "./Marks";
import { ReadingSettings } from "./ReadingSettings";
import { SaveButton } from "./SaveButton";
import { Sheet, useFocusTrap } from "./Sheet";
import { useBookData, useBookUi } from "../BookContext";
import { COPY } from "../copy";
import { bookHref } from "../model/format";
import { notesOf } from "../state/bookLocalState";
import { useBookState } from "../state/BookStateContext";

import type { Ref } from "../types";

/** The Aa button and its panel: a popover beside the button, a bottom sheet on phones. */
export const AaControl = ({
  chapterMinutes,
}: {
  chapterMinutes?: { essentials: number; full: number } | null;
}) => {
  const ui = useBookUi();
  const { dispatch } = useBookState();
  const wrap = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const open = ui.settingsOpen;
  const close = () => ui.setSettingsOpen(false);
  useFocusTrap(panel, open && !ui.isPhone, close, { trap: false });

  useEffect(() => {
    if (!open || ui.isPhone) return undefined;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ui.isPhone]);

  const showLegend = () => {
    ui.setLegendOpen(true);
  };

  const body = (
    <>
      <ReadingSettings
        chapterMinutes={chapterMinutes}
        onShowLegend={ui.legendOpen ? undefined : showLegend}
      />
      {ui.legendOpen && (
        <MarksLegend
          onClose={() => {
            ui.setLegendOpen(false);
            dispatch({ type: "flag", flag: "seenLegend" });
          }}
        />
      )}
    </>
  );

  return (
    <div className="book-aa" ref={wrap}>
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={COPY.readingSettings}
        title={COPY.readingSettings}
        onClick={() => ui.setSettingsOpen(!open)}
      >
        <span aria-hidden="true" className="book-aa__glyph">
          {COPY.aa}
        </span>
      </Button>
      {ui.isPhone ? (
        <Sheet
          open={open}
          onClose={close}
          label={COPY.readingSettings}
          side="bottom"
          closeLabel={COPY.settings.close}
        >
          {body}
        </Sheet>
      ) : (
        open && (
          <div
            ref={panel}
            className="book-popover"
            role="dialog"
            aria-label={COPY.readingSettings}
            tabIndex={-1}
          >
            <div className="book-popover__head">
              <h2 className="book-popover__title">{COPY.readingSettings}</h2>
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                icon={<X aria-hidden="true" size={18} />}
                onClick={close}
                aria-label={COPY.settings.close}
              />
            </div>
            {body}
          </div>
        )
      )}
    </div>
  );
};

/** "Handbook › Section › Subsection" — every level a link (PLAN §9.3). */
export const Breadcrumb = ({ trail, className }: { trail: Ref[]; className?: string }) => {
  const { slug } = useBookData();
  return (
    <nav aria-label={COPY.breadcrumbLabel} className={`book-crumbs ${className ?? ""}`}>
      <ol>
        <li>
          <Link to={bookHref(slug)}>{COPY.product}</Link>
        </li>
        {trail.map(r => (
          <Fragment key={r.id}>
            <li>
              <span className="book-crumbs__sep" aria-hidden="true">
                ›
              </span>
              <Link to={bookHref(slug, r.path)}>{r.title}</Link>
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
};

/** "Handbook updated · Refresh" — never reloads by itself (PLAN §9.13). */
export const UpdateChip = () => {
  const ui = useBookUi();
  if (!ui.updateAvailable) return null;
  return (
    <Button
      variant="secondary"
      size="sm"
      icon={<RefreshCw aria-hidden="true" size={14} />}
      onClick={ui.refresh}
    >
      <span>
        {COPY.states.handbookUpdated} · <strong>{COPY.states.refresh}</strong>
      </span>
    </Button>
  );
};

/** The reader's top bar. */
export const TopBar = ({
  trail,
  chapterMinutes,
  showFocus,
  chapterId,
}: {
  trail: Ref[];
  chapterMinutes?: { essentials: number; full: number } | null;
  showFocus: boolean;
  /** The open chapter, when there is one: Save and Notes belong to it. */
  chapterId?: string;
}) => {
  const ui = useBookUi();
  const { state, dispatch } = useBookState();
  const noteCount = chapterId ? notesOf(state).filter(n => n.chapterId === chapterId).length : 0;
  const paneOpen = ui.isWide ? !state.prefs.navCollapsed : ui.contentsOpen;
  return (
    <header className="book-topbar">
      <div className="book-topbar__start">
        <Button
          variant="ghost"
          size="sm"
          icon={<PanelLeft aria-hidden="true" size={18} />}
          aria-expanded={paneOpen}
          aria-controls={ui.isWide ? "book-contents" : undefined}
          onClick={() =>
            ui.isWide
              ? dispatch({ type: "setPrefs", prefs: { navCollapsed: !state.prefs.navCollapsed } })
              : ui.setContentsOpen(true)
          }
        >
          <span>{COPY.contents}</span>
        </Button>
        {!ui.isPhone && <Breadcrumb trail={trail} className="book-topbar__crumbs" />}
      </div>
      <div className="book-topbar__end">
        <UpdateChip />
        <AaControl chapterMinutes={chapterMinutes} />
        {showFocus && (
          <Button
            variant="ghost"
            size="sm"
            icon={<Maximize2 aria-hidden="true" size={18} />}
            aria-pressed={ui.focusMode}
            aria-keyshortcuts="f"
            title={`${COPY.focus} (f)`}
            onClick={() => ui.setFocusMode(!ui.focusMode)}
          >
            <span className="book-topbtn__label">{COPY.focus}</span>
          </Button>
        )}
        {showFocus && chapterId && (
          <>
            <Button
              variant="ghost"
              size="sm"
              icon={<NotebookPen aria-hidden="true" size={18} />}
              aria-haspopup="dialog"
              aria-expanded={ui.notesOpen}
              aria-label={noteCount > 0 ? COPY.notes.buttonCount(noteCount) : COPY.notes.button}
              title={COPY.notes.panelTitle}
              onClick={() => ui.setNotesOpen(true)}
            >
              <span className="book-topbtn__label">
                {noteCount > 0 ? COPY.notes.buttonCount(noteCount) : COPY.notes.button}
              </span>
            </Button>
            <SaveButton chapterId={chapterId} />
          </>
        )}
      </div>
    </header>
  );
};

/** A slim, dismissible notice at the top of the reading column. */
export const Notice = ({
  children,
  onDismiss,
  tone = "info",
}: {
  children: React.ReactNode;
  onDismiss?: () => void;
  tone?: "info" | "quiet";
}) => (
  <div className="book-notice" data-tone={tone} role="status">
    <div className="book-notice__text">{children}</div>
    {onDismiss && (
      <Button
        variant="ghost"
        size="xs"
        iconOnly
        icon={<X aria-hidden="true" size={16} />}
        onClick={onDismiss}
        aria-label={COPY.dismiss}
      />
    )}
  </div>
);

/** Calm, once: this browser won't keep progress (PLAN §9.10). */
export const StorageNote = () => {
  const { storageAvailable } = useBookState();
  if (storageAvailable) return null;
  return <Notice tone="quiet">{COPY.storageUnavailable}</Notice>;
};
