import { ReactNode } from "react";

import { Button, Card, InlineMessage, Skeleton } from "@ally-ui-mono/design-system";

/**
 * Analytics chart kit for the Organization Metrics dashboard — adapted from
 * the ally-admin-dashboard analytics kit (`pages/Analytics/chartKit.tsx`) so
 * both dashboards share one look. Wrap every chart in {@link ChartCard}
 * (consistent title/caption + loading/error/empty handling) around a design-system chart.
 */

export const CHART_HEIGHT = "300px";

interface ChartCardProps {
  /** Header title (rendered as text above the chart). */
  title?: string;
  /** Sub-text under the title. */
  caption?: string;
  loading?: boolean;
  error?: boolean;
  /** True when there's no data to show — renders a dashed placeholder. */
  empty?: boolean;
  onRetry?: () => void;
  errorTitle?: string;
  errorSubtitle?: string;
  retryLabel?: string;
  emptyText?: string;
  /** Span 2 columns in a grid (for wide charts). */
  wide?: boolean;
  height?: string;
  children: ReactNode;
}

/**
 * One wrapper for every analytics chart: optional title/caption header, plus
 * uniform loading (skeleton), error (notification + retry), and empty states.
 */
export const ChartCard = ({
  title,
  caption,
  loading = false,
  error = false,
  empty = false,
  onRetry,
  errorTitle = "Couldn't load this chart",
  errorSubtitle = "There was a problem fetching the data.",
  retryLabel = "Retry",
  emptyText = "No data for this range",
  wide = false,
  height = CHART_HEIGHT,
  children,
}: ChartCardProps) => (
  <div className={wide ? "xl:col-span-2" : undefined}>
    <Card>
      {title && <p className="text-sm font-medium text-typography-900">{title}</p>}
      {caption && <p className="text-xs text-typography-500 mb-2">{caption}</p>}
      {title && !caption && <div className="mb-2" />}
      {loading ? (
        <div className="analytics-chart-skeleton">
          <Skeleton block />
        </div>
      ) : error ? (
        <div className="flex flex-col items-start gap-4">
          <InlineMessage tone="danger" title={errorTitle}>
            {errorSubtitle}
          </InlineMessage>
          {onRetry && (
            <Button variant="secondary" size="sm" onClick={onRetry}>
              {retryLabel}
            </Button>
          )}
        </div>
      ) : empty ? (
        <div
          className="flex items-center justify-center rounded border border-dashed border-ds-line text-sm text-typography-500"
          style={{ height }}
        >
          {emptyText}
        </div>
      ) : (
        children
      )}
    </Card>
  </div>
);
