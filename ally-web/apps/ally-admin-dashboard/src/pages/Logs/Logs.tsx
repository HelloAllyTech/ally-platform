import { FC } from "react";

import {
  Combobox,
  DateField,
  Field,
  Input,
  Select,
  Switch,
  TableFrame,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ally-ui-mono/design-system";
import { Button, EmptyState } from "@components";
import { Dropdown } from "@components/design-system-v2/adapters/Controls";
import { ButtonVariant } from "@components/types";
import { AwsLogLevel, AwsLogService } from "@types";
import { formatDate } from "@utils";

import {
  AWS_LOG_LEVELS,
  AWS_LOG_SERVICES,
  RANGE_PRESETS,
  RangePresetId,
  useAwsLogs,
} from "./useAwsLogs";

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (d?: Date) =>
  d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : "";
const fromIso = (v: string): Date | undefined => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
};

export const Logs: FC = () => {
  const {
    events,
    isLoading,
    isFetching,
    isError,
    streams,
    service,
    onServiceChange,
    rangePreset,
    onRangePresetChange,
    customFrom,
    customTo,
    onCustomRangeChange,
    level,
    onLevelChange,
    logStreamName,
    onLogStreamNameChange,
    searchInput,
    setSearchInput,
    live,
    toggleLive,
    hasActiveFilters,
    clearFilters,
    canPrev,
    canNext,
    goPrev,
    goNext,
  } = useAwsLogs();

  const selectedRange = RANGE_PRESETS.find(p => p.id === rangePreset) ?? RANGE_PRESETS[0];
  const streamOptions = [
    { value: "", label: "All streams" },
    ...streams.map(s => ({ value: s.name, label: s.name })),
  ];

  return (
    // Phones scroll the whole page; the fixed-height frame with a scrolling table is md+.
    <div className="md:h-full font-primary flex flex-col">
      <div>
        <h1 className="text-2xl text-typography-900 font-secondary">Logs</h1>
        <p className="text-sm text-typography-700 mt-1">
          AWS CloudWatch logs for ally-be, ally-ai and ally-ai-learn.
        </p>
      </div>

      {/* Toolbar: service + time range + level + stream + search + live. */}
      <div className="flex flex-wrap items-end gap-3 mt-4 md:mt-6 shrink-0">
        <div className="min-w-40">
          <Field label="Service">
            <Select
              options={AWS_LOG_SERVICES.map(s => ({ value: s.id, label: s.label }))}
              value={service}
              onValueChange={v => onServiceChange(v as AwsLogService)}
            />
          </Field>
        </div>

        <div className="w-full sm:w-52">
          <Dropdown
            id="aws-logs-range"
            size="md"
            titleText="Time range"
            hideLabel
            label="Time range"
            items={RANGE_PRESETS}
            selectedItem={selectedRange}
            itemToString={item => item?.label ?? ""}
            onChange={({ selectedItem }) => {
              if (selectedItem) onRangePresetChange(selectedItem.id as RangePresetId);
            }}
          />
        </div>

        {rangePreset === "custom" && (
          <>
            <div className="w-full sm:w-44">
              <Field label="From">
                <DateField
                  value={toIso(customFrom)}
                  onValueChange={v => onCustomRangeChange(fromIso(v), customTo)}
                  placeholder="yyyy-mm-dd"
                />
              </Field>
            </div>
            <div className="w-full sm:w-44">
              <Field label="To">
                <DateField
                  value={toIso(customTo)}
                  onValueChange={v => onCustomRangeChange(customFrom, fromIso(v))}
                  placeholder="yyyy-mm-dd"
                />
              </Field>
            </div>
          </>
        )}

        <div className="min-w-40">
          <Field label="Level">
            <Select
              options={[
                { value: "", label: "All levels" },
                ...AWS_LOG_LEVELS.map(l => ({ value: l, label: l })),
              ]}
              value={level}
              onValueChange={v => onLevelChange(v as AwsLogLevel | "")}
            />
          </Field>
        </div>

        <div className="w-full sm:w-56">
          <Field label="Log stream">
            <Combobox
              placeholder="All streams"
              options={streamOptions}
              value={logStreamName}
              onValueChange={onLogStreamNameChange}
            />
          </Field>
        </div>

        <div className="flex flex-col gap-1 w-full sm:w-auto">
          <label className="text-xs text-typography-700">Search</label>
          <div className="w-full sm:w-[220px]">
            <Input
              type="search"
              enterKeyHint="search"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              placeholder="Filter log message"
            />
          </div>
        </div>

        <Switch
          label={live ? "Live on" : "Live off"}
          checked={live}
          disabled={rangePreset === "custom"}
          onCheckedChange={toggleLive}
        />

        {hasActiveFilters && (
          <Button variant={ButtonVariant.TEXT} onClick={clearFilters} className="h-[40px] px-4">
            Clear filters
          </Button>
        )}
      </div>

      <div className="md:flex-1 md:overflow-y-auto custom-scrollbar mt-4">
        {isLoading ? (
          <p className="text-typography-700">Loading…</p>
        ) : isError ? (
          <p className="text-destructive-500">
            Failed to load logs. Check that the log group is configured.
          </p>
        ) : events.length === 0 ? (
          <EmptyState
            title="No log events found"
            subtitle="No events match the current filters in this time range."
            hideActionButton
          />
        ) : (
          <TableFrame aria-label="Log events">
            <TableHead>
              <TableRow header>
                <TableHeader>Timestamp</TableHeader>
                <TableHeader>Log Stream</TableHeader>
                <TableHeader>Message</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {events.map(event => (
                <TableRow key={event.eventId}>
                  <TableCell top>{formatDate(new Date(event.timestamp).toISOString())}</TableCell>
                  <TableCell top>{event.logStreamName}</TableCell>
                  <TableCell top>{event.message}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </TableFrame>
        )}
      </div>

      {/* Pagination footer. CloudWatch is cursor-based — no total count. */}
      {events.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 border-t border-border-light pt-3 mt-2">
          <span className="text-sm text-typography-700">{isFetching ? "Updating…" : ""}</span>
          <div className="flex gap-2">
            <Button
              variant={ButtonVariant.SECONDARY}
              onClick={goPrev}
              disabled={!canPrev}
              className="h-10 md:h-[36px] px-4"
            >
              Previous
            </Button>
            <Button
              variant={ButtonVariant.SECONDARY}
              onClick={goNext}
              disabled={!canNext}
              className="h-10 md:h-[36px] px-4"
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
