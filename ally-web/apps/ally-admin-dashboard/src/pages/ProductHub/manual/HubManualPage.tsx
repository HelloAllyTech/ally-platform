import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { Search } from "@carbon/icons-react";
import { MoreVertical } from "lucide-react";
import { ReactReduxContext } from "react-redux";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { Button as DsButton, Menu, Textarea } from "@ally-ui-mono/design-system";
import { productManualAPI, useGetManualPageQuery, useGetManualStateQuery } from "@api";
import { useClaimCommandPaletteShortcut } from "@components/command-palette";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { TAG_TYPES, en } from "@constants";
import { ChangeLogPanel } from "@pages/Roadmap/manual/components/ChangeLogPanel";
import { ChatPanel } from "@pages/Roadmap/manual/components/ChatPanel";
import { ManualHome } from "@pages/Roadmap/manual/components/ManualHome";
import { MapPanel } from "@pages/Roadmap/manual/components/MapPanel";
import { MarkdownBody } from "@pages/Roadmap/manual/components/MarkdownBody";
import { SearchPalette } from "@pages/Roadmap/manual/components/SearchPalette";
import { SelectionMenu } from "@pages/Roadmap/manual/components/SelectionMenu";
import { MANUAL_STATE_POLL_MS, StateBanner } from "@pages/Roadmap/manual/components/StateBanner";
import { ManualMessage } from "@pages/Roadmap/manual/components/StateViews";
import { useManualChatStream } from "@pages/Roadmap/manual/hooks/useManualChatStream";
import type { ManualChatStream } from "@pages/Roadmap/manual/hooks/useManualChatStream";
import { ManualDataContext, usePageVisible } from "@pages/Roadmap/manual/hooks/useManualData";
import { useRecentPages } from "@pages/Roadmap/manual/hooks/useRecentPages";
import { useSelectionMenu } from "@pages/Roadmap/manual/hooks/useSelectionMenu";
import type { ManualSelection } from "@pages/Roadmap/manual/hooks/useSelectionMenu";
import type { ManualChatServerEvent } from "@pages/Roadmap/manual/utils/chatState";
import { extractHeadings } from "@pages/Roadmap/manual/utils/wikilinks";
import { RoadmapGate } from "@pages/Roadmap/RoadmapGate";
import type { ManualPageDetail, ManualState } from "@types";

import "../../../components/v2/core/tokens.css";
import "../../Roadmap/manual/manual.css";

import { shortDate } from "../copy";
import { Button } from "../HubButton";
import { hubPath } from "../hubRoutes";
import { useManualAccess } from "./access";
import { manualCopy as c } from "./copy";
import { setHubManualUi, useHubManualData, useHubManualUi } from "./useHubManual";
import { InlineLoading } from "../HubControls";

const p = () => en.productManual;

/** Cmd/Ctrl + `key`, ignoring Shift/Alt chords. */
const chord = (event: KeyboardEvent, key: string) =>
  (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === key;

const NotOpen: React.FC = () => (
  <div className="p-6">
    <p
      role="note"
      className="m-0 border-l-[3px] border-primary-500 bg-white px-4 py-3 text-base text-typography-900"
    >
      {c.notOpen}
    </p>
  </div>
);

/** "Updated 9 Dec · Checked against the code 8 Dec · Ships in next release" (board HubManual). */
export const ManualStatusLine: React.FC<{ page: ManualPageDetail }> = ({ page }) => {
  const updated = shortDate(page.updatedAt);
  const checked = shortDate(page.verifiedAt);
  return (
    <p
      data-testid="hub-manual-status"
      className="m-0 mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-typography-700"
    >
      {updated && <span title={page.updatedAt}>{p().updated(updated)}</span>}
      <span aria-hidden>·</span>
      <span title={page.verifiedAt ?? undefined}>
        {checked ? p().checked(checked) : p().notChecked}
      </span>
      {page.releaseState === "next" && (
        <>
          <span aria-hidden>·</span>
          <span className="text-warning-500">{c.shipsNext}</span>
        </>
      )}
    </p>
  );
};

/** The right column: "On this page" (the body's headings) and "Pages that link here". */
const PageAside: React.FC<{ page: ManualPageDetail; titles: Map<string, string> }> = ({
  page,
  titles,
}) => {
  const headings = useMemo(() => extractHeadings(page.body, titles), [page.body, titles]);
  const label = "m-0 text-xs font-semibold uppercase text-typography-700";
  return (
    <aside
      data-testid="hub-manual-aside"
      className="hidden w-[260px] shrink-0 flex-col gap-4 self-start text-base leading-[1.8] lg:flex"
    >
      {headings.length > 0 && (
        <nav aria-label={c.onThisPage}>
          <p className={label}>{c.onThisPage}</p>
          <ul className="m-0 list-none p-0">
            {headings.map((heading, index) => (
              <li key={`${heading.id}-${index}`} className={heading.level === 3 ? "pl-3" : ""}>
                <a
                  href={`#${heading.id}`}
                  onClick={event => {
                    const target = document.getElementById(heading.id);
                    if (!target) return;
                    event.preventDefault();
                    target.scrollIntoView?.({ block: "start" });
                  }}
                  className="text-typography-900 no-underline hover:underline"
                >
                  {heading.text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <nav aria-label={c.backlinks}>
        <p className={label}>{c.backlinks}</p>
        {page.backlinks.length === 0 ? (
          <p className="m-0 text-sm text-typography-500">{c.noBacklinks}</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {page.backlinks.map(link => (
              <li key={link.slug}>
                <Link
                  to={hubPath.manualPage(link.slug)}
                  className="text-primary-500 no-underline hover:underline"
                >
                  {link.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </nav>
    </aside>
  );
};

/**
 * The bottom composer: "Ask the manual, or ask it to change this page…". Sending opens the old
 * Manual's chat (the same stream, its sources, "Edited X · Undo", the drafts tray) above the
 * composer's place; closing it brings the one-line composer back, and the conversation stays.
 */
const AskBar: React.FC<{
  stream: ManualChatStream;
  slug: string | null;
  open: boolean;
  setOpen: (open: boolean) => void;
  analyticsAvailable: boolean;
  prefill: { text: string; nonce: number } | null;
  onViewChange: (slug: string) => void;
}> = ({ stream, slug, open, setOpen, analyticsAvailable, prefill, onViewChange }) => {
  const [draft, setDraft] = useState("");
  if (open) {
    return (
      <div
        data-testid="hub-manual-chat"
        className="ally-v2 h-[55vh] max-h-[36rem] shrink-0 border-0 border-t border-solid border-border-light"
      >
        <ChatPanel
          stream={stream}
          analyticsAvailable={analyticsAvailable}
          onClose={() => setOpen(false)}
          onViewChange={onViewChange}
          prefill={prefill}
          pageSlug={slug}
        />
      </div>
    );
  }
  const submit = () => {
    const text = draft.trim();
    if (!text || stream.state.streaming) return;
    setDraft("");
    setOpen(true);
    void stream.send(text, slug ? { pageSlug: slug } : undefined);
  };
  return (
    <form
      aria-label={c.ask.label}
      onSubmit={event => {
        event.preventDefault();
        submit();
      }}
      className="shrink-0 border-0 border-t border-solid border-border-light bg-white px-6 pb-3.5 pt-3"
    >
      <div className="flex items-end gap-2.5">
        <label className="sr-only" htmlFor="hub-manual-ask">
          {c.ask.label}
        </label>
        <div className="min-w-0 flex-1">
          <Textarea
            id="hub-manual-ask"
            rows={1}
            value={draft}
            maxLength={4000}
            placeholder={slug ? c.ask.placeholder : c.ask.placeholderHome}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
          />
        </div>
        <Button kind="primary" size="md" type="submit" disabled={!draft.trim()}>
          {c.ask.send}
        </Button>
      </div>
      {stream.state.messages.length > 0 && (
        <Button kind="ghost" size="sm" onClick={() => setOpen(true)}>
          {c.ask.reopen}
        </Button>
      )}
    </form>
  );
};

/** One page: the header bar, the body in its card, the right column. */
const PageBody: React.FC<{
  slug: string;
  state: ManualState | undefined;
  titles: Map<string, string>;
  onAskSelection: (text: string, kind: "ask" | "draft") => void;
  onLoaded: (page: { slug: string; title: string }) => void;
}> = ({ slug, state, titles, onAskSelection, onLoaded }) => {
  const navigate = useNavigate();
  const {
    data: page,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useGetManualPageQuery(slug);
  const bodyRef = useRef<HTMLDivElement>(null);
  const { selection, last, dismiss } = useSelectionMenu(bodyRef, slug);

  useEffect(() => {
    if (page && page.slug === slug) onLoaded({ slug: page.slug, title: page.title });
    // Only when the page itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.slug, slug]);

  if (isLoading || (isFetching && page?.slug !== slug)) {
    return (
      <div className="flex flex-col gap-3 p-6" aria-busy="true" aria-label={p().loading}>
        <SkeletonText width="30%" />
        <SkeletonText heading width="60%" />
        <SkeletonText paragraph lineCount={8} />
      </div>
    );
  }
  const status = (error as { status?: number } | undefined)?.status;
  if (isError && status === 404) {
    return (
      <div className="p-6">
        <ManualMessage
          title={p().unknownPage}
          action={p().search}
          onAction={() => setHubManualUi({ paletteOpen: true })}
        />
      </div>
    );
  }
  if (isError || !page) {
    return (
      <div className="p-6">
        <ManualMessage title={p().pageLoadFailed} action={p().retry} onAction={() => refetch()} />
      </div>
    );
  }

  const act = (kind: "ask" | "draft", source: ManualSelection | null) => {
    if (!source) return;
    dismiss();
    onAskSelection(source.text, kind);
  };
  const next = page.releaseState === "next";

  return (
    <>
      <header className="flex items-start gap-4 border-0 border-b border-solid border-border-light bg-white px-6 pb-3 pt-4">
        <div className="min-w-0 flex-1">
          {page.breadcrumb.length > 0 && (
            <nav aria-label={p().breadcrumb}>
              <ol className="m-0 flex list-none flex-wrap items-center gap-1 p-0 text-sm text-typography-700">
                {page.breadcrumb.map((crumb, index) => (
                  <li key={crumb.slug} className="flex items-center gap-1">
                    {index > 0 && <span aria-hidden>›</span>}
                    <Link
                      to={hubPath.manualPage(crumb.slug)}
                      className="text-typography-700 no-underline hover:underline"
                    >
                      {crumb.title}
                    </Link>
                  </li>
                ))}
                <li className="flex items-center gap-1" aria-current="page">
                  <span aria-hidden>›</span>
                  <span className="break-words">{page.title}</span>
                </li>
              </ol>
            </nav>
          )}
          {/* Titles wrap; nothing here is cut off with an ellipsis. */}
          <h1
            id="hub-manual-title"
            className="m-0 mt-1 break-words text-2xl font-semibold leading-tight text-typography-900"
          >
            {page.title}
          </h1>
          <ManualStatusLine page={page} />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            kind="tertiary"
            size="sm"
            onClick={() => setHubManualUi({ changes: { open: true, slug: page.slug } })}
          >
            {c.history}
          </Button>
          <Menu
            trigger={
              <DsButton
                variant="ghost"
                size="sm"
                iconOnly
                aria-label={c.more}
                icon={<MoreVertical aria-hidden />}
              />
            }
            items={[
              {
                id: "ask",
                label: p().askAboutSelection,
                disabled: !last,
                onSelect: () => act("ask", last),
              },
              {
                id: "draft",
                label: p().draftFromSelection,
                disabled: !last,
                onSelect: () => act("draft", last),
              },
              { id: "map", label: c.map, onSelect: () => navigate(hubPath.manualMap()) },
              ...(state?.canAdminister
                ? [
                    {
                      id: "settings",
                      label: c.openSettings,
                      onSelect: () => navigate(hubPath.settings("manual")),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </header>
      <div className="flex gap-6 px-6 py-[18px]">
        <article
          aria-labelledby="hub-manual-title"
          className="min-w-0 flex-1 border border-solid border-border-light bg-white px-6 py-[18px]"
        >
          {page.summary && (
            <p className="m-0 mb-4 text-lg leading-relaxed text-typography-700">{page.summary}</p>
          )}
          {next && (
            <p
              role="note"
              data-testid="hub-manual-ships-next"
              className="m-0 mb-4 bg-warning-50 px-2 py-1 text-sm text-warning-500"
            >
              {c.shipsNextPassage}
            </p>
          )}
          {/* The page edited since the last release reads on the release's yellow (board HubManual). */}
          <div
            ref={bodyRef}
            data-ships-next={next || undefined}
            className={`manual-prose !max-w-none ${next ? "bg-warning-50 px-1.5" : ""}`}
          >
            <MarkdownBody body={page.body} />
          </div>
          <SelectionMenu
            selection={selection}
            onAsk={() => act("ask", selection)}
            onDraft={() => act("draft", selection)}
            onClose={dismiss}
          />
          {page.children.length > 0 && (
            <section className="mt-6 border-0 border-t border-solid border-border-light pt-4">
              <h2 className="m-0 mb-2 text-sm font-semibold text-typography-700">
                {c.inThisSection}
              </h2>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {page.children.map(child => (
                  <li key={child.slug}>
                    <Link
                      to={hubPath.manualPage(child.slug)}
                      className="text-md text-primary-500 no-underline hover:underline"
                    >
                      {child.title}
                    </Link>
                    {child.summary && (
                      <span className="block text-sm text-typography-700">{child.summary}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
        <PageAside page={page} titles={titles} />
      </div>
    </>
  );
};

/**
 * The Product Manual in the Hub (`/product-hub/manual[/:slug]`, chunk 10j, board HubManual). Same
 * data and API as the old Roadmap's Manual (`/v1/product-manual`), the same components where they
 * fit: the page's body, the search palette, the change log, the map, and the chat at the bottom.
 * Behind the old route's gates: the `product_manual` toggle, the Roadmap's view permission and a
 * Roadmap role.
 */
export const HubManualPage: React.FC = () => {
  const { see } = useManualAccess();
  if (!see) return <NotOpen />;
  return (
    <RoadmapGate fallback={<NotOpen />}>
      <HubManualReader />
    </RoadmapGate>
  );
};

const HubManualReader: React.FC = () => {
  // `manual/*`: the front page and every page share one element, so the chat survives a move.
  const rawSlug = useParams()["*"]?.split("/")[0];
  const slug = rawSlug ? rawSlug : null;
  const [params] = useSearchParams();
  const mapView = !slug && params.get("view") === "map";
  const navigate = useNavigate();
  useClaimCommandPaletteShortcut();

  const { tree, data } = useHubManualData();
  const titles = useMemo(
    () => new Map(data.pages.map(page => [page.slug, page.title])),
    [data.pages],
  );
  const visible = usePageVisible();
  const { data: manualState } = useGetManualStateQuery(undefined, {
    pollingInterval: visible ? MANUAL_STATE_POLL_MS : 0,
    skipPollingIfUnfocused: true,
  });
  const ui = useHubManualUi();
  const { recent, remember } = useRecentPages();
  const [askOpen, setAskOpen] = useState(false);
  const [prefill, setPrefill] = useState<{ text: string; nonce: number } | null>(null);

  // A new page starts at its top.
  const scrollerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollerRef.current?.scrollTo?.({ top: 0 });
  }, [slug, mapView]);

  // A live edit by the chat: refresh that page, the tree and the change log (as the old Manual does).
  const store = useContext(ReactReduxContext)?.store;
  const onEvent = useCallback(
    (event: ManualChatServerEvent) => {
      if (event.type !== "page_edited" || !store) return;
      store.dispatch(
        productManualAPI.util.invalidateTags([
          { type: TAG_TYPES.PRODUCT_MANUAL_PAGE, id: event.data.slug },
          { type: TAG_TYPES.PRODUCT_MANUAL_TREE, id: "ALL" },
          { type: TAG_TYPES.PRODUCT_MANUAL_TREE, id: "GRAPH" },
          { type: TAG_TYPES.PRODUCT_MANUAL_CHANGES, id: event.data.slug },
          { type: TAG_TYPES.PRODUCT_MANUAL_CHANGES, id: "ALL" },
        ]),
      );
    },
    [store],
  );
  const stream = useManualChatStream({ onEvent });

  // Cmd/Ctrl+K: search the manual.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (chord(event, "k")) {
        event.preventDefault();
        setHubManualUi({ paletteOpen: true });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Leaving the Manual closes what the panel opened.
  useEffect(
    () => () => setHubManualUi({ paletteOpen: false, changes: { open: false, slug: null } }),
    [],
  );

  const askSelection = useCallback(
    (text: string, kind: "ask" | "draft") => {
      setAskOpen(true);
      void stream.send(kind === "ask" ? p().selection.askPrompt : p().selection.draftPrompt, {
        ...(slug ? { pageSlug: slug } : {}),
        selection: text,
      });
    },
    [stream, slug],
  );

  let main: React.ReactNode;
  if (tree.isLoading) {
    main = (
      <div className="p-6">
        <InlineLoading description={c.loading} />
      </div>
    );
  } else if (tree.isError) {
    main = (
      <div className="p-6">
        <ManualMessage title={c.failed} action={c.retry} onAction={() => tree.refetch()} />
      </div>
    );
  } else if (mapView) {
    main = (
      <>
        <header className="border-0 border-b border-solid border-border-light bg-white px-6 pb-3 pt-4">
          <Link
            to={hubPath.manual()}
            className="text-sm text-typography-700 no-underline hover:underline"
          >
            {c.backToReading}
          </Link>
          <h1 className="m-0 mt-1 text-2xl font-semibold text-typography-900">{c.mapTitle}</h1>
        </header>
        <div className="px-6 py-[18px]">
          <MapPanel currentSlug={null} onOpen={next => navigate(hubPath.manualPage(next))} />
        </div>
      </>
    );
  } else if (slug) {
    main = (
      <PageBody
        slug={slug}
        state={manualState}
        titles={titles}
        onAskSelection={askSelection}
        onLoaded={remember}
      />
    );
  } else {
    main = (
      <div className="px-6 py-[18px]">
        <ManualHome />
      </div>
    );
  }

  return (
    <ManualDataContext.Provider value={data}>
      <div
        data-testid="hub-manual"
        className="ally-v2 manual-root flex h-full min-h-0 flex-col !bg-background-secondary"
      >
        <StateBanner state={manualState} />
        {/* On a phone the panel (and its search field) is in the drawer: search sits here too. */}
        <div className="flex shrink-0 justify-end border-0 border-b border-solid border-border-light bg-white px-4 py-1.5 lg:hidden">
          <Button
            kind="ghost"
            size="sm"
            renderIcon={Search}
            onClick={() => setHubManualUi({ paletteOpen: true })}
          >
            {c.search}
          </Button>
        </div>
        <div ref={scrollerRef} className="manual-scroll relative min-h-0 flex-1 overflow-y-auto">
          {main}
        </div>
        <AskBar
          stream={stream}
          slug={slug}
          open={askOpen}
          setOpen={setAskOpen}
          analyticsAvailable={!!manualState?.analyticsAvailable}
          prefill={prefill}
          onViewChange={target => setHubManualUi({ changes: { open: true, slug: target } })}
        />
      </div>
      <SearchPalette
        open={ui.paletteOpen}
        onClose={() => setHubManualUi({ paletteOpen: false })}
        onOpenPage={next => {
          setHubManualUi({ paletteOpen: false });
          navigate(hubPath.manualPage(next));
        }}
        onAsk={query => {
          setHubManualUi({ paletteOpen: false });
          setAskOpen(true);
          setPrefill({ text: query, nonce: Date.now() });
        }}
        recent={recent}
      />
      <ChangeLogPanel
        open={ui.changes.open}
        slug={ui.changes.slug}
        pageTitle={ui.changes.slug ? (titles.get(ui.changes.slug) ?? null) : null}
        onClose={() => setHubManualUi({ changes: { ...ui.changes, open: false } })}
      />
    </ManualDataContext.Provider>
  );
};

export default HubManualPage;
