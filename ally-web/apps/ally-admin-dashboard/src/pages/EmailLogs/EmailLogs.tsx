import { FC, ReactNode, useState } from "react";

import { RefreshCw } from "lucide-react";

import {
  Button,
  Combobox,
  DateField,
  EmptyState,
  Field,
  InlineMessage,
  Input,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
  TabStrip,
} from "@ally-ui-mono/design-system";
import { EmailLogRow, EmailLogSortBy } from "@types";
import { formatDateTime, formatRelativeTime, formatTimestamp } from "@utils";

import { EmailLogDialog } from "./EmailLogDialog";
import { EMAIL_REASON, EmailStatusTag, STATUS_TABS } from "./emailStatus";
import { EMAIL_LOGS_PAGE_SIZE, PERIODS, useEmailLogs } from "./useEmailLogs";

const COLUMNS: { key: EmailLogSortBy; label: string }[] = [
  { key: "recipient", label: "Recipient" },
  { key: "type", label: "Email" },
  { key: "status", label: "Status" },
  { key: "sentAt", label: "Sent" },
  { key: "updatedAt", label: "Updated" },
];

const RESULTS_ID = "email-logs-results";

export const EmailLogs: FC = () => {
  const [selected, setSelected] = useState<EmailLogRow | null>(null);
  const logs = useEmailLogs();
  const { data, rows, total, filters, setFilter, page } = logs;

  const countOf = (tab: (typeof STATUS_TABS)[number]) => {
    if (!data) return undefined;
    const counts = tab.statuses.length
      ? tab.statuses.map(status => data.counts[status])
      : Object.values(data.counts);
    return counts.reduce((sum, count) => sum + count, 0).toLocaleString();
  };

  const clearButton = (
    <Button variant="secondary" onClick={logs.clearFilters}>
      Clear filters
    </Button>
  );

  let results: ReactNode;
  if (logs.isLoading) {
    results = <Skeleton lines={8} />;
  } else if (logs.isError && !data) {
    results = (
      <EmptyState
        title="We couldn’t load the email logs"
        description="Check your connection and try again."
        action={<Button onClick={() => logs.refetch()}>Try again</Button>}
      />
    );
  } else if (rows.length === 0) {
    results = logs.hasActiveFilters ? (
      <EmptyState
        title="No emails match"
        description="If you’re looking for one person, no result means Ally didn’t try to email that address in this period. Check the spelling, or choose a longer period."
        action={clearButton}
      />
    ) : (
      <EmptyState
        title="No emails in the last 7 days"
        description="Every email Ally sends will show here within a few seconds."
      />
    );
  } else {
    results = (
      <TableFrame aria-label="Emails">
        <TableHead>
          <TableRow header>
            {COLUMNS.map(column => (
              <TableHeader
                key={column.key}
                sort={
                  logs.sortBy !== column.key ? "none" : logs.sortOrder === "ASC" ? "asc" : "desc"
                }
                onSort={() => logs.toggleSort(column.key)}
              >
                {column.label}
              </TableHeader>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(row => (
            <TableRow
              key={row.id}
              selected={selected?.id === row.id}
              onClick={() => setSelected(row)}
            >
              <TableCell top>
                <span className="whitespace-nowrap md:whitespace-normal md:break-all">
                  {row.recipient}
                </span>
              </TableCell>
              <TableCell top>
                <div>{row.type.label}</div>
                {row.subject && <div className="ds-type-caption text-ds-muted">{row.subject}</div>}
              </TableCell>
              <TableCell top>
                <EmailStatusTag status={row.status} />
                {row.reasonCode && (
                  <div className="ds-type-caption pt-ds-1 text-ds-muted">
                    {EMAIL_REASON[row.reasonCode].label}
                  </div>
                )}
              </TableCell>
              <TableCell top width="shrink">
                {formatDateTime(row.sentAt)}
              </TableCell>
              <TableCell top muted width="shrink" title={formatTimestamp(row.updatedAt)}>
                {formatRelativeTime(row.updatedAt)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </TableFrame>
    );
  }

  const first = (page - 1) * EMAIL_LOGS_PAGE_SIZE + 1;

  return (
    // Phones scroll the whole page; the fixed-height frame with a scrolling table is md+.
    <div className="flex flex-col gap-ds-4 md:h-full">
      <PageHeader
        title="Email logs"
        description="Every email Ally has sent in the last 90 days, and whether it arrived."
        actions={
          <Button
            variant="secondary"
            icon={<RefreshCw aria-hidden size={16} />}
            loading={logs.isFetching && !logs.isLoading}
            onClick={() => logs.refetch()}
          >
            Refresh
          </Button>
        }
      />

      {data && !data.deliveryTrackingConnected && (
        <InlineMessage tone="info" title="Delivery updates aren’t connected yet">
          For now, emails stay at “Sent” once our provider accepts them. An engineer needs to finish
          the email provider setup before Delivered, Bounced and the rest appear.
        </InlineMessage>
      )}

      <div className="flex flex-wrap items-end gap-ds-3">
        <div className="w-full sm:w-80">
          <Field label="Search">
            <Input
              type="search"
              enterKeyHint="search"
              value={logs.searchInput}
              onChange={e => logs.setSearchInput(e.target.value)}
              placeholder="Email, domain or subject"
            />
          </Field>
        </div>
        <div className="w-full sm:w-60">
          <Field label="Email type">
            <Combobox
              value={filters.type}
              onValueChange={type => setFilter({ type })}
              options={[
                { value: "", label: "All types" },
                ...(data?.types ?? []).map(type => ({ value: type.key, label: type.label })),
              ]}
            />
          </Field>
        </div>
        <div className="w-full sm:w-44">
          <Field label="Period">
            <Select
              value={filters.period}
              onValueChange={period => setFilter({ period })}
              options={PERIODS}
            />
          </Field>
        </div>
        {filters.period === "custom" && (
          <>
            <div className="w-full sm:w-44">
              <Field label="From">
                <DateField
                  value={filters.from}
                  max={filters.to || undefined}
                  onValueChange={from => setFilter({ from })}
                />
              </Field>
            </div>
            <div className="w-full sm:w-44">
              <Field label="To">
                <DateField
                  value={filters.to}
                  min={filters.from || undefined}
                  onValueChange={to => setFilter({ to })}
                />
              </Field>
            </div>
          </>
        )}
        {logs.hasActiveFilters && (
          <Button variant="ghost" onClick={logs.clearFilters}>
            Clear filters
          </Button>
        )}
      </div>

      <TabStrip
        label="Status"
        value={filters.tab}
        onValueChange={tab => setFilter({ tab })}
        items={STATUS_TABS.map(tab => ({
          value: tab.value,
          label: tab.label,
          badge: <span className="ds-type-caption text-ds-muted">{countOf(tab)}</span>,
          "aria-controls": RESULTS_ID,
        }))}
      />

      <div
        id={RESULTS_ID}
        role="tabpanel"
        aria-label="Emails"
        aria-busy={logs.isFetching}
        className="custom-scrollbar md:min-h-0 md:flex-1 md:overflow-y-auto"
      >
        {results}
      </div>

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-ds-3">
          <span className="ds-type-body-compact text-ds-muted">
            Showing {first.toLocaleString()}–{(first + rows.length - 1).toLocaleString()} of{" "}
            {total.toLocaleString()}
          </span>
          <Pagination page={page} pageCount={logs.pageCount} onPageChange={logs.setPage} />
        </div>
      )}

      {selected && (
        <EmailLogDialog
          key={selected.id}
          row={selected}
          onClose={() => setSelected(null)}
          onShowAll={recipient => {
            logs.showAllTo(recipient);
            setSelected(null);
          }}
        />
      )}
    </div>
  );
};
