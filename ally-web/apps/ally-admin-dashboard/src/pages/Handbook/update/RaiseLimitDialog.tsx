import React, { useEffect, useState } from "react";

import { useResumeHandbookUpdateMutation, type HandbookRun } from "@api";
import { en } from "@constants";

import { ConfirmDialog } from "../ConfirmDialog";
import { capProblem, suggestRaise, usd } from "../handbookRun";
import { SpendingLimitField } from "./SpendingLimitField";

interface RaiseLimitDialogProps {
  slug: string;
  /** The stopped update, or null when closed. */
  run: HandbookRun | null;
  onClose: () => void;
}

/**
 * "Raise limit and continue" (PLAN §10.2, §10.8): what was spent and what is kept, a new limit that
 * must be above what's spent, and Continue. The update picks up from the last finished chapter.
 */
export const RaiseLimitDialog: React.FC<RaiseLimitDialogProps> = ({ slug, run, onClose }) => {
  const copy = en.handbook.raise;
  const [cap, setCap] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [resume, state] = useResumeHandbookUpdateMutation();

  useEffect(() => {
    if (run) setCap(suggestRaise(run));
    setFailed(false);
  }, [run]);

  const problem = run ? capProblem(cap, run.spentUsd) : null;

  return (
    <ConfirmDialog
      open={run !== null}
      title={copy.title}
      confirmLabel={copy.confirm}
      cancelLabel={copy.cancel}
      isWorking={state.isLoading || Boolean(problem)}
      failure={failed ? copy.failed : null}
      onClose={onClose}
      onConfirm={() => {
        if (!run || cap === null || problem) return;
        setFailed(false);
        resume({ slug, id: run.id, capUsd: cap })
          .unwrap()
          .then(onClose)
          .catch(() => setFailed(true));
      }}
      testId="handbook-raise-dialog"
    >
      {run && (
        <>
          <p>
            {copy.body(
              usd(run.spentUsd),
              run.progress?.done ?? run.keptChapters,
              run.progress?.total ?? 0,
            )}
          </p>
          <SpendingLimitField
            id="handbook-raise-limit"
            label={copy.label}
            value={cap}
            onChange={setCap}
            problem={problem}
          />
        </>
      )}
    </ConfirmDialog>
  );
};
