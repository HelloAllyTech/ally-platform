import { useCallback, useEffect, useRef, useState } from "react";

import { useLocation, useParams } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";

import { ChapterView } from "./ChapterView";
import { SectionOverview } from "./SectionOverview";
import { DesignSystemV2Scope } from "../../../design-system-v2/DesignSystemV2Scope";
import { useBookData, useBookUi } from "../BookContext";
import { TopBar } from "../components/Chrome";
import { ContentsNav } from "../components/ContentsNav";
import { Sheet } from "../components/Sheet";
import { COPY } from "../copy";
import { useBookState } from "../state/BookStateContext";

import type { Ref } from "../types";

export type ChromeInfo = {
  trail: Ref[];
  currentId?: string;
  chapterMinutes?: { essentials: number; full: number } | null;
  isChapter: boolean;
};

/**
 * Contents + reading column (PLAN §9.3). On wide screens Contents is a pane that
 * can be collapsed (remembered); below 1100px it is a full-height sheet opened
 * from the labelled Contents button, and closing it returns focus to the reader.
 */
export const ReaderShell = () => {
  const path = (useParams()["*"] ?? "").replace(/\/+$/, "");
  const location = useLocation();
  const { nav } = useBookData();
  const ui = useBookUi();
  const { state } = useBookState();
  const [chrome, setChromeState] = useState<ChromeInfo>({ trail: [], isChapter: false });
  const setChrome = useCallback((c: ChromeInfo) => setChromeState(c), []);

  const node = nav?.byPath.get(path);
  const isBranch = !!node && node.type !== "chapter";

  // Close the sheet whenever the page changes.
  const { setContentsOpen } = ui;
  useEffect(() => setContentsOpen(false), [location.pathname, setContentsOpen]);

  // Focus mode: Esc leaves; the bar comes back near the top edge.
  const [revealed, setRevealed] = useState(false);
  const hideTimer = useRef<number>();
  const reveal = () => {
    setRevealed(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setRevealed(false), 3000);
  };
  const { focusMode, setFocusMode } = ui;
  useEffect(() => {
    if (!focusMode) {
      setRevealed(false);
      return undefined;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setFocusMode(false);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.clientY < 56) reveal();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointermove", onMove);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointermove", onMove);
    };
  }, [focusMode, setFocusMode]);
  // Leaving the chapter view ends focus mode.
  useEffect(() => {
    if (!chrome.isChapter && focusMode) setFocusMode(false);
  }, [chrome.isChapter, focusMode, setFocusMode]);

  const paneVisible = ui.isWide && !state.prefs.navCollapsed;
  // While a chapter loads, the tree already knows where it sits: open its branch
  // and show its breadcrumb straight away rather than after the fetch.
  const knownChapter = node?.type === "chapter" ? node : undefined;
  const currentId = chrome.currentId ?? knownChapter?.id;
  const trail =
    chrome.trail.length || !knownChapter || !nav
      ? chrome.trail
      : nav.ancestors(knownChapter.id).map(a => ({ id: a.id, title: a.title, path: a.path }));

  return (
    <DesignSystemV2Scope>
      <div
        className="book-reader"
        data-pane={paneVisible ? "open" : "closed"}
        data-revealed={revealed ? "true" : "false"}
      >
        {ui.focusMode && (
          <div
            className="fixed inset-x-0 top-0 z-[45] flex h-6 justify-center opacity-0 focus-within:opacity-100"
            onPointerEnter={reveal}
          >
            <Button
              variant="ghost"
              size="xs"
              aria-label={COPY.exitFocus}
              onClick={() => setFocusMode(false)}
              onFocus={reveal}
            >
              {COPY.exitFocus}
            </Button>
          </div>
        )}
        <TopBar
          trail={trail}
          chapterMinutes={chrome.chapterMinutes}
          showFocus={chrome.isChapter}
          chapterId={chrome.isChapter ? currentId : undefined}
        />
        <div className="book-reader__body">
          {paneVisible && (
            <aside id="book-contents" className="book-pane" aria-label={COPY.contents}>
              <nav aria-label={COPY.contents}>
                <ContentsNav currentId={currentId} branchId={isBranch ? node?.id : undefined} />
              </nav>
            </aside>
          )}
          <main id="book-main" className="book-main" tabIndex={-1}>
            {isBranch ? (
              <SectionOverview node={node!} setChrome={setChrome} />
            ) : (
              <ChapterView path={path} setChrome={setChrome} />
            )}
          </main>
        </div>
        {!ui.isWide && (
          <Sheet
            open={ui.contentsOpen}
            onClose={() => ui.setContentsOpen(false)}
            label={COPY.contents}
            side="left"
            closeLabel={COPY.closeContents}
          >
            <nav aria-label={COPY.contents}>
              <ContentsNav
                currentId={currentId}
                branchId={isBranch ? node?.id : undefined}
                onNavigate={() => ui.setContentsOpen(false)}
              />
            </nav>
          </Sheet>
        )}
      </div>
    </DesignSystemV2Scope>
  );
};
