import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { Copy, Highlighter, MessageSquarePlus, Trash2 } from "lucide-react";
import { createPortal } from "react-dom";

import { Button } from "@ally-ui-mono/design-system";

import { COPY } from "../../copy";
import { isTypingTarget } from "../../model/keys";

import type { NoteWithPlace } from "./useAnnotations";
import type { NoteAnchor } from "../../state/bookLocalState";

const N = COPY.notes;

export type SelectionInfo = {
  anchor: NoteAnchor;
  start: number;
  end: number;
  truncated: boolean;
  rect: { top: number; bottom: number; left: number; right: number };
  /** The existing highlight or note this selection sits wholly inside, if any. */
  existing: NoteWithPlace | null;
};

type Read = () => {
  anchor: NoteAnchor;
  start: number;
  end: number;
  truncated: boolean;
  range: Range;
} | null;

const TOOLBAR_H = 44;
/** Room an OS selection menu (iOS callout, Android action bar) takes above the selection. */
const OS_MENU_H = 60;
const SELECT_SETTLE_MS = 140;

const isTouch = (): boolean =>
  typeof window.matchMedia === "function" && !!window.matchMedia("(pointer: coarse)")?.matches;

/**
 * Where the toolbar goes. Pointer devices: just above the selection. Touch: above
 * the OS selection menu (which sits right above the selection), never over it; when
 * there isn't room above, below the selection (clear of the drag handles).
 */
export const toolbarPosition = (
  rect: { top: number; bottom: number; left: number; right: number },
  viewport: { width: number; height: number },
  touch: boolean,
  topInset = 64,
): { top: number; left: number; placement: "above" | "below" } => {
  const gap = 8;
  const above = rect.top - TOOLBAR_H - gap - (touch ? OS_MENU_H : 0);
  const fits = above >= topInset;
  const top = fits ? above : rect.bottom + gap + (touch ? 36 : 0);
  const half = 150;
  const centre = (rect.left + rect.right) / 2;
  const left = Math.max(half + 8, Math.min(viewport.width - half - 8, centre));
  return {
    top: Math.max(8, Math.min(viewport.height - TOOLBAR_H - 8, top)),
    left,
    placement: fits ? "above" : "below",
  };
};

/**
 * The small floating toolbar over a text selection (PLAN §9.11): Highlight, Add
 * note, Copy link. The selection's anchor is read when the selection settles and
 * kept, so tapping a button — which can clear the selection on a phone — still acts
 * on what was selected.
 */
export const SelectionToolbar = ({
  read,
  notes,
  suspended,
  onHighlight,
  onRemove,
  onAddNote,
  onCopyLink,
}: {
  read: Read;
  notes: NoteWithPlace[];
  /** An editor or sheet is open: stay out of the way. */
  suspended: boolean;
  onHighlight: (s: SelectionInfo) => void;
  onRemove: (note: NoteWithPlace) => void;
  onAddNote: (s: SelectionInfo) => void;
  onCopyLink: (s: SelectionInfo) => void;
}) => {
  const [sel, setSel] = useState<SelectionInfo | null>(null);
  const settle = useRef<number>();
  const frame = useRef(0);
  const readRef = useRef(read);
  readRef.current = read;
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const [touch] = useState(isTouch);

  const measure = useCallback(() => {
    const got = readRef.current();
    if (!got) {
      setSel(null);
      return;
    }
    const r = got.range.getBoundingClientRect();
    const existing =
      notesRef.current.find(
        n => n.place && n.status === "ok" && n.place.start <= got.start && n.place.end >= got.end,
      ) ?? null;
    setSel({
      anchor: got.anchor,
      start: got.start,
      end: got.end,
      truncated: got.truncated,
      rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
      existing,
    });
  }, []);

  useEffect(() => {
    const onChange = () => {
      window.clearTimeout(settle.current);
      settle.current = window.setTimeout(measure, SELECT_SETTLE_MS);
    };
    const onMove = () => {
      if (!window.getSelection()?.rangeCount) return;
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(measure);
    };
    document.addEventListener("selectionchange", onChange);
    window.addEventListener("scroll", onMove, { passive: true });
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("selectionchange", onChange);
      window.removeEventListener("scroll", onMove);
      window.removeEventListener("resize", onMove);
      window.clearTimeout(settle.current);
      cancelAnimationFrame(frame.current);
    };
  }, [measure]);

  // Keyboard route for people selecting with Shift+arrows: Alt+Shift+H / Alt+Shift+N.
  useEffect(() => {
    if (!sel || suspended) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || isTypingTarget(e.target)) return;
      if (e.code === "KeyH") {
        e.preventDefault();
        if (sel.existing?.kind === "highlight") onRemove(sel.existing);
        else if (!sel.existing) onHighlight(sel);
      } else if (e.code === "KeyN") {
        e.preventDefault();
        onAddNote(sel);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sel, suspended, onHighlight, onRemove, onAddNote]);

  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    if (!sel) {
      setPos(null);
      return;
    }
    const p = toolbarPosition(
      sel.rect,
      { width: window.innerWidth, height: window.innerHeight },
      touch,
    );
    setPos({ top: p.top, left: p.left });
  }, [sel, touch]);

  if (!sel || suspended || !pos) return null;
  const host = document.querySelector<HTMLElement>(".book") ?? document.body;
  const existing = sel.existing;
  // Don't take focus or the selection away on a mouse press.
  const keepSelection = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") e.preventDefault();
  };
  return createPortal(
    <div
      ref={ref}
      className="book-seltool"
      role="toolbar"
      aria-label={N.toolbarLabel}
      style={{ top: pos.top, left: pos.left }}
      onPointerDown={keepSelection}
    >
      {existing?.kind === "note" ? null : existing ? (
        <Button
          variant="ghost"
          size="sm"
          icon={<Trash2 aria-hidden="true" size={16} />}
          onClick={() => onRemove(existing)}
        >
          <span>{N.removeHighlight}</span>
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          icon={<Highlighter aria-hidden="true" size={16} />}
          aria-keyshortcuts="Alt+Shift+H"
          onClick={() => onHighlight(sel)}
        >
          <span>{N.highlight}</span>
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        icon={<MessageSquarePlus aria-hidden="true" size={16} />}
        aria-keyshortcuts="Alt+Shift+N"
        onClick={() => onAddNote(sel)}
      >
        <span>{existing?.kind === "note" ? N.editNote : N.addNote}</span>
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon={<Copy aria-hidden="true" size={16} />}
        onClick={() => onCopyLink(sel)}
      >
        <span>{N.copyLink}</span>
      </Button>
    </div>,
    host,
  );
};
