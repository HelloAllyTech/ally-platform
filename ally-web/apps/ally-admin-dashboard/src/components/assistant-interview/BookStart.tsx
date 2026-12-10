import React, { useState } from "react";

import { Button } from "@components/v2";

import { IV } from "./copy";

/**
 * Starting an assistant (book plan P5, stories A1, A2): exactly two choices, equal in weight.
 * "Start from a template" opens the template catalogue (the caller draws it); "Start from scratch"
 * opens the interview at once. No third door: the form is reached only through them, or through
 * the interview's emergency exit (A4). Only shown where the saved copilot is on.
 */
export const BookStart: React.FC<{
  busy: boolean;
  problem: string | null;
  onScratch: () => void;
  /** The template catalogue, with a way back to the two choices. */
  renderTemplates: (back: () => void) => React.ReactNode;
}> = ({ busy, problem, onScratch, renderTemplates }) => {
  const [view, setView] = useState<"choose" | "template">("choose");
  if (view === "template") {
    return <>{renderTemplates(() => setView("choose"))}</>;
  }
  return (
    <section
      className="ally-v2 ally-gb ally-iv ally-iv--start"
      data-testid="book-start"
      aria-labelledby="book-start-h"
    >
      <h2 id="book-start-h" className="ally-heading">
        {IV.start.heading}
      </h2>
      <div className="ally-card ally-iv__choices">
        <div className="ally-card ally-iv__choice">
          <h3 className="ally-iv__choice-title">{IV.start.templateTitle}</h3>
          <p className="ally-small">{IV.start.templateBody}</p>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => setView("template")}
            data-testid="book-start-template"
          >
            {IV.start.templateTitle}
          </Button>
        </div>
        <div className="ally-card ally-iv__choice">
          <h3 className="ally-iv__choice-title">{IV.start.scratchTitle}</h3>
          <p className="ally-small">{IV.start.scratchBody}</p>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={onScratch}
            data-testid="book-start-scratch"
          >
            {busy ? IV.start.starting : IV.start.scratchTitle}
          </Button>
        </div>
      </div>
      {problem && (
        <p className="ally-small text-support-error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
};
