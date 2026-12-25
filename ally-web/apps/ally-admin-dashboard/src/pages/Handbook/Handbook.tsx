import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useDispatch } from "react-redux";
import { useSearchParams } from "react-router-dom";

import { TabStrip } from "@ally-ui-mono/design-system";
import {
  handbookApi,
  handbookRunSettledTags,
  useGetHandbookOverviewQuery,
  useGetHandbookRunQuery,
  useGetHandbookSourcesQuery,
  type HandbookRun,
} from "@api";
import { Tag, Tooltip } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

import { useFilePicker } from "./DropZone";
import { HANDBOOK_SLUG, isInFlight } from "./handbookStatus";
import { DEFAULT_HANDBOOK_TAB, getHandbookTabs, type HandbookTabContext } from "./handbookTabs";
import { useFileDrop } from "./upload/useFileDrop";
import { useHandbookUploads } from "./upload/useHandbookUploads";

import "../../components/v2/core/tokens.css";
import "./handbook.css";

/** How often the page asks again while any document is on its way in or being read. */
export const HANDBOOK_POLL_MS = 3000;

/** How often a running update is asked about (CONTRACT: every 2 s while `running`, only then). */
export const HANDBOOK_RUN_POLL_MS = 2000;

/** The `?…` values that belong to one tab and are dropped when moving to another. */
const TAB_PARAMS = ["chapter", "version", "view"];

/**
 * The Handbook (`/book/ai`, behind the `handbook` toggle): the staff screen for the public
 * handbook (plans/book-ai §10). The tab list lives in `handbookTabs.ts`.
 *
 * The page owns what has to outlive a tab change: the two queries (polled every 3 s only while a
 * document is `uploading | queued | reading`, so an idle screen is quiet), and the uploads, so
 * a file keeps going up while you look at the Overview. Files can be dropped anywhere on the page.
 */
export const Handbook: React.FC = () => {
  const copy = en.handbook;
  const slug = HANDBOOK_SLUG;
  const [params, setParams] = useSearchParams();

  const tabs = useMemo(() => getHandbookTabs(), []);
  const requested = params.get("tab");
  const activeId = tabs.some(t => t.id === requested)
    ? (requested as string)
    : DEFAULT_HANDBOOK_TAB;
  const active = tabs.find(t => t.id === activeId) ?? tabs[0];

  const [polling, setPolling] = useState(false);
  const pollingInterval = polling ? HANDBOOK_POLL_MS : 0;
  const sourcesQuery = useGetHandbookSourcesQuery(slug, { pollingInterval });
  const overviewQuery = useGetHandbookOverviewQuery(slug, { pollingInterval });

  useEffect(() => {
    const anySource = sourcesQuery.data?.sources.some(s => isInFlight(s.status)) ?? false;
    const anyCounted = (overviewQuery.data?.reading ?? 0) > 0;
    setPolling(anySource || anyCounted);
  }, [sourcesQuery.data, overviewQuery.data]);

  // The update in progress. The Overview names it; while it runs, it alone is asked about every 2 s,
  // from the page, so its progress keeps moving whichever tab is open. When it stops running,
  // everything it could have changed is asked for again once.
  const dispatch = useDispatch();
  const overviewRun = overviewQuery.data?.run ?? null;
  const runQuery = useGetHandbookRunQuery(
    { slug, id: overviewRun?.id ?? "" },
    {
      skip: !overviewRun || overviewRun.status !== "running",
      pollingInterval: overviewRun?.status === "running" ? HANDBOOK_RUN_POLL_MS : 0,
    },
  );
  // Only while the Overview says it runs: once the Overview has moved on (stopped, finished), its
  // own answer is the newer one, and a skipped query's last answer must not hold the screen back.
  const polled =
    overviewRun?.status === "running" && runQuery.data?.id === overviewRun.id
      ? runQuery.data
      : undefined;
  const run: HandbookRun | null = polled ?? overviewRun;
  const lastStatus = useRef<string | null>(null);
  useEffect(() => {
    const now = polled?.status ?? null;
    if (lastStatus.current === "running" && now && now !== "running") {
      dispatch(handbookApi.util.invalidateTags(handbookRunSettledTags(slug)));
    }
    lastStatus.current = now;
  }, [polled?.status, dispatch, slug]);

  const goToTab = useCallback(
    (id: string, extra?: Record<string, string>) => {
      const next = new URLSearchParams(params);
      TAB_PARAMS.forEach(key => next.delete(key));
      if (id === DEFAULT_HANDBOOK_TAB) next.delete("tab");
      else next.set("tab", id);
      Object.entries(extra ?? {}).forEach(([key, value]) => next.set(key, value));
      setParams(next);
    },
    [params, setParams],
  );

  const uploads = useHandbookUploads(slug);
  const { addFiles } = uploads;

  // Adding from the Overview lands on Documents, where each file's progress is.
  const onFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      addFiles(files);
      if (activeId !== "documents") goToTab("documents");
    },
    [activeId, addFiles, goToTab],
  );

  const root = useRef<HTMLDivElement>(null);
  const dragging = useFileDrop(root, onFiles);
  const picker = useFilePicker(onFiles);

  const context: HandbookTabContext = {
    slug,
    overview: {
      data: overviewQuery.data,
      isLoading: overviewQuery.isLoading,
      isError: overviewQuery.isError,
      refetch: () => void overviewQuery.refetch(),
    },
    sources: {
      data: sourcesQuery.data?.sources,
      isLoading: sourcesQuery.isLoading,
      isError: sourcesQuery.isError,
      refetch: () => void sourcesQuery.refetch(),
    },
    run,
    uploads,
    onChooseFiles: picker.open,
    goToTab,
  };

  const visibility = overviewQuery.data?.visibility;
  const Active = active.Component;

  return (
    <div
      ref={root}
      className="ally-v2 handbook-page flex flex-col gap-6 py-[2px]"
      data-testid="handbook-page"
    >
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl text-typography-900">{copy.pageTitle}</h1>
          {visibility && (
            <Tooltip
              description={
                visibility === "live" ? copy.visibility.liveTip : copy.visibility.hiddenTip
              }
              align="bottom"
            >
              <span className="inline-flex" tabIndex={0} data-testid="handbook-visibility">
                <Tag type={visibility === "live" ? "green" : "gray"} size="md">
                  {visibility === "live" ? copy.visibility.live : copy.visibility.hidden}
                </Tag>
              </span>
            </Tooltip>
          )}
        </div>
        <p className="max-w-[70ch] text-sm text-typography-700">{copy.pageIntro}</p>
      </header>

      <TabStrip
        items={tabs.map(t => ({ value: t.id, label: t.label }))}
        value={active.id}
        onValueChange={id => goToTab(id)}
        label={copy.pageTitle}
        idPrefix="handbook-tab"
      />

      <section aria-label={active.label} data-testid={`handbook-tab-${active.id}`}>
        <Active {...context} />
      </section>

      {picker.input}
      {dragging && (
        <div className="handbook-drop-veil ds-type-h3" aria-hidden data-testid="handbook-drop-veil">
          {copy.drop.overlay}
        </div>
      )}
    </div>
  );
};
