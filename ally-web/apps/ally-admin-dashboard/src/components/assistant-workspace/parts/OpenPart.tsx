import React from "react";

import { PL1_COPY as C } from "./copy";

/**
 * PL1: the open part, one component for every part, with three named slots. The slot contract
 * (`CHUNK-PL1-NOTES.md`):
 * - `content`: today's section screen for the part, unchanged. Always shown.
 * - `aiAndCost`: MESH3's AI and cost block for the part (MESH4's "Undo to last published" sits in
 *   its header). Left out for a part with no model of its own; Safety's is the locked block.
 * - `copilot`: the Copilot, docked to the part. Left out where the layout puts it elsewhere (the
 *   phone stacks it under the part).
 * The part's id rides on the element, so the Copilot's open part, the list's selection and the
 * slots can be checked against one another.
 */
export interface OpenPartProps {
  partId: string;
  title: string;
  lede?: React.ReactNode;
  content: React.ReactNode;
  aiAndCost?: React.ReactNode;
  copilot?: React.ReactNode;
}

export const OpenPart: React.FC<OpenPartProps> = ({
  partId,
  title,
  lede,
  content,
  aiAndCost,
  copilot,
}) => (
  <section
    className="ally-part"
    aria-labelledby={`ally-part-title-${partId}`}
    data-testid="open-part"
    data-part={partId}
  >
    <header className="ally-part__head">
      <h2 id={`ally-part-title-${partId}`} className="ally-heading ally-part__title">
        {title}
      </h2>
      {lede && <div className="ally-part__lede">{lede}</div>}
    </header>
    <div className="ally-part__slot" data-slot="content" data-testid="open-part-content">
      {content}
    </div>
    {aiAndCost && (
      <section
        className="ally-part__slot ally-part__slot--ai"
        aria-label={C.open.aiAndCost}
        data-slot="ai-and-cost"
        data-testid="open-part-ai-and-cost"
      >
        {aiAndCost}
      </section>
    )}
    {copilot && (
      <div
        className="ally-part__slot ally-part__slot--copilot"
        data-slot="copilot"
        data-testid="open-part-copilot"
      >
        {copilot}
      </div>
    )}
  </section>
);
