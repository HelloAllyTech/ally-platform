import { FunctionComponent, useEffect, useId, useMemo, useRef, useState } from "react";

import { useTranslation } from "react-i18next";

import type { StatisticsChartEntry, StatisticsViewConfig } from "@types";

import { viewChartIds } from "./layout";
import { CHART_RENDERERS } from "./renderers";

interface ChartFinderProps {
  charts: readonly StatisticsChartEntry[];
  views: readonly StatisticsViewConfig[];
  /** Opens the chart on the tab it lives on. */
  onPick: (chartId: string) => void;
}

/** The most matches listed at once. */
const MAX_MATCHES = 8;

/**
 * Words people search with that a chart's question does not use, for the
 * charts admins follow learners up from.
 */
const FINDER_TERMS: Record<string, string> = {
  "TSQ-089": "statisticsLibrary.finder.terms.courseLearners",
  "TSQ-009": "statisticsLibrary.finder.terms.learnerTable",
};

/**
 * "Find a chart": type a few words of the question ("not started", "stalled")
 * and go straight to the card, on whichever tab it lives. For a page with many
 * charts, searching is quicker than knowing which tab and section to scroll.
 */
export const ChartFinder: FunctionComponent<ChartFinderProps> = ({ charts, views, onPick }) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);

  // Each chart with the first tab that lists it; a chart no tab lists cannot be opened.
  const findable = useMemo(
    () =>
      charts
        .filter(chart => CHART_RENDERERS[chart.id])
        .map(chart => ({
          chart,
          view: views.find(view => viewChartIds(view).includes(chart.id)),
        }))
        .filter((c): c is { chart: StatisticsChartEntry; view: StatisticsViewConfig } => !!c.view),
    [charts, views],
  );

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches =
    words.length === 0
      ? []
      : findable
          .filter(({ chart }) => {
            const terms = FINDER_TERMS[chart.id] ? t(FINDER_TERMS[chart.id]) : "";
            const text = `${chart.question} ${chart.title} ${terms}`.toLowerCase();
            return words.every(word => text.includes(word));
          })
          .slice(0, MAX_MATCHES);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (chartId: string) => {
    onPick(chartId);
    setQuery("");
    setOpen(false);
  };

  return (
    <div
      ref={box}
      className="relative w-64 max-w-full max-md:flex-1"
      data-testid="statistics-chart-finder"
    >
      <input
        type="search"
        role="combobox"
        aria-expanded={open && matches.length > 0}
        aria-controls={listId}
        aria-label={t("statisticsLibrary.finder.label")}
        placeholder={t("statisticsLibrary.finder.placeholder")}
        value={query}
        onChange={e => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={e => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive(i => Math.min(i + 1, matches.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive(i => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && matches[active]) {
            e.preventDefault();
            pick(matches[active].chart.id);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className="min-h-9 w-full rounded border border-border-light px-3 text-sm text-typography-900"
        data-testid="statistics-chart-finder-input"
      />
      {open && words.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute right-0 z-30 mt-1 max-h-96 w-[28rem] max-w-[90vw] overflow-y-auto rounded border border-border-light bg-white py-1 shadow-lg"
        >
          {matches.length === 0 ? (
            <li className="px-3 py-2 text-sm text-typography-600">
              {t("statisticsLibrary.finder.none")}
            </li>
          ) : (
            matches.map(({ chart, view }, i) => (
              <li
                key={chart.id}
                role="option"
                aria-selected={i === active}
                onMouseDown={e => {
                  e.preventDefault();
                  pick(chart.id);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer flex-col px-3 py-2 text-sm ${
                  i === active ? "bg-background-secondary" : ""
                }`}
                data-testid={`statistics-chart-finder-${chart.id}`}
              >
                <span className="text-typography-900">{chart.question}</span>
                <span className="text-xs text-typography-500">
                  {t(`statisticsLibrary.tabs.${view.id}`)}
                </span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
};
