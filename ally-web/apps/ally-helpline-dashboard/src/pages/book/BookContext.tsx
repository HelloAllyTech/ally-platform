import { createContext, useCallback, useContext } from "react";

import { chapterStatus, type ChapterStatus } from "./model/status";
import { isRead } from "./state/bookLocalState";
import { useBookState } from "./state/BookStateContext";

import type { NavIndex } from "./model/tree";
import type { FrontDoor, Tree } from "./types";

/** Book data shared by every Handbook screen, loaded once by BookApp. */
export type BookData = {
  slug: string;
  frontDoor: FrontDoor | undefined;
  tree: Tree | undefined;
  nav: NavIndex | undefined;
  /** The tree is still loading (first paint). */
  treeLoading: boolean;
  treeError: boolean;
  retryTree: () => void;
};

/** Chrome state the shortcuts and top bar share. */
export type BookUi = {
  focusMode: boolean;
  setFocusMode: (on: boolean) => void;
  contentsOpen: boolean;
  setContentsOpen: (open: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  legendOpen: boolean;
  setLegendOpen: (open: boolean) => void;
  /** The chapter's Notes panel (highlights and notes on the open chapter). */
  notesOpen: boolean;
  setNotesOpen: (open: boolean) => void;
  /** Opens Contents if needed and puts the cursor in its search box. */
  focusSearch: () => void;
  searchFocusRequest: number;
  /** Polite announcement for screen readers ("Chapter: …"). */
  announce: (message: string) => void;
  isWide: boolean;
  isPhone: boolean;
  /** A new edition was published while this one was open. */
  updateAvailable: boolean;
  refresh: () => void;
};

export const BookDataContext = createContext<BookData | null>(null);
export const BookUiContext = createContext<BookUi | null>(null);

export const useBookData = (): BookData => {
  const v = useContext(BookDataContext);
  if (!v) throw new Error("useBookData outside BookApp");
  return v;
};

export const useBookUi = (): BookUi => {
  const v = useContext(BookUiContext);
  if (!v) throw new Error("useBookUi outside BookApp");
  return v;
};

/** Status marks and progress counts, from the tree plus this device's progress. */
export const useProgress = () => {
  const { nav, tree } = useBookData();
  const { state } = useBookState();
  const statusOf = useCallback(
    (id: string): ChapterStatus => {
      const node = nav?.byId.get(id);
      if (!node || node.type !== "chapter") return "none";
      return chapterStatus(node, state.progress[id], tree?.newWindowDays ?? 0);
    },
    [nav, tree, state.progress],
  );
  const readUnder = useCallback(
    (id: string): { read: number; total: number } => {
      const chapters = nav?.chaptersUnder(id) ?? [];
      return {
        read: chapters.filter(c => isRead(state.progress[c.id])).length,
        total: chapters.length,
      };
    },
    [nav, state.progress],
  );
  return { statusOf, readUnder, isRead: (id: string) => isRead(state.progress[id]) };
};
