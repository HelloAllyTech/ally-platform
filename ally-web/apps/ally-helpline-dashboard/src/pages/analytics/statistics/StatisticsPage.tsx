import { FunctionComponent, useMemo, useState } from "react";

import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { SkeletonText, logger } from "@ally-ui-mono/ui-shared";
import {
  useGetCustomerStatisticsQuery,
  useGetStatisticsScopeOptionsQuery,
  useGetUserPreferencesQuery,
  useUpdateUserPreferencesMutation,
} from "@api";
import { useUser } from "@hooks";
import { UserRole } from "@types";
import { ORGANIZATION_METRICS_RANGES } from "@types";
import type {
  OrganizationMetricsRange,
  StatisticsChartLibrary,
  StatisticsFilterKey,
  StatisticsInsight,
  StatisticsViewConfig,
  StatisticsViewId,
} from "@types";

import { ChartFinder } from "./ChartFinder";
import { ForYouView } from "./ForYouView";
import { GlossaryContext } from "./GlossaryContext";
import { GlossaryPanel } from "./GlossaryPanel";
import {
  LayoutItem,
  SavedLayouts,
  STATISTICS_LAYOUTS_PREF_KEY,
  STATISTICS_SUBJECTS_PREF_KEY,
  StatisticsLayoutKey,
  resolvePins,
  groupBySection,
  isLegacyLayout,
  resolveViewLayout,
  savedLayoutFor,
  viewChartIds,
} from "./layout";
import { OpenChartTarget, SHOW_PARAM, StatisticsNavContext } from "./navigation";
import { CHART_RENDERERS } from "./renderers";
import { StaffForYouView } from "./StaffForYouView";
import { StatisticsView } from "./StatisticsView";

type TabId = "foryou" | StatisticsViewId;

const TAB_ORDER: TabId[] = ["foryou", "organisation", "course", "learner"];
const MAX_PINS = 12;

/** Whether a chart can be drawn as a pinned card. */
const canPin = (chartId: string): boolean => {
  const renderer = CHART_RENDERERS[chartId];
  return !!renderer && renderer.kind === "data" && !!renderer.pin;
};

interface StatisticsPageProps {
  library: StatisticsChartLibrary;
}

/**
 * The Statistics page for a tenant it is switched on for: For you, Organisation,
 * Course and Learner. Owns what is saved for the person (a layout per tab, their
 * pins, the course and learner last chosen) and what the address says (the tab
 * and the subject), so a link opens the right tab on the right course.
 */
export const StatisticsPage: FunctionComponent<StatisticsPageProps> = ({ library }) => {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  // The period is in the address, so it survives a tab change, a reload and a shared link.
  const requestedRange = params.get("range") as OrganizationMetricsRange | null;
  const range: OrganizationMetricsRange =
    requestedRange && (ORGANIZATION_METRICS_RANGES as readonly string[]).includes(requestedRange)
      ? requestedRange
      : "90d";
  const setRange = (next: OrganizationMetricsRange) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set("range", next);
    setParams(nextParams, { replace: true });
  };
  const { user } = useUser();
  const { data: preferences, isLoading } = useGetUserPreferencesQuery();
  // Ally staff get the Customers cards as their For you. Only they ask, and the page
  // changes only when the server answers: it does not tell anyone else it exists.
  const isStaff = !!user?.roles?.includes(UserRole.PLATFORM_ADMIN);
  const customers = useGetCustomerStatisticsQuery(undefined, { skip: !isStaff });
  const [updateUserPreferences] = useUpdateUserPreferencesMutation();

  const views = library.views ?? [];
  const charts = library.charts;
  const prefs = preferences?.data as Record<string, unknown> | null | undefined;

  // What this session has changed wins over what was saved until the page is
  // reloaded and reads the save back. Not derived from the preferences query
  // alone: it answers null for a person with no preferences yet, so there is no
  // cache entry for an optimistic update to write into.
  const [localLayouts, setLocalLayouts] = useState<SavedLayouts>({});
  // The "How Statistics counts things" panel; `focus` is the term a card's note linked to.
  const [glossary, setGlossary] = useState<{ open: boolean; focus?: string }>({ open: false });
  const [localSubjects, setLocalSubjects] = useState<Record<string, string>>({});

  const savedLayouts = (prefs?.[STATISTICS_LAYOUTS_PREF_KEY] ?? {}) as SavedLayouts;
  const savedSubjects = (prefs?.[STATISTICS_SUBJECTS_PREF_KEY] ?? {}) as Record<string, string>;
  // A tab reset this session is `null` here: its default layout applies until reload reads the save.
  const savedFor = (tab: StatisticsLayoutKey) =>
    tab in localLayouts ? localLayouts[tab] : savedLayoutFor(prefs, tab);

  const pinKeys = useMemo(
    () =>
      resolvePins(
        localLayouts.pins ?? savedLayoutFor(prefs, "pins"),
        charts,
        canPin,
        library.defaultPins,
      ),
    [localLayouts.pins, prefs, charts, library.defaultPins],
  );

  const tabs = TAB_ORDER.filter(id => id === "foryou" || views.some(v => v.id === id));
  const requested = params.get("tab") as TabId | null;
  const tab: TabId =
    requested && tabs.includes(requested)
      ? requested
      : pinKeys.length > 0 || customers.data
        ? "foryou"
        : "organisation";

  const subjectFor = (kind: StatisticsFilterKey): string | undefined =>
    params.get(kind) ?? localSubjects[kind] ?? savedSubjects[kind];

  const selectTab = (next: TabId) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set("tab", next);
    // The subject belongs to the tab it was chosen on; it is remembered in preferences.
    nextParams.delete("course");
    nextParams.delete("learner");
    nextParams.delete("chart");
    nextParams.delete(SHOW_PARAM);
    setParams(nextParams, { replace: true });
  };

  /**
   * Saves a tab's layout, or forgets it (`null`) so the tab's recommended layout
   * applies again. The whole object is sent: the preferences merge keys, not what
   * is inside them.
   */
  const persistLayout = async (key: StatisticsLayoutKey, keys: string[] | null) => {
    const previous = localLayouts;
    const base: SavedLayouts = { ...savedLayouts, ...localLayouts };
    setLocalLayouts({ ...localLayouts, [key]: keys } as SavedLayouts);
    const next = { ...base, [key]: keys } as Record<string, string[] | null | undefined>;
    if (keys === null) delete next[key];
    Object.keys(next).forEach(k => next[k] === null && delete next[k]);
    try {
      await updateUserPreferences({
        [STATISTICS_LAYOUTS_PREF_KEY]: next,
      }).unwrap();
    } catch (error) {
      setLocalLayouts(previous);
      toast.error(t("statisticsLibrary.saveFailed"));
      logger.info(`Failed to save statistics layout: ${error}`);
    }
  };

  const chooseSubject = (kind: StatisticsFilterKey, id: string) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set(kind, id);
    setParams(nextParams, { replace: true });
    setLocalSubjects(current => ({ ...current, [kind]: id }));
    updateUserPreferences({
      [STATISTICS_SUBJECTS_PREF_KEY]: { ...savedSubjects, ...localSubjects, [kind]: id },
    })
      .unwrap()
      .catch(error => logger.info(`Failed to save statistics subject: ${error}`));
  };

  const togglePin = (chartId: string, key: string) => {
    const pinned = pinKeys.some(k => k.split("?")[0] === chartId);
    if (pinned)
      persistLayout(
        "pins",
        pinKeys.filter(k => k.split("?")[0] !== chartId),
      );
    else if (pinKeys.length < MAX_PINS) persistLayout("pins", [...pinKeys, key]);
    else toast.error(t("statisticsLibrary.pins.limit", { count: MAX_PINS }));
  };

  /** Opens the tab a chart lives on, on the course or learner the pin was for. */
  const openPinned = (item: LayoutItem) => {
    const home = views.find(view => viewChartIds(view).includes(item.id));
    if (!home) return;
    const nextParams = new URLSearchParams(params);
    nextParams.set("tab", home.id);
    if (home.subject && item.filters[home.subject]) {
      nextParams.set(home.subject, item.filters[home.subject] as string);
    }
    setParams(nextParams, { replace: true });
  };

  /**
   * Opens a chart on the tab it lives on, for the course or learner given (or the
   * one already chosen there), narrowed to some of its rows when `show` is set.
   * Used by For you's findings, the chart finder and links inside cards.
   */
  const openChart = ({ chartId, filters, show }: OpenChartTarget, viewId?: StatisticsViewId) => {
    const home =
      views.find(view => view.id === viewId) ??
      views.find(view => viewChartIds(view).includes(chartId));
    if (!home) return;
    const nextParams = new URLSearchParams(params);
    nextParams.set("tab", home.id);
    nextParams.delete("course");
    nextParams.delete("learner");
    nextParams.delete(SHOW_PARAM);
    if (home.subject && filters?.[home.subject]) {
      nextParams.set(home.subject, filters[home.subject] as string);
    }
    if (show) nextParams.set(SHOW_PARAM, show);
    nextParams.set("chart", chartId);
    setParams(nextParams, { replace: true });
  };

  /** Opens the tab and chart a finding comes from, on the course or learner it is about. */
  const openInsight = (insight: StatisticsInsight) =>
    openChart(
      { chartId: insight.chartId, filters: insight.filters, show: insight.show },
      insight.view,
    );

  const activeView: StatisticsViewConfig | undefined = views.find(v => v.id === tab);
  const chosenSubject = activeView?.subject ? subjectFor(activeView.subject) : undefined;
  // The Course tab opens on a course: the one chosen last, or else the first the
  // backend lists (live courses, most learners first). Not saved until chosen.
  const { data: courseOptions } = useGetStatisticsScopeOptionsQuery(
    { kind: "course" },
    { skip: activeView?.subject !== "course" || !!chosenSubject },
  );
  const subjectId =
    chosenSubject ?? (activeView?.subject === "course" ? courseOptions?.[0]?.id : undefined);

  if (isLoading) {
    return (
      <div className="py-4" data-testid="statistics-dashboard-loading">
        <SkeletonText heading width="240px" />
      </div>
    );
  }

  const pinnedIds = new Set(pinKeys.map(k => k.split("?")[0]));

  return (
    <GlossaryContext.Provider
      value={{ openGlossary: term => setGlossary({ open: true, focus: term }) }}
    >
      <StatisticsNavContext.Provider
        value={{
          openChart: target => openChart(target),
          focus: params.get("chart")
            ? { chartId: params.get("chart") as string, show: params.get(SHOW_PARAM) ?? undefined }
            : undefined,
        }}
      >
        <div className="flex flex-col gap-2 py-2" data-testid="statistics-dashboard">
          {/* Tabs on the left; finding a chart and how things are counted on the right. */}
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border-light">
            <div
              className="-mb-px flex max-w-full gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              role="tablist"
              aria-label={t("statisticsLibrary.title")}
            >
              {tabs.map(id => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => selectTab(id)}
                  className={`min-h-11 flex-none border-b-[3px] px-4 text-sm max-md:px-2.5 ${
                    tab === id
                      ? "border-primary-500 font-semibold text-primary-600"
                      : "border-transparent text-typography-600 hover:text-typography-900"
                  }`}
                  data-testid={`statistics-tab-${id}`}
                >
                  {t(`statisticsLibrary.tabs.${id}`)}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 pb-1.5 max-md:w-full">
              <ChartFinder
                charts={charts}
                views={views}
                onPick={chartId => openChart({ chartId })}
              />
              <button
                type="button"
                onClick={() => setGlossary(g => ({ open: !g.open }))}
                aria-expanded={glossary.open}
                className="min-h-9 flex-none whitespace-nowrap text-sm text-primary-500 hover:underline"
                data-testid="statistics-glossary-open"
              >
                {t("statisticsLibrary.glossary.open")}
              </button>
            </div>
          </div>
          {glossary.open && (
            <GlossaryPanel focus={glossary.focus} onClose={() => setGlossary({ open: false })} />
          )}

          {tab === "foryou" && customers.data ? (
            <StaffForYouView
              overview={customers.data}
              saved={localLayouts.customers ?? savedLayoutFor(prefs, "customers")}
              onLayoutChange={ids => persistLayout("customers", ids)}
            />
          ) : tab === "foryou" || !activeView ? (
            <ForYouView
              charts={charts}
              views={views}
              pinKeys={pinKeys}
              onPinsChange={keys => persistLayout("pins", keys)}
              onOpen={openPinned}
              onOpenInsight={openInsight}
            />
          ) : (
            <StatisticsView
              key={activeView.id}
              view={activeView}
              charts={charts}
              range={range}
              onRangeChange={setRange}
              layoutKeys={resolveViewLayout(
                !(activeView.id in localLayouts) &&
                  isLegacyLayout(
                    {
                      ...prefs,
                      [STATISTICS_LAYOUTS_PREF_KEY]: { ...savedLayouts, ...localLayouts },
                    },
                    activeView.id,
                  ) &&
                  Array.isArray(savedFor(activeView.id))
                  ? groupBySection(activeView, savedFor(activeView.id) as string[])
                  : savedFor(activeView.id),
                activeView,
                charts,
              )}
              onLayoutChange={keys => persistLayout(activeView.id, keys)}
              onResetLayout={() => persistLayout(activeView.id, null)}
              subjectId={subjectId}
              onSubjectChange={id => activeView.subject && chooseSubject(activeView.subject, id)}
              pinnedIds={pinnedIds}
              onTogglePin={togglePin}
              focusChart={params.get("chart") ?? undefined}
            />
          )}
        </div>
      </StatisticsNavContext.Provider>
    </GlossaryContext.Provider>
  );
};
