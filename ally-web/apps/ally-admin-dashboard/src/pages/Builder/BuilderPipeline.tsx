import React, { useMemo, useState } from "react";

import { useNavigate } from "react-router-dom";

import {
  Button as DsButton,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  type TagTone,
  InlineMessage,
  Field,
  Select,
} from "@ally-ui-mono/design-system";
import { useGetBuilderPipelineHealthQuery } from "@api";
import { en, ROUTES } from "@constants";

import { useAgentEmbed } from "./agentEmbed";
import {
  formatCount,
  formatDurationMs,
  formatPassRate,
  formatPipelineCost,
  sortPhasesByCostDesc,
  timeSplit,
} from "./pipelineFormat";
import { BUILDER_RUN_STATUS_TAG_TYPE } from "../../motion/builderMotion";

// Builder's tag colours (Carbon names) in the design system's words.
const TAG_TONE: Record<string, TagTone> = {
  green: "success",
  red: "danger",
  magenta: "danger",
  blue: "accent",
  teal: "accent",
  purple: "accent",
};
const tagTone = (type: string | undefined): TagTone => TAG_TONE[type ?? ""] ?? "neutral";

const WINDOW_OPTIONS = [7, 30, 90] as const;

/**
 * The model-versus-tools bar.
 *
 * Deliberately two divs rather than a Carbon chart: it is one ratio per row
 * inside a table cell, and a chart component there costs a render pass and a
 * legend to say what "62%" already says. The exact figures sit beside it
 * because a bar is for scanning and the number is for quoting.
 */
const SplitBar: React.FC<{ apiPercent: number; toolPercent: number; label: string }> = ({
  apiPercent,
  toolPercent,
  label,
}) => (
  <div className="flex min-w-[9rem] items-center gap-2" title={label}>
    <div
      className="flex h-2 flex-1 overflow-hidden rounded-full bg-ui-200"
      role="img"
      aria-label={label}
    >
      <div className="bg-support-info h-full" style={{ width: `${apiPercent}%` }} />
      <div className="bg-support-warning h-full" style={{ width: `${toolPercent}%` }} />
    </div>
    <span className="shrink-0 text-xs tabular-nums text-typography-500">
      {apiPercent}/{toolPercent}
    </span>
  </div>
);

/**
 * Where a run spends its time and money.
 *
 * The scoreboard next door answers "is Builder getting better". This answers
 * "and what would make it faster", which is a different question: the first
 * real build took 48 minutes and $16.77 and nothing recorded which 48 minutes.
 *
 * Every measurement is nullable and renders as "—" when absent. Runs from
 * before the runner reported timings have cost and no clock, and showing those
 * as zero-second phases would read as instant rather than unmeasured.
 */
export const BuilderPipeline: React.FC = () => {
  const strings = en.builder.pipeline;
  const navigate = useNavigate();
  const { embedded } = useAgentEmbed();

  const [windowDays, setWindowDays] = useState<(typeof WINDOW_OPTIONS)[number]>(30);
  const { data, isLoading, isError, refetch } = useGetBuilderPipelineHealthQuery({ windowDays });

  // Memoised rather than `data?.phases ?? []` inline: a fresh fallback array on
  // every render would defeat the useMemo below it.
  const phases = useMemo(() => data?.phases ?? [], [data]);
  const gates = useMemo(() => data?.gates ?? [], [data]);
  const outcomes = useMemo(() => data?.outcomes ?? [], [data]);
  const byCost = useMemo(() => sortPhasesByCostDesc(phases), [phases]);

  const windowItems = WINDOW_OPTIONS.map(days => ({ id: days, label: strings.windowLabel(days) }));
  const selectedWindowItem = windowItems.find(item => item.id === windowDays) ?? windowItems[1];

  const empty = !isLoading && phases.length === 0 && gates.length === 0 && outcomes.length === 0;

  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col gap-6 overflow-y-auto md:p-6">
      <header className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          {!embedded && (
            <DsButton variant="ghost" size="sm" onClick={() => navigate(ROUTES.BUILDER)}>
              ← {strings.backToBuilder}
            </DsButton>
          )}
          <h1 className="mt-2 text-xl font-semibold text-typography-900">{strings.title}</h1>
          <p className="mt-1 text-sm text-typography-600">{strings.subtitle}</p>
        </div>
        <div className="relative w-40 shrink-0">
          <Field label={strings.windowFieldLabel}>
            <Select
              options={windowItems.map(item => ({ value: String(item.id), label: item.label }))}
              value={String(selectedWindowItem.id)}
              onValueChange={value =>
                setWindowDays(Number(value) as (typeof WINDOW_OPTIONS)[number])
              }
            />
          </Field>
        </div>
      </header>

      {isError ? (
        <div className="flex flex-col items-start gap-2">
          <InlineMessage tone="danger">{strings.loadFailed}</InlineMessage>
          <DsButton variant="secondary" size="sm" onClick={refetch}>
            {strings.retry}
          </DsButton>
        </div>
      ) : empty ? (
        <p className="mt-8 text-center text-sm text-typography-500">{strings.empty}</p>
      ) : (
        <>
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-typography-900">{strings.time.heading}</h2>
            <div className="overflow-x-auto">
              <TableFrame dense aria-label={strings.time.heading}>
                <TableHead>
                  <TableRow>
                    <TableHeader>{strings.time.columnPhase}</TableHeader>
                    <TableHeader>{strings.time.columnModel}</TableHeader>
                    <TableHeader>{strings.time.columnInvocations}</TableHeader>
                    <TableHeader>{strings.time.columnMedianWall}</TableHeader>
                    <TableHeader>{strings.time.columnP95Wall}</TableHeader>
                    <TableHeader>{strings.time.columnTurns}</TableHeader>
                    <TableHeader>{strings.time.columnSplit}</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {phases.map(phase => {
                    const split = timeSplit(phase);
                    return (
                      <TableRow key={`${phase.phase}:${phase.model ?? "unknown"}`}>
                        <TableCell>{phase.phase}</TableCell>
                        <TableCell muted>{phase.model ?? "—"}</TableCell>
                        <TableCell>{phase.invocations}</TableCell>
                        <TableCell>{formatDurationMs(phase.medianWallMs)}</TableCell>
                        <TableCell>{formatDurationMs(phase.p95WallMs)}</TableCell>
                        <TableCell>{formatCount(phase.medianTurns)}</TableCell>
                        <TableCell>
                          {split ? (
                            <SplitBar
                              apiPercent={split.apiPercent}
                              toolPercent={split.toolPercent}
                              label={strings.time.splitLabel(split.apiPercent, split.toolPercent)}
                            />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </TableFrame>
            </div>
            <p className="text-xs text-typography-500">{strings.unmeasuredNote}</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-typography-900">{strings.money.heading}</h2>
            <div className="overflow-x-auto">
              <TableFrame dense aria-label={strings.money.heading}>
                <TableHead>
                  <TableRow>
                    <TableHeader>{strings.money.columnPhase}</TableHeader>
                    <TableHeader>{strings.money.columnModel}</TableHeader>
                    <TableHeader>{strings.money.columnInvocations}</TableHeader>
                    <TableHeader>{strings.money.columnTotal}</TableHeader>
                    <TableHeader>{strings.money.columnMedian}</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {byCost.map(phase => (
                    <TableRow key={`cost:${phase.phase}:${phase.model ?? "unknown"}`}>
                      <TableCell>{phase.phase}</TableCell>
                      <TableCell muted>{phase.model ?? "—"}</TableCell>
                      <TableCell>{phase.invocations}</TableCell>
                      <TableCell>{formatPipelineCost(phase.totalCostUsd)}</TableCell>
                      <TableCell>{formatPipelineCost(phase.medianCostUsd)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </TableFrame>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-typography-900">{strings.gate.heading}</h2>
            <p className="text-xs text-typography-600">{strings.gate.subheading}</p>
            <div className="overflow-x-auto">
              <TableFrame dense aria-label={strings.gate.heading}>
                <TableHead>
                  <TableRow>
                    <TableHeader>{strings.gate.columnRepo}</TableHeader>
                    <TableHeader>{strings.gate.columnKind}</TableHeader>
                    <TableHeader>{strings.gate.columnResults}</TableHeader>
                    <TableHeader>{strings.gate.columnPassed}</TableHeader>
                    <TableHeader>{strings.gate.columnPassRate}</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {gates.map(gate => (
                    <TableRow key={`${gate.repo}:${gate.kind}`}>
                      <TableCell>{gate.repo}</TableCell>
                      <TableCell muted>{gate.kind}</TableCell>
                      <TableCell>{gate.results}</TableCell>
                      <TableCell>{gate.passed}</TableCell>
                      <TableCell>{formatPassRate(gate.passRate)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </TableFrame>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-typography-900">
              {strings.outcomes.heading}
            </h2>
            <div className="overflow-x-auto">
              <TableFrame dense aria-label={strings.outcomes.heading}>
                <TableHead>
                  <TableRow>
                    <TableHeader>{strings.outcomes.columnStatus}</TableHeader>
                    <TableHeader>{strings.outcomes.columnMode}</TableHeader>
                    <TableHeader>{strings.outcomes.columnRuns}</TableHeader>
                    <TableHeader>{strings.outcomes.columnMedianMinutes}</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {outcomes.map(outcome => (
                    <TableRow key={`${outcome.status}:${outcome.mode}`}>
                      <TableCell>
                        <Tag tone={tagTone(BUILDER_RUN_STATUS_TAG_TYPE[outcome.status])}>
                          {outcome.status}
                        </Tag>
                      </TableCell>
                      <TableCell muted>{outcome.mode}</TableCell>
                      <TableCell>{outcome.runs}</TableCell>
                      <TableCell>{formatCount(outcome.medianRunnerMinutes)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </TableFrame>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
