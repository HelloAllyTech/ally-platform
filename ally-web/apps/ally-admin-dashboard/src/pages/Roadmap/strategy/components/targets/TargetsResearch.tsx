import React, { useState } from "react";

import { toast } from "sonner";

import { useResearchStrategyTargetsMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import type { StrategyTargetsSummary } from "@types";
import { getErrorMessage } from "@utils";

import { InfoTip } from "../../../../../components/ally-guide/InfoTip";
import { copy } from "../../copy";
import { formatUsd } from "../../format";

const t = copy.targets;

/**
 * Web research on the focus segment (api.md `research` in the summary, `POST /targets/research`):
 * this month's spend against its share of the spending limit, why it is not running when it isn't,
 * and a button to research the next batch now.
 */
export const TargetsResearch: React.FC<{ summary: StrategyTargetsSummary }> = ({ summary }) => {
  const [research, { isLoading }] = useResearchStrategyTargetsMutation();
  const [notice, setNotice] = useState<string | null>(null);
  const { research: r } = summary;
  const cap = Math.max(0, r.capUsd);
  const used = cap > 0 ? Math.min(100, Math.max(0, (r.spentUsd / cap) * 100)) : 0;
  const spendLine = t.researchSpend(formatUsd(r.spentUsd), formatUsd(cap));

  const start = async () => {
    setNotice(null);
    try {
      const result = await research().unwrap();
      if (result.queued) toast.success(t.researchQueued);
      else setNotice(t.researchNotQueued(result.reason ?? t.researchFailed));
    } catch (error) {
      setNotice(getErrorMessage(error, t.researchFailed));
    }
  };

  const disabled = isLoading || !r.available || !summary.focus || Boolean(summary.activeRun);

  return (
    <section aria-labelledby="strategy-targets-research" className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <h3
          id="strategy-targets-research"
          className="m-0 text-base font-semibold text-typography-900"
        >
          {t.research}
        </h3>
        <InfoTip label={t.researchTip} ariaLabel="About web research" />
      </div>
      {!r.available ? (
        <p className="m-0 text-sm text-typography-800">{t.researchUnavailable}</p>
      ) : (
        <>
          <p className="m-0 text-sm text-typography-800">{spendLine}</p>
          <div
            role="meter"
            aria-label={spendLine}
            aria-valuemin={0}
            aria-valuemax={cap}
            aria-valuenow={r.spentUsd}
            className="h-2 w-full max-w-xl overflow-hidden rounded bg-neutral-100"
          >
            <div className="h-full bg-primary-600" style={{ width: `${used}%` }} />
          </div>
          {summary.focus && (
            <p className="m-0 text-sm text-typography-700">
              {t.researchProgress(summary.focusResearched, summary.focusCount)}
            </p>
          )}
          {r.blockedReason && <p className="m-0 text-sm text-typography-800">{r.blockedReason}</p>}
        </>
      )}
      <div className="flex items-center gap-1">
        <Button kind="tertiary" size="sm" disabled={disabled} onClick={() => void start()}>
          {t.researchNow}
        </Button>
        <InfoTip label={t.researchNowTip} ariaLabel="About researching now" />
      </div>
      {r.available && !summary.focus && (
        <p className="m-0 text-xs text-typography-600">{t.needsFocus}</p>
      )}
      {notice && (
        <p role="status" className="m-0 text-sm text-typography-800">
          {notice}
        </p>
      )}
    </section>
  );
};
