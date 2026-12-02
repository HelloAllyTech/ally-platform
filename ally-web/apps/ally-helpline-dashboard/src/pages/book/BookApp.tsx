import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Route, Routes, useParams } from "react-router-dom";

import {
  useGetBookFrontDoorQuery,
  useGetBookTreeQuery,
  useLazyGetBookFrontDoorQuery,
} from "@api/handbookPublic";

import { BOOK_EVENTS, BOOK_PROPS, sendBookEvent } from "./analytics/bookAnalytics";
import { BookDataContext, type BookUi, BookUiContext } from "./BookContext";
import { COPY } from "./copy";
import { useIsPhone, useIsWide, usePrefersDark } from "./hooks/hooks";
import { isNotAvailable, isTypingTarget } from "./model/keys";
import { prefsToIsland } from "./model/prefs";
import { buildNav } from "./model/tree";
import { BookStateProvider, useBookPrefs } from "./state/BookStateContext";
import { BookSyncProvider } from "./sync/useReaderSync";
import { About } from "./views/About";
import { FrontDoorView } from "./views/FrontDoor";
import { MyNotesView } from "./views/MyNotesView";
import { NotAvailable } from "./views/NotAvailable";
import { ReaderShell } from "./views/ReaderShell";
import { SavedView } from "./views/SavedView";

import "./book.css";

/** How often an open book checks for a newer edition (PLAN §9.13). */
const VERSION_CHECK_MS = 5 * 60_000;

/**
 * The public Handbook at /book/:slug/* (PLAN §9). Lazy-loaded from RouteLayout,
 * so none of this — nor react-markdown or mermaid — is in the main bundle.
 *
 * Everything renders inside one element carrying `data-reader-theme`: the reader's
 * own theme island (PLAN §9.17). The consumer app has no dark theme and this
 * never changes the app's tokens; the island defines `--reader-*` tokens of its
 * own. The attribute is mirrored onto <html> only while the book is mounted, so
 * overscroll and the page behind sheets match the chosen theme.
 */
const BookApp = () => {
  const { slug = "ai" } = useParams();
  const ready = useDevFixtureSeed();
  if (!ready) return null;
  return (
    <BookStateProvider slug={slug}>
      <BookIsland slug={slug} />
    </BookStateProvider>
  );
};

export default BookApp;

const BookIsland = ({ slug }: { slug: string }) => {
  const [prefs] = useBookPrefs();
  const systemDark = usePrefersDark();
  const isWide = useIsWide();
  const isPhone = useIsPhone();
  const island = prefsToIsland(prefs, systemDark);
  const theme = island.attrs["data-reader-theme"];

  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute("data-reader-theme", theme);
    return () => html.removeAttribute("data-reader-theme");
  }, [theme]);

  const front = useGetBookFrontDoorQuery(slug);
  const treeQ = useGetBookTreeQuery(slug);
  const nav = useMemo(() => (treeQ.data ? buildNav(treeQ.data) : undefined), [treeQ.data]);

  // Newer edition published while open? Ask the (small) front-door endpoint now
  // and then; show a chip, never reload under the reader.
  const [checkFrontDoor, latest] = useLazyGetBookFrontDoorQuery();
  const pollMs = useDevPollOverride() ?? VERSION_CHECK_MS;
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") void checkFrontDoor(slug);
    };
    const t = window.setInterval(check, pollMs);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
    };
  }, [checkFrontDoor, slug, pollMs]);
  const latestVersion = latest.data?.version;
  const updateAvailable = !!treeQ.data && !!latestVersion && latestVersion > treeQ.data.version;

  // Chrome state.
  const [focusMode, setFocusMode] = useState(false);
  const [contentsOpen, setContentsOpen] = useState(false);
  // Focus mode on/off (not the first render: nothing was toggled).
  const focusSeen = useRef(false);
  useEffect(() => {
    if (!focusSeen.current) {
      focusSeen.current = true;
      return;
    }
    sendBookEvent(slug, BOOK_EVENTS.BOOK_FOCUS_MODE_TOGGLED, { [BOOK_PROPS.ENABLED]: focusMode });
  }, [focusMode, slug]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [searchFocusRequest, setSearchFocusRequest] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [, setPrefs] = useBookPrefs();

  const focusSearch = useCallback(() => {
    setFocusMode(false);
    if (prefs.navCollapsed) setPrefs({ navCollapsed: false });
    setContentsOpen(true);
    // After the pane/sheet has rendered.
    window.setTimeout(() => setSearchFocusRequest(n => n + 1), 0);
  }, [prefs.navCollapsed, setPrefs]);

  const announceTimer = useRef<number>();
  const announce = useCallback((message: string) => {
    setAnnouncement("");
    window.clearTimeout(announceTimer.current);
    announceTimer.current = window.setTimeout(() => setAnnouncement(message), 60);
  }, []);

  // "/" puts the cursor in search from anywhere in the book (PLAN §9.9).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey)
        return undefined;
      if (isTypingTarget(e.target)) return undefined;
      e.preventDefault();
      focusSearch();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [focusSearch]);

  const refresh = useCallback(() => {
    void treeQ.refetch();
    void front.refetch();
    window.dispatchEvent(new Event("book:refresh"));
  }, [treeQ, front]);

  const ui: BookUi = {
    focusMode,
    setFocusMode,
    contentsOpen,
    setContentsOpen,
    settingsOpen,
    setSettingsOpen,
    legendOpen,
    setLegendOpen,
    notesOpen,
    setNotesOpen,
    focusSearch,
    searchFocusRequest,
    announce,
    isWide,
    isPhone,
    updateAvailable,
    refresh,
  };

  const data = {
    slug,
    frontDoor: front.data,
    tree: treeQ.data,
    nav,
    treeLoading: treeQ.isLoading,
    treeError: treeQ.isError && !isNotAvailable(treeQ.error),
    retryTree: () => void treeQ.refetch(),
  };

  const hidden = isNotAvailable(front.error) || isNotAvailable(treeQ.error);

  return (
    <div
      className="book"
      {...island.attrs}
      data-focus-mode={focusMode ? "true" : "false"}
      style={island.style as CSSProperties}
    >
      <a className="book-skip" href="#book-main">
        {COPY.skipToContent}
      </a>
      <BookDataContext.Provider value={data}>
        <BookUiContext.Provider value={ui}>
          <BookSyncProvider>
            {hidden ? (
              <NotAvailable />
            ) : (
              <Routes>
                <Route index element={<FrontDoorView frontQuery={front} />} />
                <Route path="about" element={<About />} />
                <Route path="saved" element={<SavedView />} />
                <Route path="notes" element={<MyNotesView />} />
                <Route path="*" element={<ReaderShell />} />
              </Routes>
            )}
          </BookSyncProvider>
        </BookUiContext.Provider>
      </BookDataContext.Provider>
      <div className="book-visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </div>
  );
};

/**
 * DEV ONLY: `?fixture=returning` seeds this device's reading state *before* it is
 * read. In a production build `import.meta.env.DEV` is false, this returns true
 * straight away and the fixture modules are not bundled.
 */
const useDevFixtureSeed = (): boolean => {
  const [ready, setReady] = useState(!import.meta.env.DEV);
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    let live = true;
    void (async () => {
      const { fixtureModeFromLocation } = await import("./fixtures/fixtureMode");
      if (fixtureModeFromLocation() === "returning") {
        const { seedReturningState } = await import("./fixtures/fixtureServer");
        seedReturningState();
      }
      if (live) setReady(true);
    })();
    return () => {
      live = false;
    };
  }, []);
  return ready;
};

/** DEV ONLY: `?fixture=bump` checks for a new edition every few seconds. */
const useDevPollOverride = (): number | null => {
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    void import("./fixtures/fixtureMode").then(({ fixtureModeFromLocation }) => {
      if (fixtureModeFromLocation() === "bump") setMs(4000);
    });
  }, []);
  return ms;
};
