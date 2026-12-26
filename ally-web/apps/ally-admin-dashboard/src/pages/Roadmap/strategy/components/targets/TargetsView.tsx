import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import { Button, Dialog, Skeleton } from "@ally-ui-mono/design-system";
import { useGetStrategyTargetsSummaryQuery, useRemoveStrategyTargetsMutation } from "@api";
import { getErrorMessage } from "@utils";

import { TargetsFocus } from "./TargetsFocus";
import { TargetsResearch } from "./TargetsResearch";
import { TargetsSummaryPanel } from "./TargetsSummaryPanel";
import { TargetsTable } from "./TargetsTable";
import { TargetsUpload } from "./TargetsUpload";
import { copy } from "../../copy";
import { TARGETS_POLL_MS } from "../../targets";

const t = copy.targets;

/**
 * Roadmap → Strategy → Targets (chunk 12, api.md "Target organisations"): the owner's list of
 * organisations Ally wants as clients. Upload a CSV, see the segments the agent sorted it into, pick
 * the segment to research first and read each organisation's fit. The summary is polled every 30 s
 * while a target run is active; the `/strategy-agent` socket refetches it on `state.updated` too.
 */
export const TargetsView: React.FC = () => {
  const [polling, setPolling] = useState(false);
  const {
    data: summary,
    isLoading,
    isError,
    refetch,
  } = useGetStrategyTargetsSummaryQuery(undefined, {
    pollingInterval: polling ? TARGETS_POLL_MS : 0,
    skipPollingIfUnfocused: true,
  });
  const [remove, { isLoading: removing }] = useRemoveStrategyTargetsMutation();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setPolling(Boolean(summary?.activeRun));
  }, [summary?.activeRun]);

  if (isLoading || (!summary && !isError)) {
    return (
      <div aria-busy="true" aria-label={t.loading}>
        <Skeleton lines={6} />
      </div>
    );
  }
  if (isError || !summary) {
    return (
      <div className="flex flex-col items-start gap-3" role="alert">
        <p className="m-0 text-sm text-typography-900">{t.summaryFailed}</p>
        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
          {t.retry}
        </Button>
      </div>
    );
  }

  const header = (
    <header className="flex flex-col gap-1">
      <h3 className="m-0 text-lg font-semibold text-typography-900">{t.heading}</h3>
      <p className="m-0 max-w-3xl text-sm text-typography-700">{t.intro}</p>
    </header>
  );

  if (summary.total === 0) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <section
          aria-labelledby="strategy-targets-empty"
          className="flex max-w-2xl flex-col gap-3 rounded border border-dashed border-neutral-300 p-5"
        >
          <h4
            id="strategy-targets-empty"
            className="m-0 text-base font-semibold text-typography-900"
          >
            {t.emptyTitle}
          </h4>
          <p className="m-0 text-sm text-typography-800">{t.emptyBody}</p>
          <p className="m-0 text-sm text-typography-700">{t.emptyColumns}</p>
          <TargetsUpload primary />
        </section>
      </div>
    );
  }

  const removeList = async () => {
    try {
      await remove().unwrap();
      toast.success(t.removed);
      setConfirming(false);
    } catch (error) {
      toast.error(getErrorMessage(error, t.removeFailed));
    }
  };

  return (
    <div className="flex flex-col gap-8">
      {header}
      <TargetsSummaryPanel summary={summary} />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <TargetsFocus summary={summary} />
        <TargetsResearch summary={summary} />
      </div>
      <TargetsTable showContacts={summary.canSeeContacts} hasFocus={Boolean(summary.focus)} />
      <div className="flex flex-wrap items-start justify-between gap-4 border-t border-border-light pt-4">
        <TargetsUpload />
        <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
          {t.remove}
        </Button>
      </div>
      {confirming && (
        <Dialog
          open
          size="sm"
          title={t.removeTitle}
          onOpenChange={open => {
            if (!open) setConfirming(false);
          }}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                {t.cancel}
              </Button>
              <Button variant="danger" disabled={removing} onClick={() => void removeList()}>
                {t.remove}
              </Button>
            </>
          }
        >
          <p className="text-sm text-typography-800">{t.removeBody(summary.total)}</p>
        </Dialog>
      )}
    </div>
  );
};
