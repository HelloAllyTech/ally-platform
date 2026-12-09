import React, { useMemo, useState } from "react";

import { CarbonDropdown as Dropdown } from "@ally-ui-mono/ui-shared";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { LANDING } from "./heroCopy";
import { CardIcon } from "../Onboarding/flow/CardIcon";
import { SCRATCH } from "../Onboarding/flow/groups";
import { iconOf, matches } from "../Onboarding/flow/startList";

import type { LandingTab, LandingTile } from "../Onboarding/flow/staticTiles";

/** How many templates a tab shows at first, and how many more each "Show more" adds. */
export const PAGE = 10;

type TabId = "all" | LandingTab;
export type SortId = "popular" | "newest" | "oldest" | "az";

const TABS: readonly TabId[] = ["all", "support", "sessions", "services", "supporters", "team"];
const SORT_IDS: readonly SortId[] = ["popular", "newest", "oldest", "az"];
const TAB_ID = "landing-tab";
const PANEL_ID = "landing-templates-panel";

interface SortChoice {
  value: SortId;
  label: string;
}

/**
 * The tiles in a sort's order. Ties keep the curated order (step 1's), so a sort never shuffles
 * equals: most templates have no installs yet, and many joined the catalogue on the same day.
 */
export const sortTiles = (tiles: readonly LandingTile[], sort: SortId): LandingTile[] => {
  const at = new Map(tiles.map((t, i) => [t.id, i]));
  const curated = (a: LandingTile, b: LandingTile) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0);
  const compare: Record<SortId, (a: LandingTile, b: LandingTile) => number> = {
    popular: (a, b) => b.installs - a.installs || curated(a, b),
    newest: (a, b) => b.added.localeCompare(a.added) || curated(a, b),
    oldest: (a, b) => a.added.localeCompare(b.added) || curated(a, b),
    az: (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || curated(a, b),
  };
  return [...tiles].sort(compare[sort]);
};

/**
 * The small button at the foot of a card, so it reads as "start from this, then change it". It is
 * a label inside the card's own button (the whole card is the click target), not a second button.
 */
const UseLabel: React.FC<{ icon: "arrow" | "plus"; children: React.ReactNode }> = ({
  icon,
  children,
}) => (
  <span className="ally-landing__use">
    {children}
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path
        d={icon === "plus" ? "M8 3v10M3 8h10" : "M3 8h10M9 4l4 4-4 4"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
    </svg>
  </span>
);

/**
 * The landing page's templates: search, a tab per use case, a sort, and ten cards at a time. Start
 * from scratch leads every tab, whatever the search or sort, and looks a little different from the
 * templates so it reads as the other way in.
 */
export const TemplateGallery: React.FC<{
  tiles: readonly LandingTile[];
  onChoose: (id: string) => void;
}> = ({ tiles, onChoose }) => {
  const C = LANDING.gallery;
  const [tab, setTab] = useState<TabId>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortId>("popular");
  const [shown, setShown] = useState(PAGE);

  const found = useMemo(() => tiles.filter(t => matches(t, query)), [tiles, query]);
  const counts = useMemo(() => {
    const out: Record<TabId, number> = {
      all: found.length,
      support: 0,
      sessions: 0,
      services: 0,
      supporters: 0,
      team: 0,
    };
    for (const t of found) out[t.tab] += 1;
    return out;
  }, [found]);
  const inTab = useMemo(
    () => sortTiles(tab === "all" ? found : found.filter(t => t.tab === tab), sort),
    [found, tab, sort],
  );
  const visible = inTab.slice(0, shown);
  const left = inTab.length - visible.length;

  const sortChoices: SortChoice[] = SORT_IDS.map(value => ({ value, label: C.sort[value] }));
  const selectedSort = sortChoices.find(c => c.value === sort) ?? sortChoices[0];

  const openTab = (next: TabId) => {
    setTab(next);
    setShown(PAGE);
  };
  const onTabKeys = (event: React.KeyboardEvent) => {
    const step =
      event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowLeft"
          ? -1
          : event.key === "Home"
            ? 0
            : null;
    if (step === null && event.key !== "End") return;
    event.preventDefault();
    const index = TABS.indexOf(tab);
    const next =
      event.key === "Home"
        ? TABS[0]
        : event.key === "End"
          ? TABS[TABS.length - 1]
          : TABS[(index + (step ?? 0) + TABS.length) % TABS.length];
    openTab(next);
    document.getElementById(`${TAB_ID}-${next}`)?.focus();
  };

  return (
    <div className="ally-landing__browse" data-testid="flow-start">
      <div className="ally-landing__find">
        <input
          type="search"
          className="ally-flow__search ally-landing__search"
          aria-label={C.search}
          placeholder={C.search}
          value={query}
          data-testid="flow-search"
          onChange={e => {
            setQuery(e.target.value);
            setShown(PAGE);
          }}
        />
        <div className="ally-landing__sort" data-testid="landing-sort">
          <Dropdown
            id="landing-sort"
            type="inline"
            size="md"
            titleText={C.sortLabel}
            label={C.sortLabel}
            items={sortChoices}
            selectedItem={selectedSort}
            itemToString={(item: SortChoice | null) => item?.label ?? ""}
            onChange={({ selectedItem }: { selectedItem: SortChoice | null }) => {
              if (!selectedItem) return;
              setSort(selectedItem.value);
              setShown(PAGE);
            }}
          />
        </div>
      </div>
      <div className="ally-landing__bar">
        <div
          className="ally-landing__tabs"
          role="tablist"
          aria-label={C.tabsLabel}
          onKeyDown={onTabKeys}
        >
          {TABS.map(id => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${TAB_ID}-${id}`}
              aria-selected={tab === id}
              aria-controls={PANEL_ID}
              tabIndex={tab === id ? 0 : -1}
              className="ally-landing__tab"
              data-testid={`${TAB_ID}-${id}`}
              onClick={() => openTab(id)}
            >
              {C.tabs[id]}
              <span className="ally-landing__count">{counts[id]}</span>
            </button>
          ))}
        </div>
      </div>
      <div id={PANEL_ID} role="tabpanel" aria-labelledby={`${TAB_ID}-${tab}`}>
        <div className="ally-landing__cards" role="group" aria-label={C.tabs[tab]}>
          <Button
            variant={ButtonVariant.TERTIARY}
            type="button"
            className="ally-flow__card ally-landing__scratch"
            data-testid="flow-scratch"
            onClick={() => onChoose(SCRATCH)}
          >
            <CardIcon id={SCRATCH} />
            <span className="ally-flow__card-title">{C.scratchTitle}</span>
            <span className="ally-flow__card-line">{C.scratchLine}</span>
            <UseLabel icon="plus">{C.startBlank}</UseLabel>
          </Button>
          {visible.map(t => (
            <Button
              key={t.id}
              variant={ButtonVariant.TERTIARY}
              type="button"
              className="ally-flow__card"
              data-testid={`flow-template-${t.id}`}
              onClick={() => onChoose(t.id)}
            >
              <CardIcon id={iconOf(t.id)} />
              <span className="ally-flow__card-title">{t.name}</span>
              <span className="ally-flow__card-line">{t.line}</span>
              <UseLabel icon="arrow">{C.use}</UseLabel>
            </Button>
          ))}
        </div>
        {inTab.length === 0 && (
          <p className="ally-landing__none" role="status" data-testid="flow-none">
            {C.none.replace("{query}", query.trim())}
          </p>
        )}
        {left > 0 && (
          <Button
            variant={ButtonVariant.SECONDARY}
            size="sm"
            type="button"
            className="ally-landing__more"
            data-testid="flow-more"
            onClick={() => setShown(shown + PAGE)}
          >
            {C.more.replace("{n}", String(Math.min(PAGE, left)))}
          </Button>
        )}
      </div>
    </div>
  );
};
