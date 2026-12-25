import { FunctionComponent, ReactNode, useId, useState } from "react";

import { useTranslation } from "react-i18next";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { SkeletonPlaceholder } from "@ally-ui-mono/ui-shared";
import { Button } from "@src/design-system-v2/adapters/Button";
import { InlineNotification } from "@src/design-system-v2/adapters/Feedback";
import type { StatisticsChartBasis } from "@types";

import { BasisButton, BasisPanel } from "./BasisNote";

interface StatCardProps {
  /** The question the card answers. It is the heading, not the chart's name. */
  title: string;
  /** One plain-language sentence that says what the data shows. */
  takeaway?: string | null;
  /** The card's filters, shown under the heading whatever state the chart is in. */
  controls?: ReactNode;
  /** Pins the card to For you. Absent when the chart cannot be pinned or the page is being customised. */
  pin?: { pinned: boolean; label: string; onToggle: () => void };
  /** How the card is counted; draws the ⓘ and its note. Absent on a backend that does not send it. */
  basis?: StatisticsChartBasis;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  children?: ReactNode;
}

/**
 * The card every Statistics chart sits in: the question as the heading, then a
 * takeaway sentence a first-time reader gets in five seconds, then the chart.
 * Owns the loading and error states so one slow chart never blanks the page.
 */
export const StatCard: FunctionComponent<StatCardProps> = ({
  title,
  takeaway,
  controls,
  pin,
  basis,
  loading = false,
  error = false,
  onRetry,
  children,
}) => {
  const { t } = useTranslation();
  const [basisOpen, setBasisOpen] = useState(false);
  const basisId = useId();
  return (
    <section
      className="flex h-full flex-col gap-3 rounded-xl border border-ds-line bg-white p-5 md:px-6"
      aria-busy={loading}
    >
      <header className="relative">
        {pin && (
          <div className="absolute -right-3 -top-3">
            <DsButton
              variant="ghost"
              iconOnly
              aria-label={pin.label}
              aria-pressed={pin.pinned}
              onClick={pin.onToggle}
              data-testid="statistics-pin"
              icon={
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill={pin.pinned ? "var(--ds-accent)" : "none"}
                  stroke={pin.pinned ? "var(--ds-accent)" : "currentColor"}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 3h6l-1 6 4 4v2h-5v6h-2v-6H6v-2l4-4z" />
                </svg>
              }
            />
          </div>
        )}
        <div className={`flex items-start gap-1 ${pin ? "pr-8" : ""}`}>
          <h2 className="min-w-0 flex-1 text-base font-semibold text-typography-900">{title}</h2>
          {basis && (
            <span className="-mr-2 -mt-3">
              <BasisButton
                title={title}
                open={basisOpen}
                onToggle={() => setBasisOpen(o => !o)}
                panelId={basisId}
              />
            </span>
          )}
        </div>
        {takeaway && !loading && !error && (
          <p className="mt-1 text-sm text-typography-600" data-testid="statistics-takeaway">
            {takeaway}
          </p>
        )}
      </header>
      {basis && basisOpen && <BasisPanel basis={basis} id={basisId} />}
      {controls}
      {loading ? (
        <div className="flex flex-col gap-2" role="status">
          <span className="text-sm text-typography-600">{t("statisticsLibrary.card.loading")}</span>
          <SkeletonPlaceholder className="analytics-chart-skeleton" />
        </div>
      ) : error ? (
        <div className="flex flex-col items-start gap-3">
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title={t("statisticsLibrary.card.couldNotLoad")}
          />
          {onRetry && (
            <Button kind="tertiary" size="sm" onClick={onRetry}>
              {t("statisticsLibrary.card.retry")}
            </Button>
          )}
        </div>
      ) : (
        children
      )}
    </section>
  );
};
