import React, { useState } from "react";

import { Tag } from "@components/design-system-v2/adapters/Controls";
import type { StrategyQuestionInsight } from "@types";

import { copy } from "../copy";
import { EvidenceChip } from "./EvidenceChip";

const t = copy.questions.insight;

export interface QuestionInsightProps {
  /** Ties the disclosure to its card, so ids stay unique on a page of ten cards. */
  idPrefix: string;
  insight: StrategyQuestionInsight;
  onOpenEvidence: (id: string) => void;
  disabled?: boolean;
}

/**
 * What the owner can learn from a card: every question is also a chance to learn something about
 * AI, technology, product, UX, strategy, a principle, Ally, its users or its market. The takeaway
 * is always shown; the detail and its sources open on request, so the card stays quick to answer.
 * An insight with no sources says so: it is general knowledge, not Ally's own data.
 */
export const QuestionInsight: React.FC<QuestionInsightProps> = ({
  idPrefix,
  insight,
  onOpenEvidence,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const detailId = `${idPrefix}-insight`;
  const headingId = `${idPrefix}-insight-heading`;
  const kind = t.kind[insight.kind] ?? null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-1 rounded border border-border-light bg-neutral-50 p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span id={headingId} className="text-sm font-semibold text-typography-900">
          {t.heading}
        </span>
        {kind && (
          <Tag type="teal" size="sm">
            {kind}
          </Tag>
        )}
        {insight.concept && <span className="text-xs text-typography-600">{insight.concept}</span>}
      </div>
      <p className="m-0 text-sm text-typography-900">{insight.takeaway}</p>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailId}
        onClick={() => setOpen(o => !o)}
        className="self-start cursor-pointer text-sm text-primary-700 underline hover:text-primary-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
      >
        {open ? t.less : t.more}
      </button>
      {open && (
        <div id={detailId} className="flex flex-col gap-2">
          {insight.detail && <p className="m-0 text-sm text-typography-800">{insight.detail}</p>}
          {insight.evidence.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1 text-sm text-typography-700">
              <span className="font-semibold">{t.sources}:</span>
              {insight.evidence.map(ev => (
                <EvidenceChip
                  key={ev.id}
                  id={ev.id}
                  label={ev.label}
                  onOpen={onOpenEvidence}
                  disabled={disabled}
                />
              ))}
            </div>
          ) : (
            <p className="m-0 text-xs text-typography-600">{t.general}</p>
          )}
        </div>
      )}
    </section>
  );
};
