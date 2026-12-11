import React from "react";

import { Filter, Search } from "@carbon/icons-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { Button, InlineLoading } from "@ally-ui-mono/ui-shared";
import { TreeRail } from "@pages/Roadmap/manual/components/TreeRail";

import { hubPath } from "../hubRoutes";
import { manualCopy as c } from "./copy";
import { manualSlugFrom, setHubManualUi, useHubManualData, useHubManualUi } from "./useHubManual";

/**
 * The left panel's middle on Manual (board HubManual): "Product manual", the search field (it opens
 * the manual's palette, ⌘K) with the filter button beside it (Role and Surface), the contents tree
 * (sections, then their pages; the old Manual's TreeRail, titles wrapping), and "Recent changes ·
 * Map" at its foot.
 */
export const ManualPane: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { tree, pages } = useHubManualData();
  const { filtersOpen } = useHubManualUi();
  const current = manualSlugFrom(pathname);

  let body: React.ReactNode;
  if (tree.isLoading) {
    body = (
      <div className="px-[18px] py-3">
        <InlineLoading description={c.loading} />
      </div>
    );
  } else if (tree.isError) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-2 px-[18px] py-3 text-base">
        <p className="m-0">{c.failed}</p>
        <Button kind="tertiary" size="sm" onClick={() => tree.refetch()}>
          {c.retry}
        </Button>
      </div>
    );
  } else {
    body = (
      <TreeRail
        pages={pages}
        currentSlug={current}
        onNavigate={slug => {
          navigate(hubPath.manualPage(slug));
          onNavigate?.();
        }}
        showFilters={filtersOpen}
        wrapTitles
        footer={
          <p className="m-0 flex flex-wrap items-center gap-1.5 text-sm text-typography-700">
            <button
              type="button"
              onClick={() => {
                setHubManualUi({ changes: { open: true, slug: null } });
                onNavigate?.();
              }}
              className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 hover:underline"
            >
              {c.recentChanges}
            </button>
            <span aria-hidden>·</span>
            <Link
              to={hubPath.manualMap()}
              onClick={onNavigate}
              className="text-sm text-primary-500 no-underline hover:underline"
            >
              {c.map}
            </Link>
          </p>
        }
      />
    );
  }

  return (
    <section
      aria-label={c.heading}
      data-testid="hub-manual-pane"
      className="ally-v2 flex min-h-0 flex-1 flex-col"
    >
      <h2 className="m-0 px-[18px] pb-2 pt-3 text-xs font-semibold text-typography-700">
        {c.heading}
      </h2>
      <div className="flex gap-1.5 border-0 border-b border-solid border-border-light px-4 pb-2.5">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setHubManualUi({ paletteOpen: true })}
          className="flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 border border-solid border-border-medium bg-background-secondary px-2.5 text-left text-base text-neutral-400"
        >
          <Search size={16} aria-hidden />
          <span className="min-w-0 flex-1">{c.search}</span>
          <kbd className="font-sans text-xs text-neutral-400">{c.searchShortcut}</kbd>
        </button>
        <button
          type="button"
          aria-label={c.filters}
          title={c.filtersHint}
          aria-pressed={filtersOpen}
          onClick={() => setHubManualUi({ filtersOpen: !filtersOpen })}
          className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center border border-solid border-border-medium ${
            filtersOpen ? "bg-gray-100" : "bg-white"
          } text-typography-900`}
        >
          <Filter size={16} aria-hidden />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{body}</div>
    </section>
  );
};

export default ManualPane;
