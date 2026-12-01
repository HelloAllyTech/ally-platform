import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { buildAnchor, type Located, locateAnchor } from "../../model/anchor";
import {
  buildTextMap,
  offsetOfPoint,
  rangeOf,
  selectionOffsets,
  type TextMap,
} from "../../model/domText";
import { type LocalNote, notesOf } from "../../state/bookLocalState";
import { useBookState } from "../../state/BookStateContext";

/** One highlight name per kind, so a note can look different from a plain highlight (CSS ::highlight). */
export const HIGHLIGHT_NAME = "book-hl";
export const HIGHLIGHT_NOTE_NAME = "book-hl-note";

type HighlightRegistry = { set: (k: string, v: unknown) => void; delete: (k: string) => void };

/** The CSS Custom Highlight API, where the browser has it (it paints ranges without touching the DOM). */
const highlightApi = (): { registry: HighlightRegistry; make: (r: Range[]) => unknown } | null => {
  const css = (window as unknown as { CSS?: { highlights?: HighlightRegistry } }).CSS;
  const Ctor = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!css?.highlights || !Ctor) return null;
  return { registry: css.highlights, make: r => new Ctor(...r) };
};

export type NoteWithPlace = LocalNote & { place: Located | null };

/**
 * Everything the chapter needs to show a reader's highlights and notes:
 *  - the chapter's flattened text (anchors are matched against it),
 *  - where each saved passage is now, re-found after every revision (PLAN §9.11),
 *  - the painted highlights (no DOM changes, so React is never fighting us), and
 *  - a click on a highlighted passage opens its note.
 *
 * Re-anchoring is reported back into the notes themselves (status, the revision
 * matched, a moved anchor), which is what the account is told. A passage that can't
 * be found becomes "orphaned": kept, listed in the Notes panel, never deleted.
 */
export const useAnnotations = ({
  rootRef,
  chapterId,
  revision,
  bodyKey,
  onOpenNote,
}: {
  rootRef: RefObject<HTMLElement | null>;
  chapterId: string;
  revision: number;
  /** Changes whenever the chapter's rendered text can change. */
  bodyKey: string;
  onOpenNote: (id: string) => void;
}) => {
  const { state, dispatch } = useBookState();
  const mapRef = useRef<TextMap | null>(null);
  const [places, setPlaces] = useState<Map<string, Located | null>>(new Map());

  const notes = useMemo(
    () => notesOf(state).filter(n => n.chapterId === chapterId),
    [state, chapterId],
  );
  // Re-locate only when a note's anchor or state changed, not on every unrelated edit.
  const notesKey = notes
    .map(
      n =>
        `${n.id}|${n.status}|${n.revision}|${n.anchor.exact}|${n.anchor.prefix}|${n.anchor.suffix}`,
    )
    .join("\n");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const map = buildTextMap(root);
    mapRef.current = map;
    const next = new Map<string, Located | null>();
    for (const n of notes) {
      const found = locateAnchor(map.text, n.anchor);
      next.set(n.id, found);
      const at = new Date().toISOString();
      if (found) {
        if (found.how === "fuzzy") {
          // The passage was edited: follow it, and remember the words as they are now.
          const rebuilt = buildAnchor(map.text, found.start, found.end);
          if (rebuilt)
            dispatch({
              type: "reanchor",
              id: n.id,
              status: "ok",
              revision,
              anchor: rebuilt.anchor,
              at,
            });
        } else if (n.status !== "ok" || n.revision < revision) {
          dispatch({ type: "reanchor", id: n.id, status: "ok", revision, at });
        }
      } else if (n.status !== "orphaned" || n.revision < revision) {
        dispatch({ type: "reanchor", id: n.id, status: "orphaned", revision, at });
      }
    }
    setPlaces(next);
    // `notes` is covered by `notesKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notesKey, chapterId, revision, bodyKey, rootRef, dispatch]);

  const placed: NoteWithPlace[] = useMemo(
    () => notes.map(n => ({ ...n, place: places.get(n.id) ?? null })),
    [notes, places],
  );

  // Paint.
  useEffect(() => {
    const api = highlightApi();
    const map = mapRef.current;
    if (!api || !map) return undefined;
    const plain: Range[] = [];
    const withNote: Range[] = [];
    for (const n of placed) {
      if (!n.place || n.status !== "ok") continue;
      const range = rangeOf(map, n.place.start, n.place.end);
      if (range) (n.kind === "note" ? withNote : plain).push(range);
    }
    api.registry.set(HIGHLIGHT_NAME, api.make(plain));
    api.registry.set(HIGHLIGHT_NOTE_NAME, api.make(withNote));
    return () => {
      api.registry.delete(HIGHLIGHT_NAME);
      api.registry.delete(HIGHLIGHT_NOTE_NAME);
    };
  }, [placed]);

  // A click (a collapsed selection) inside a highlighted passage opens it.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const onClick = () => {
      const sel = window.getSelection();
      const map = mapRef.current;
      if (!sel || !map || !sel.isCollapsed || !sel.anchorNode || !root.contains(sel.anchorNode))
        return;
      const at = offsetOfPoint(map, sel.anchorNode, sel.anchorOffset);
      const hit = placed.find(
        n => n.place && n.status === "ok" && at >= n.place.start && at < n.place.end,
      );
      if (hit) onOpenNote(hit.id);
    };
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [placed, onOpenNote, rootRef]);

  /** The current text selection as an anchor-ready range, or null. */
  const readSelection = useCallback(() => {
    const root = rootRef.current;
    const map = mapRef.current;
    if (!root || !map) return null;
    const sel = selectionOffsets(root, map, window.getSelection());
    if (!sel) return null;
    const built = buildAnchor(map.text, sel.start, sel.end);
    if (!built) return null;
    return { ...sel, ...built };
  }, [rootRef]);

  /** Brings a passage into view, opening the "Going deeper" part it is in if that is folded. */
  const scrollTo = useCallback((n: NoteWithPlace): boolean => {
    const map = mapRef.current;
    if (!map || !n.place) return false;
    const range = rangeOf(map, n.place.start, n.place.end);
    const el = range?.startContainer.parentElement;
    if (!el) return false;
    const folded = el.closest<HTMLElement>('.book-deeper[data-open="false"]');
    folded?.querySelector<HTMLButtonElement>(".book-deeper__toggle")?.click();
    // After the fold has opened.
    window.setTimeout(
      () => {
        const target = rangeOf(map, n.place!.start, n.place!.end)?.getBoundingClientRect();
        if (!target) return;
        window.scrollTo({
          top: window.scrollY + target.top - window.innerHeight * 0.35,
          behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
            ? "auto"
            : "smooth",
        });
      },
      folded ? 60 : 0,
    );
    return true;
  }, []);

  return { notes: placed, readSelection, scrollTo };
};
