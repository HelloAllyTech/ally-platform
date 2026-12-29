import { useMemo } from "react";

import {
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
  Card,
  Combobox,
  Field,
  InlineMessage,
  Skeleton,
} from "@ally-ui-mono/design-system";
import { LineChart, pointsFromRows } from "@ally-ui-mono/design-system/charts";
import { AnalyticsWindowQuery, useGetSimulationsQuery } from "@api";
import { Button, EmptyState } from "@components";
import { ButtonVariant } from "@components/types";
import { formatDate } from "@utils";

import { ChartCard, lineProps, ScrollableChart } from "../chartKit";
import { LATENCY_STAT_SCALE, buildVoiceLatencySessionSeries } from "../latencyChart";
import { useLatencySessions } from "./useLatencySessions";

/** Milliseconds -> "123 ms" / "1.23 s"; em-dash for null. Shared with LatencyByScenarioPanel, which renders the same stage columns one row per simulation instead of per session. */
export const formatMs = (ms: number | null): string => {
  if (ms === null || ms === undefined) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;
};

const STAGE_TILES: {
  key: keyof NonNullable<ReturnType<typeof useLatencySessions>["summary"]>;
  label: string;
}[] = [
  { key: "avgResponseLatencyMs", label: "Response (avg)" },
  { key: "avgEouDelayMs", label: "EOU delay" },
  { key: "avgSttFinalizeMs", label: "STT finalize" },
  { key: "avgLlmTtftMs", label: "LLM TTFT" },
  { key: "avgKnowledgeRetrievalMs", label: "Knowledge retrieval" },
  { key: "avgProcessEventsMs", label: "Process events" },
  { key: "avgBranchingMs", label: "Branching" },
  { key: "avgOrchestrationMs", label: "Orchestration" },
  { key: "avgLlmResponseMs", label: "LLM response (gen time)" },
  { key: "avgTtsTtfbMs", label: "TTS TTFB" },
  { key: "avgBehaviorsMs", label: "Behaviors" },
];

interface LatencySessionsPanelProps {
  query: AnalyticsWindowQuery;
  language: string;
  /** Pushed in from the by-scenario ranking panel's "View sessions" action — see useLatencySessions. */
  initialScenarioId?: number;
  /** Changes on every "View sessions" click, even a repeat simulation — see useLatencySessions. */
  focusToken?: unknown;
}

/**
 * Session-wise voice latency for one simulation — the tool this session's
 * ad-hoc Metabase latency-by-language/scenario investigation should have
 * been able to reach for instead of hand-written SQL. Composes with the
 * page-level Language filter (both `query`/`language` are shared with the
 * rest of the Latency tab); the Simulation picker below is local to this
 * panel, though `initialScenarioId` lets LatencyByScenarioPanel drive it.
 */
export const LatencySessionsPanel = ({
  query,
  language,
  initialScenarioId,
  focusToken,
}: LatencySessionsPanelProps) => {
  const { data: scenarios } = useGetSimulationsQuery({ limit: 200 });
  const {
    scenarioId,
    setScenarioId,
    rows,
    total,
    isLoading,
    isError,
    refetch,
    summary,
    canPrev,
    canNext,
    goPrev,
    goNext,
    rangeStart,
    rangeEnd,
  } = useLatencySessions(query, language, initialScenarioId, focusToken);

  const scenarioItems = (scenarios?.data ?? []).map(s => ({
    id: s.id as number,
    label: s.title,
  }));
  const selectedScenario = scenarioItems.find(i => i.id === scenarioId) ?? null;

  const trendSeries = useMemo(() => buildVoiceLatencySessionSeries(rows), [rows]);
  const trendOptions = useMemo(
    () => lineProps({ leftTitle: "Seconds", colorScale: LATENCY_STAT_SCALE }),
    [],
  );

  return (
    <ChartCard
      title="Session-wise latency by simulation"
      caption="Latest-first per-session breakdown for a chosen simulation, plus its overall average — narrows further with the Language filter above."
      chartId="AAQ-104"
    >
      <div className="flex flex-col gap-4">
        <div className="w-full sm:w-72">
          <Field label="Simulation">
            <Combobox
              placeholder="Search simulations…"
              options={scenarioItems.map(i => ({ value: String(i.id), label: i.label }))}
              value={selectedScenario ? String(selectedScenario.id) : undefined}
              onValueChange={value => setScenarioId(value ? Number(value) : undefined)}
            />
          </Field>
        </div>

        {!scenarioId ? (
          <EmptyState
            title="Pick a simulation"
            subtitle="Select a simulation above to see its session-wise latency breakdown."
            hideActionButton
          />
        ) : isError ? (
          <div className="flex flex-col items-start gap-4">
            <InlineMessage tone="danger" title="Couldn't load session latency">
              There was a problem fetching this simulation's sessions.
            </InlineMessage>
            <Button
              variant={ButtonVariant.SECONDARY}
              onClick={() => refetch()}
              className="px-4 sm:h-[36px]"
            >
              Retry
            </Button>
          </div>
        ) : isLoading ? (
          <Skeleton block />
        ) : (
          <>
            {summary && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {STAGE_TILES.map(({ key, label }) => (
                  <div key={key} className="analytics-kpi">
                    <Card>
                      <p className="text-sm text-typography-600 mb-2">{label}</p>
                      <p className="text-2xl font-medium text-typography-900">
                        {formatMs(summary[key] as number | null)}
                      </p>
                    </Card>
                  </div>
                ))}
              </div>
            )}

            {rows.length === 0 ? (
              <EmptyState
                title="No sessions found"
                subtitle="No pipeline turns for this simulation (and language, if set) in the current window."
                hideActionButton
              />
            ) : (
              <>
                {trendSeries.length > 0 && (
                  <ScrollableChart data={trendSeries}>
                    <LineChart {...trendOptions} data={pointsFromRows(trendSeries)} />
                  </ScrollableChart>
                )}
                <TableFrame aria-label="Latency by session" bare>
                  <TableHead>
                    <TableRow header>
                      <TableHeader>Session</TableHeader>
                      <TableHeader>Started</TableHeader>
                      <TableHeader>Turns</TableHeader>
                      <TableHeader>Response</TableHeader>
                      <TableHeader>EOU</TableHeader>
                      <TableHeader>STT finalize</TableHeader>
                      <TableHeader>LLM TTFT</TableHeader>
                      <TableHeader>Knowledge retrieval</TableHeader>
                      <TableHeader>Process events</TableHeader>
                      <TableHeader>Branching</TableHeader>
                      <TableHeader>Orchestration</TableHeader>
                      <TableHeader>LLM response</TableHeader>
                      <TableHeader>TTS TTFB</TableHeader>
                      <TableHeader>Behaviors</TableHeader>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map(row => (
                      <TableRow key={row.scenarioSessionId}>
                        <TableCell>
                          <span className="font-mono text-xs">
                            {row.scenarioSessionId.slice(0, 8)}
                          </span>
                        </TableCell>
                        <TableCell>{row.occurredAt ? formatDate(row.occurredAt) : "—"}</TableCell>
                        <TableCell>{row.turnCount}</TableCell>
                        <TableCell>{formatMs(row.avgResponseLatencyMs)}</TableCell>
                        <TableCell>{formatMs(row.avgEouDelayMs)}</TableCell>
                        <TableCell>{formatMs(row.avgSttFinalizeMs)}</TableCell>
                        <TableCell>{formatMs(row.avgLlmTtftMs)}</TableCell>
                        <TableCell>{formatMs(row.avgKnowledgeRetrievalMs)}</TableCell>
                        <TableCell>{formatMs(row.avgProcessEventsMs)}</TableCell>
                        <TableCell>{formatMs(row.avgBranchingMs)}</TableCell>
                        <TableCell>{formatMs(row.avgOrchestrationMs)}</TableCell>
                        <TableCell>{formatMs(row.avgLlmResponseMs)}</TableCell>
                        <TableCell>{formatMs(row.avgTtsTtfbMs)}</TableCell>
                        <TableCell>{formatMs(row.avgBehaviorsMs)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </TableFrame>
              </>
            )}

            {rows.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 border-t border-border-light pt-3 mt-2">
                <span className="text-sm text-typography-700">
                  Showing {rangeStart}–{rangeEnd} of {total}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant={ButtonVariant.SECONDARY}
                    onClick={goPrev}
                    disabled={!canPrev}
                    className="px-4 sm:h-[36px]"
                  >
                    Previous
                  </Button>
                  <Button
                    variant={ButtonVariant.SECONDARY}
                    onClick={goNext}
                    disabled={!canNext}
                    className="px-4 sm:h-[36px]"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </ChartCard>
  );
};
