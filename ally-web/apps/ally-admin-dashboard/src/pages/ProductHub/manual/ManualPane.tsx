import React from "react";

import { Filter, Search } from "@carbon/icons-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { TreeRail } from "@pages/Roadmap/manual/components/TreeRail";

import { Button } from "../HubButton";
import { hubPath } from "../hubRoutes";
import { manualCopy as c } from "./copy";
import { manualSlugFrom, setHubManualUi, useHubManualData, useHubManualUi } from "./useHubManual";
import { InlineLoading } from "../HubControls";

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
            <Button
              kind="ghost"
              size="sm"
              onClick={() => {
                setHubManualUi({ changes: { open: true, slug: null } });
                onNavigate?.();
              }}
            >
              {c.recentChanges}
            </Button>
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
        <span className="flex min-w-0 flex-1 flex-col">
          <DsButton
            variant="secondary"
            aria-haspopup="dialog"
            onClick={() => setHubManualUi({ paletteOpen: true })}
            icon={<Search size={16} aria-hidden />}
          >
            <span className="min-w-0 flex-1 text-left">{c.search}</span>
            <kbd className="font-sans text-xs text-neutral-400">{c.searchShortcut}</kbd>
          </DsButton>
        </span>
        <DsButton
          variant={filtersOpen ? "primary" : "secondary"}
          iconOnly
          aria-label={c.filters}
          title={c.filtersHint}
          aria-pressed={filtersOpen}
          onClick={() => setHubManualUi({ filtersOpen: !filtersOpen })}
          icon={<Filter size={16} aria-hidden />}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{body}</div>
    </section>
  );
};

export default ManualPane;
