import React from "react";

import {
  Button,
  EmptyState,
  LoadingRegion,
  PageHeader,
  Skeleton,
  StatTile,
  Table,
  type Column,
} from "@ally-ui-mono/design-system";
import { useGetStorypotCreditsQuery, type StorypotCredits as Credits } from "@api";
import { STORYPOT_COPY } from "@components/storypot/copy";

import { PAGES_COPY } from "./copy";

const COPY = PAGES_COPY.credits;
type Line = Credits["history"][number];

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

const columns: Column<Line>[] = [
  { key: "when", header: COPY.columns.when, render: row => when(row.createdAt) },
  {
    key: "what",
    header: COPY.columns.what,
    render: row => (
      <span className="flex flex-col">
        <span>{COPY.kinds[row.kind] ?? row.kind}</span>
        <span className="ds-type-caption text-ds-muted">{row.note}</span>
      </span>
    ),
  },
  {
    key: "change",
    header: COPY.columns.change,
    align: "right",
    render: row => (row.amount > 0 ? `+${row.amount}` : String(row.amount)),
  },
  {
    key: "after",
    header: COPY.columns.after,
    align: "right",
    render: row => String(row.balanceAfter),
  },
];

/** The organisation's Storypot credits: what is left, what things cost, and every change. */
export const StorypotCredits: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetStorypotCreditsQuery();

  return (
    <div data-testid="storypot-credits">
      <PageHeader title={COPY.title} description={COPY.lede} />
      {isError ? (
        <EmptyState
          title={COPY.loadError}
          action={
            <Button variant="secondary" onClick={() => void refetch()}>
              {STORYPOT_COPY.tryAgain}
            </Button>
          }
        />
      ) : (
        <LoadingRegion loading={isLoading} skeleton={<Skeleton lines={6} />}>
          {data && (
            <div className="flex flex-col gap-ds-6">
              <div className="grid gap-ds-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile label={COPY.balance} value={String(data.balance)} />
                <StatTile label={COPY.reserved} value={String(data.reserved)} />
                <StatTile
                  label={COPY.finalVideo}
                  value={COPY.creditsUnit(data.prices.finalVideo)}
                />
                <StatTile
                  label={COPY.extraLanguage}
                  value={COPY.creditsUnit(data.prices.extraLanguage)}
                />
              </div>
              <p className="ds-type-body-compact text-ds-muted">{COPY.more}</p>
              <section className="flex flex-col gap-ds-3" aria-labelledby="storypot-history">
                <h2 id="storypot-history" className="ds-type-h3 text-ds-ink">
                  {COPY.historyTitle}
                </h2>
                {data.history.length === 0 ? (
                  <EmptyState title={COPY.historyEmpty} description={COPY.historyEmptyBody} />
                ) : (
                  <Table
                    caption={COPY.historyTitle}
                    columns={columns}
                    rows={data.history}
                    rowKey={row => row.id}
                  />
                )}
              </section>
            </div>
          )}
        </LoadingRegion>
      )}
    </div>
  );
};
