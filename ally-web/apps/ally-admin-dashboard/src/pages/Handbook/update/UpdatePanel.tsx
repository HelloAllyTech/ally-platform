import React, { useCallback, useEffect, useRef, useState } from "react";

import {
  usePreviewHandbookUpdateMutation,
  useStartHandbookUpdateMutation,
  type HandbookPreview,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { InlineLoading } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

import { capProblem, usdRange } from "../handbookRun";
import { SpendingLimitField } from "./SpendingLimitField";

/** The parts of an RTK Query error this panel reads: the HTTP status and the server's code. */
export const errorFacts = (error: unknown): { status: number | null; code: string | null } => {
  const e = error as { status?: unknown; data?: { code?: unknown } } | null;
  return {
    status: typeof e?.status === "number" ? e.status : null,
    code: typeof e?.data?.code === "string" ? e.data.code : null,
  };
};

type Problem = "failed" | "noKeyPoints" | "stale" | "startFailed" | null;

interface UpdatePanelProps {
  slug: string;
  /** Closes the panel; nothing was spent. */
  onClose: () => void;
  /**
   * The update started (`false`), or one was already running (`true`, perhaps someone else's): the
   * Overview takes over from here and shows its progress.
   */
  onStarted: (alreadyRunning: boolean) => void;
}

/**
 * Preview → confirm (PLAN §10.4 steps 1–2), as one panel on the Overview.
 *
 * Opening it asks for a preview, which is free: what would change, chapter by chapter, with a
 * one-line reason, and an estimate. Below that sits the one decision that spends money: a spending
 * limit (default: the server's suggestion) and **Update handbook**. Cancel leaves everything as it
 * was. A second update already running, or a preview made stale by one, is said calmly.
 */
export const UpdatePanel: React.FC<UpdatePanelProps> = ({ slug, onClose, onStarted }) => {
  const copy = en.handbook.preview;
  const [preview, setPreview] = useState<HandbookPreview | null>(null);
  const [problem, setProblem] = useState<Problem>(null);
  const [cap, setCap] = useState<number | null>(null);
  const [askPreview, previewState] = usePreviewHandbookUpdateMutation();
  const [start, startState] = useStartHandbookUpdateMutation();
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const load = useCallback(() => {
    setProblem(null);
    setPreview(null);
    askPreview(slug)
      .unwrap()
      .then(result => {
        if (!alive.current) return;
        setPreview(result);
        setCap(result.suggestedCapUsd);
      })
      .catch(error => {
        if (!alive.current) return;
        const { status, code } = errorFacts(error);
        if (status === 409 && code === "run_in_progress") onStarted(true);
        else if (status === 400) setProblem("noKeyPoints");
        else setProblem("failed");
      });
  }, [askPreview, slug, onStarted]);

  useEffect(() => {
    load();
    // Once per opening: a new preview cancels the old one on the server.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirm = () => {
    if (!preview || cap === null || capProblem(cap)) return;
    setProblem(null);
    start({ slug, runId: preview.runId, capUsd: cap })
      .unwrap()
      .then(() => alive.current && onStarted(false))
      .catch(error => {
        if (!alive.current) return;
        const { status, code } = errorFacts(error);
        if (status === 409 && code === "run_in_progress") onStarted(true);
        else if (status === 409) setProblem("stale");
        else setProblem("startFailed");
      });
  };

  const message = problem ? copy[problem] : null;

  return (
    <section
      className="flex w-full flex-col gap-5 border border-neutral-300 bg-white p-5"
      aria-label={preview?.firstGeneration ? copy.firstHeading : copy.updateHeading}
      data-testid="handbook-update-panel"
    >
      {previewState.isLoading && !preview && (
        <InlineLoading description={copy.working} data-testid="handbook-preview-loading" />
      )}

      {message && (
        <div
          role="alert"
          className="flex flex-col items-start gap-2"
          data-testid="handbook-update-problem"
        >
          <p className="text-sm text-typography-900">{message}</p>
          {(problem === "failed" || problem === "stale") && (
            <Button kind="tertiary" size="sm" onClick={load}>
              {problem === "stale" ? copy.previewAgain : en.handbook.overview.tryAgain}
            </Button>
          )}
        </div>
      )}

      {preview && <PreviewBody preview={preview} />}

      {preview && <Confirm preview={preview} cap={cap} setCap={setCap} />}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button kind="tertiary" onClick={onClose}>
          {preview && hasWork(preview) ? copy.cancel : copy.close}
        </Button>
        {preview && hasWork(preview) && (
          <Button
            kind="primary"
            disabled={startState.isLoading || cap === null || Boolean(capProblem(cap))}
            onClick={confirm}
            data-testid="handbook-update-confirm"
          >
            {preview.firstGeneration ? copy.confirmFirst : copy.confirm}
          </Button>
        )}
      </div>
    </section>
  );
};

/** Whether starting would write anything (and so cost anything). */
const hasWork = (preview: HandbookPreview) =>
  preview.estimate.chapters > 0 || (preview.firstGeneration && preview.added.length > 0);

const PreviewBody: React.FC<{ preview: HandbookPreview }> = ({ preview }) => {
  const copy = en.handbook.preview;

  if (preview.firstGeneration) {
    return (
      <div className="flex flex-col gap-3" data-testid="handbook-preview-first">
        <h3 className="text-lg text-typography-900">{copy.firstHeading}</h3>
        <p className="text-sm text-typography-800">
          {copy.firstSummary(preview.added.length, preview.estimate.chapters)}
        </p>
        <ul className="flex flex-col gap-1">
          {preview.added.map((section, i) => (
            <li key={`${section.title}-${i}`} className="flex flex-wrap gap-x-2 text-sm">
              <span className="text-typography-900">{section.title}</span>
              <span className="text-typography-600">{section.reason}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-typography-600">{copy.firstNote}</p>
      </div>
    );
  }

  const { changed, added, merged, removed } = preview;
  if (!hasWork(preview) && added.length === 0 && removed.length === 0) {
    return (
      <p className="text-sm text-typography-800" data-testid="handbook-preview-nothing">
        {copy.nothing}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4" data-testid="handbook-preview-update">
      <h3 className="text-lg text-typography-900">{copy.updateHeading}</h3>
      <p className="text-sm text-typography-900" data-testid="handbook-preview-summary">
        {copy.updateSummary(changed.length, added.length, merged.length, removed.length)}
      </p>
      <Group heading={copy.changedHeading} items={changed.map(c => [c.title, c.reason])} />
      <Group heading={copy.addedHeading} items={added.map(a => [a.title, a.reason])} />
      <Group
        heading={copy.mergedHeading}
        items={merged.map(m => [m.title, copy.mergedInto(m.into)])}
      />
      <Group heading={copy.removedHeading} items={removed.map(r => [r.title, ""])} />
      {(added.length > 0 || removed.length > 0 || merged.length > 0) && (
        <p className="text-xs text-typography-600">{copy.notYetNote}</p>
      )}
    </div>
  );
};

const Group: React.FC<{ heading: string; items: [string, string][] }> = ({ heading, items }) =>
  items.length === 0 ? null : (
    <div className="flex flex-col gap-1">
      <h4 className="text-sm text-typography-700">
        {heading} ({items.length})
      </h4>
      <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
        {items.map(([title, reason], i) => (
          <li key={`${title}-${i}`} className="flex flex-wrap gap-x-2 text-sm">
            <span className="text-typography-900">{title}</span>
            {reason && <span className="text-typography-600">{reason}</span>}
          </li>
        ))}
      </ul>
    </div>
  );

const Confirm: React.FC<{
  preview: HandbookPreview;
  cap: number | null;
  setCap: (n: number | null) => void;
}> = ({ preview, cap, setCap }) => {
  const copy = en.handbook.preview;
  if (!hasWork(preview)) return null;
  const problem = capProblem(cap);
  const below = !problem && cap !== null && cap < preview.estimate.highUsd;
  return (
    <div
      className="flex flex-col gap-3 border-t border-neutral-200 pt-4"
      data-testid="handbook-confirm"
    >
      <p className="text-xs text-typography-600">{copy.free}</p>
      <p className="text-sm text-typography-900" data-testid="handbook-estimate">
        {copy.estimate}{" "}
        <strong>{usdRange(preview.estimate.lowUsd, preview.estimate.highUsd)}</strong>{" "}
        <span className="text-typography-600">{copy.estimateFor(preview.estimate.chapters)}</span>
      </p>
      <SpendingLimitField
        id="handbook-update-limit"
        label={en.handbook.limit.label}
        value={cap}
        onChange={setCap}
        problem={problem}
        helper={below ? copy.belowEstimate : undefined}
      />
    </div>
  );
};
