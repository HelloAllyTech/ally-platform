import React, { useState } from "react";

import { Button as DsButton, ToggleChip } from "@ally-ui-mono/design-system";

import { IV } from "./copy";

/**
 * Starting an assistant (book plan P5, stories A1, A2): exactly two choices, equal in weight.
 * "Start from a template" opens the template catalogue (the caller draws it); "Start from scratch"
 * opens the interview at once. No third door: the form is reached only through them, or through
 * the interview's emergency exit (A4). Only shown where the saved copilot is on.
 */
/** A ready answer on the opening question: the library chip's look, with a test id. */
const OpenChip: React.FC<{
  onPick: () => void;
  disabled?: boolean;
  testId: string;
  children: React.ReactNode;
}> = ({ onPick, disabled, testId, children }) => (
  <ToggleChip disabled={disabled} onClick={onPick} data-testid={testId}>
    {children}
  </ToggleChip>
);

export const BookStart: React.FC<{
  busy: boolean;
  problem: string | null;
  onScratch: () => void;
  /** The template catalogue, with a way back to the two choices. */
  renderTemplates: (back: () => void) => React.ReactNode;
  /** Open on the templates: a template picked on the landing page before signing in. */
  initialView?: "template";
  /** Set up with forms: the form pane, which does everything, so nothing waits on the copilot. */
  onForms?: () => void;
  /** The templates offered as chips in the Copilot's first question, most used first. */
  templates?: { id: string; name: string }[];
  /** A template chip tapped: applied at once, its questions then asked one at a time. */
  onPickTemplate?: (templateId: string) => void;
}> = ({
  busy,
  problem,
  onScratch,
  renderTemplates,
  initialView,
  onForms,
  templates,
  onPickTemplate,
}) => {
  const [view, setView] = useState<"choose" | "template">(initialView ?? "choose");
  if (view === "template") {
    return <>{renderTemplates(() => setView("choose"))}</>;
  }
  // Build in minutes (25 Dec): a new bot opens straight in the builder. The Copilot asks what to
  // make, with the most used templates as chips; a tap applies one at once.
  if (templates?.length && onPickTemplate) {
    return (
      <section
        data-look="good-bots"
        className="ally-v2 ally-gb ally-iv-open"
        data-testid="book-start"
        aria-labelledby="book-start-h"
      >
        <div className="ally-iv-open__pane ally-iv-open__pane--preview" aria-hidden="true">
          <p className="ally-iv-open__head">
            <strong>{IV.open.preview}</strong>{" "}
            <span className="ds-type-body-compact text-ds-muted">{IV.open.previewSub}</span>
          </p>
          <p className="ds-type-body-compact text-ds-muted ally-iv-open__empty">
            {IV.open.previewEmpty}
          </p>
        </div>
        <div className="ally-iv-open__pane">
          <p className="ally-iv-open__head">
            <strong>{IV.open.copilot}</strong>{" "}
            <span className="ds-type-body-compact text-ds-muted">{IV.open.copilotSub}</span>
          </p>
          <div className="ally-iv-open__card">
            <h2 id="book-start-h" className="ally-iv-open__ask">
              {IV.open.ask}
            </h2>
            <p className="ds-type-body-compact text-ds-muted">
              {busy ? IV.start.starting : IV.open.hint}
            </p>
            <div
              className="ally-iv__chips ally-iv-open__chips"
              role="group"
              aria-labelledby="book-start-h"
            >
              {templates.slice(0, 6).map(t => (
                <OpenChip
                  key={t.id}
                  disabled={busy}
                  onPick={() => onPickTemplate(t.id)}
                  testId={`book-start-pick-${t.id}`}
                >
                  {t.name}
                </OpenChip>
              ))}
              <OpenChip
                disabled={busy}
                onPick={() => setView("template")}
                testId="book-start-template"
              >
                {IV.open.all}
              </OpenChip>
              <OpenChip disabled={busy} onPick={onScratch} testId="book-start-scratch">
                {IV.open.blank}
              </OpenChip>
            </div>
            {onForms && (
              <DsButton
                variant="ghost"
                disabled={busy}
                onClick={onForms}
                data-testid="book-start-forms"
              >
                {IV.open.forms}
              </DsButton>
            )}
            {problem && (
              <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
                {problem}
              </p>
            )}
          </div>
        </div>
      </section>
    );
  }
  return (
    <section
      data-look="good-bots"
      className="ally-v2 ally-gb ally-iv ally-iv--start"
      data-testid="book-start"
      aria-labelledby="book-start-h"
    >
      <h2 id="book-start-h" className="ds-type-h4">
        {IV.start.heading}
      </h2>
      <div className="ally-iv__choices">
        <DsButton
          variant="secondary"
          disabled={busy}
          onClick={() => setView("template")}
          data-testid="book-start-template"
        >
          <span className="ally-iv__choice-title">{IV.start.templateTitle}</span>
          <span className="ds-type-body-compact text-ds-muted">{IV.start.templateBody}</span>
        </DsButton>
        <DsButton
          variant="secondary"
          disabled={busy}
          onClick={onScratch}
          data-testid="book-start-scratch"
        >
          <span className="ally-iv__choice-title">
            {busy ? IV.start.starting : IV.start.scratchTitle}
          </span>
          <span className="ds-type-body-compact text-ds-muted">{IV.start.scratchBody}</span>
        </DsButton>
        {onForms && (
          <DsButton
            variant="secondary"
            disabled={busy}
            onClick={onForms}
            data-testid="book-start-forms"
          >
            <span className="ally-iv__choice-title">{IV.start.formsTitle}</span>
            <span className="ds-type-body-compact text-ds-muted">{IV.start.formsBody}</span>
          </DsButton>
        )}
      </div>
      {problem && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
};
