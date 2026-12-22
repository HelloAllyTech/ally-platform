import { createContext, useContext } from "react";

import type { StatisticsFilterValues } from "@types";

/**
 * Where a link inside a card goes: another chart, on whichever tab it lives,
 * for a course or learner, narrowed to some of its rows (`show`, such as
 * `not_started`). The page owns the address, so cards ask it to move.
 */
export interface OpenChartTarget {
  chartId: string;
  filters?: StatisticsFilterValues;
  show?: string;
}

export const StatisticsNavContext = createContext<{
  openChart?: (target: OpenChartTarget) => void;
  /** The chart the address points at, and the rows it asked that chart to open on. */
  focus?: { chartId: string; show?: string };
}>({});

export const useOpenChart = () => useContext(StatisticsNavContext).openChart;

/**
 * The rows a link asked this chart to open on (`not_started`), or undefined.
 * Read once, as the chart's starting filter: the person can change it after.
 */
export const useShowFor = (chartId: string): string | undefined => {
  const focus = useContext(StatisticsNavContext).focus;
  return focus?.chartId === chartId ? focus.show : undefined;
};

/** The rows a link asked a list chart to open on, read from the address. */
export const SHOW_PARAM = "show";
