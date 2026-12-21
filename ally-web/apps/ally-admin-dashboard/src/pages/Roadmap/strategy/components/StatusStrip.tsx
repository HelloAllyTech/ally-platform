import React from "react";

import { toast } from "sonner";

import { useRefreshStrategyAgentMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import type { StrategyAgentState, StrategyBudgetLevel } from "@types";

import { InfoTip } from "../../../../components/ally-guide/InfoTip";
import { copy } from "../copy";

const s = copy.status;

const LEVEL_TAG: Record<StrategyBudgetLevel, "green" | "warm-gray" | "red"> = {
  normal: "green",
  degraded: "warm-gray",
  exhausted: "red",
};

const statusOf = (error: unknown): unknown =>
  error && typeof error === "object" && "status" in error
    ? (error as { status?: unknown }).status
    : undefined;

/**
 * One line above the cards: how the spending stands, whether the agent is paused or busy, answers
 * waiting to be applied, how close the next full review is, and Refresh questions.
 */
export const StatusStrip: React.FC<{ state: StrategyAgentState }> = ({ state }) => {
  const [refresh, { isLoading: refreshing }] = useRefreshStrategyAgentMutation();
  const level = state.budget?.level ?? "normal";
  const runKind = state.activeRun
    ? (s.runKind[state.activeRun.kind] ?? state.activeRun.kind)
    : null;

  const onRefresh = async () => {
    try {
      const result = await refresh().unwrap();
      if (result.queued) toast(s.refreshQueued);
      else toast(s.refreshNotQueued(result.reason));
    } catch (error) {
      // A 403 has already been said by the shared error handler.
      if (statusOf(error) !== 403) toast.error(s.refreshFailed);
    }
  };

  return (
    <section
      aria-label={s.label}
      className="flex flex-col gap-2 rounded-md border border-border-light bg-neutral-50 p-3"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-typography-800">
        <Tag type={LEVEL_TAG[level] ?? "gray"} size="sm">
          {s.budgetTag[level] ?? level}
        </Tag>
        {state.paused && (
          <Tag type="gray" size="sm">
            {s.pausedTag}
          </Tag>
        )}
        {runKind && <span>{s.working(runKind)}</span>}
        {state.queuedAnswers > 0 && <span>{s.queued(state.queuedAnswers)}</span>}
        {state.answersPerDeepPass > 0 && (
          <span className="inline-flex items-center gap-1">
            {s.deepPass(
              Math.min(state.answersSinceDeepPass, state.answersPerDeepPass),
              state.answersPerDeepPass,
            )}
            <InfoTip label={s.deepPassTip} ariaLabel="About the full review" />
          </span>
        )}
        {state.benchSize > 0 && (
          <span className="inline-flex items-center gap-1">
            {s.bench(state.benchSize)}
            <InfoTip label={s.benchTip} ariaLabel="About the bench" />
          </span>
        )}
        <span className="ml-auto inline-flex items-center gap-1">
          <Button
            kind="tertiary"
            size="sm"
            disabled={refreshing || state.paused}
            onClick={() => void onRefresh()}
          >
            {refreshing ? s.refreshing : s.refresh}
          </Button>
          <InfoTip label={s.refreshTip} ariaLabel="About refreshing the questions" />
        </span>
      </div>
      {state.paused && <p className="m-0 text-sm text-typography-800">{s.paused}</p>}
      {level !== "normal" && (
        <p
          className={`m-0 text-sm ${level === "exhausted" ? "text-support-error" : "text-typography-800"}`}
        >
          {s.budget[level]}
        </p>
      )}
    </section>
  );
};
