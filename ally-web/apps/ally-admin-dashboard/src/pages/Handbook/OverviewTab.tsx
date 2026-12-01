import React from "react";

import { Button, SkeletonText, Tooltip } from "@ally-ui-mono/ui-shared";
import { TooltipIcon } from "@assets";
import { en } from "@constants";

import { DropZone } from "./DropZone";
import { needAttention, overviewView } from "./handbookStatus";
import { LoadFailed } from "./LoadFailed";
import { StepStrip } from "./StepStrip";

import type { HandbookTabContext } from "./handbookTabs";

/**
 * Overview: where the handbook stands and the ONE next thing to do (plans/book-ai §10.2).
 *
 * This release reaches five states: empty (the first visit teaches the whole flow), reading,
 * documents ready, up to date, and a client-only "none could be read". The two "ready" states say
 * how many documents are ready and show no button, because updating the handbook is not built yet;
 * a button that did nothing would be worse than none.
 */
export const OverviewTab: React.FC<HandbookTabContext> = ({ overview, onChooseFiles, goToTab }) => {
  const copy = en.handbook.overview;

  if (overview.isLoading) {
    return <SkeletonText paragraph lineCount={4} data-testid="handbook-overview-loading" />;
  }
  if (overview.isError || !overview.data) return <LoadFailed onRetry={overview.refetch} />;

  const data = overview.data;
  const view = overviewView(data);
  const attention = needAttention(data);
  const visibility =
    data.visibility === "live" ? en.handbook.visibility.live : en.handbook.visibility.hidden;

  let headline: string;
  let body: string;
  let action: React.ReactNode = null;
  let step: 1 | 2 | 3 = 3;

  switch (view) {
    case "empty":
      headline = copy.emptyHeadline;
      body = copy.emptyBody;
      step = 1;
      break;
    case "reading":
      headline = copy.readingHeadline(data.documents - data.reading, data.documents);
      body = copy.readingBody;
      step = 2;
      break;
    case "ready_first":
    case "pending":
      headline = copy.readyHeadline(view === "pending" ? data.pending : data.ready);
      body = copy.readyBody;
      break;
    case "none_ready":
      headline = copy.noneReadableHeadline;
      body = copy.noneReadableBody;
      step = 1;
      action = (
        <Button kind="primary" onClick={() => goToTab("documents")}>
          {copy.seeDocuments}
        </Button>
      );
      break;
    default:
      headline = copy.upToDateHeadline;
      body = copy.upToDateBody;
      action = (
        <Button kind="primary" onClick={onChooseFiles}>
          {copy.addDocuments}
        </Button>
      );
  }

  return (
    <div className="flex flex-col gap-6" data-testid="handbook-overview" data-view={view}>
      <p className="text-sm text-typography-600" data-testid="handbook-status-line">
        {copy.statusLine(visibility, data.documents, data.keyPoints)}
      </p>

      <StepStrip current={step} compact={view !== "empty"} />

      <div className="flex flex-col items-start gap-2">
        <h2 className="text-2xl text-typography-900" data-testid="handbook-headline">
          {headline}
        </h2>
        <p className="max-w-[70ch] text-sm text-typography-700">{body}</p>
        {action}
      </div>

      {view === "empty" && <DropZone onChoose={onChooseFiles} />}

      {view !== "empty" && (
        <dl className="grid grid-cols-2 gap-4 border-t border-neutral-200 pt-4 md:grid-cols-4">
          <Counter label={copy.counters.documents} value={data.documents} />
          <Counter label={copy.counters.keyPoints} value={data.keyPoints} tip={copy.keyPointsTip} />
          <Counter label={copy.counters.ready} value={data.ready} />
          <Counter label={copy.counters.needAttention} value={attention} />
        </dl>
      )}

      {attention > 0 && (
        <section
          className="flex flex-col items-start gap-2 border border-neutral-300 bg-neutral-50 p-4"
          aria-label={copy.attentionHeading}
          data-testid="handbook-attention"
        >
          <h3 className="text-base text-typography-900">{copy.attentionHeading}</h3>
          <p className="text-sm text-typography-700">{copy.attentionBody(attention)}</p>
          <Button kind="tertiary" size="sm" onClick={() => goToTab("documents")}>
            {copy.seeDocuments}
          </Button>
        </section>
      )}
    </div>
  );
};

const Counter: React.FC<{ label: string; value: number; tip?: string }> = ({
  label,
  value,
  tip,
}) => (
  <div className="flex flex-col gap-1">
    <dt className="flex h-5 items-center gap-1 text-xs text-typography-600">
      {label}
      {tip && (
        <Tooltip label={tip} align="top">
          <button
            type="button"
            className="inline-flex cursor-pointer items-center"
            aria-label={label}
          >
            <TooltipIcon />
          </button>
        </Tooltip>
      )}
    </dt>
    <dd className="text-2xl text-typography-900">{value.toLocaleString("en-US")}</dd>
  </div>
);
