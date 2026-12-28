import { useEffect, useRef } from "react";

import { toast } from "sonner";

import { Spinner, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { useGetRoleplayTestQuery, useStartRoleplayTestMutation } from "@api";
import { Button } from "@components";
import { ButtonVariant } from "@components/types";
import { ROLEPLAY_TEST_MESSAGES as M } from "@constants";
import { RoleplayTestRun } from "@types";

const POLL_MS = 10_000;

export interface RoleplayTestCardProps {
  scenarioId: string;
  /** Why the button is off (unsaved changes, missing fields); undefined when it is on. */
  disabledReason?: string;
  /** Called when a test starts and when it finishes, so History can refresh. */
  onRunsChanged?: () => void;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const errorMessage = (err: unknown) => {
  const message = (err as { data?: { message?: unknown } })?.data?.message;
  if (Array.isArray(message)) return message.join(", ");
  return typeof message === "string" ? message : "Could not start the test. Try again.";
};

/**
 * "Test this roleplay": runs an AI good helper and an AI poor helper against the published
 * roleplay and says whether its scoring tells them apart (Roleplay Pilot phase 4 tester).
 */
export const RoleplayTestCard = ({
  scenarioId,
  disabledReason,
  onRunsChanged,
}: RoleplayTestCardProps) => {
  const { data, refetch } = useGetRoleplayTestQuery({ scenarioId });
  const test = data?.test ?? null;
  const running = test?.verdict === "running";
  const [start, { isLoading: starting }] = useStartRoleplayTestMutation();

  // Poll only while a pair is running.
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => refetch(), POLL_MS);
    return () => clearInterval(timer);
  }, [running, refetch]);

  // Refresh History when a running test finishes.
  const wasRunning = useRef(running);
  const onRunsChangedRef = useRef(onRunsChanged);
  onRunsChangedRef.current = onRunsChanged;
  useEffect(() => {
    if (wasRunning.current && !running) onRunsChangedRef.current?.();
    wasRunning.current = running;
  }, [running]);

  const handleStart = async () => {
    try {
      await start({ scenarioId }).unwrap();
      await refetch();
      onRunsChanged?.();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const busy = starting || running;
  const disabled = busy || Boolean(disabledReason);

  const score = (run: RoleplayTestRun) => {
    if (run.score != null) return String(Math.round(run.score));
    return running ? "…" : M.NOT_SCORED;
  };
  const passed = (run: RoleplayTestRun) =>
    test?.passScore != null && run.score != null && run.score >= test.passScore;

  return (
    <div
      className="border border-gray-200 rounded-lg px-4 md:px-6 py-4 flex flex-col gap-3"
      data-testid="roleplay-test-card"
    >
      <div className="flex flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h3 className="font-medium text-base text-typography-900">{M.TITLE}</h3>
          <p className="text-xs text-typography-600">{M.INTRO}</p>
        </div>
        <TooltipProvider>
          <Tooltip label={disabledReason ?? M.INTRO}>
            <span className="shrink-0">
              <Button
                variant={ButtonVariant.PRIMARY}
                onClick={handleStart}
                disabled={disabled}
                className="px-6 py-2.5 h-[36px]"
                data-testid="roleplay-test-button"
              >
                {test ? M.RETEST : M.BUTTON}
              </Button>
            </span>
          </Tooltip>
        </TooltipProvider>
      </div>

      {busy && (
        <div className="flex items-center gap-3" data-testid="roleplay-test-running">
          <Spinner size="sm" label={M.RUNNING} />
          <span className="text-sm text-typography-900">{M.RUNNING}</span>
        </div>
      )}

      {test && (
        <div className="flex flex-col gap-2" data-testid="roleplay-test-result">
          <div className="flex flex-row flex-wrap gap-6 text-sm">
            <span>
              {M.GOOD}:{" "}
              <strong className={passed(test.good) ? "text-green-700" : undefined}>
                {score(test.good)}
              </strong>
            </span>
            <span>
              {M.POOR}:{" "}
              <strong className={passed(test.poor) ? "text-red-700" : undefined}>
                {score(test.poor)}
              </strong>
            </span>
            <span className="text-typography-600">
              {test.passScore != null ? `${M.PASS_MARK}: ${test.passScore}` : M.NO_PASS_MARK}
            </span>
          </div>
          {!running && (
            <p
              className={`text-sm ${test.verdict === "works" ? "text-green-700" : "text-amber-700"}`}
              data-testid="roleplay-test-verdict"
            >
              {M.VERDICT[test.verdict]}
            </p>
          )}
          <span className="text-xs text-typography-600">
            {M.LAST_TESTED}: {formatDate(test.startedAt)}
          </span>
        </div>
      )}
    </div>
  );
};
