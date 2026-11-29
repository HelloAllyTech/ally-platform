import React from "react";

import { useGetChatbotDocumentsQuery } from "@api";
import { Button } from "@components/v2";

import { WS } from "./copy";
import { Help } from "./RegistryField";

const S = WS.strip;

export interface Essential {
  id: string;
  label: string;
  done: boolean;
}

export interface StripChip {
  id: string;
  label: string;
  field: string | null;
}

/**
 * The slim form strip (book plan P6, story F1): while the form is closed, a narrow column at the
 * edge with essentials progress, the to-do count, the "Before you go live" steps and "Open form".
 * A change the copilot makes while the form is closed shows as a chip here ("Greeting updated");
 * a chip opens the form at that field.
 */
export const FormStrip: React.FC<{
  essentials: Essential[];
  todoCount: number;
  goLiveSteps: { item: string; label: string }[];
  live: boolean;
  chips: StripChip[];
  onOpenForm: (field?: string | null) => void;
}> = ({ essentials, todoCount, goLiveSteps, live, chips, onOpenForm }) => {
  const done = essentials.filter(e => e.done).length;
  return (
    <aside className="ally-ws__stripbox" aria-label={S.label} data-testid="form-strip">
      <p className="ally-ws__strip-line">
        <span>{S.essentials(done, essentials.length)}</span>
        <Help text={S.essentialsHint} />
      </p>
      <ul className="ally-ws__strip-list">
        {essentials.map(e => (
          <li key={e.id} className="ally-small">
            <span aria-hidden="true">{e.done ? "✓ " : "○ "}</span>
            {e.label}
            <span className="ally-sr-only">{e.done ? " ✓" : ""}</span>
          </li>
        ))}
      </ul>
      {todoCount > 0 && <p className="ally-small">{S.todo(todoCount)}</p>}

      {!live && (
        <div className="ally-ws__strip-golive">
          <p className="ally-small ally-ws__strip-heading">
            {goLiveSteps.length ? S.goLive(goLiveSteps.length) : S.goLiveDone}
          </p>
          <ul className="ally-ws__strip-list">
            {goLiveSteps.map(step => (
              <li key={step.item}>
                <button
                  type="button"
                  className="ally-link ally-small"
                  aria-label={S.openStep(step.label)}
                  onClick={() => onOpenForm("goLive")}
                >
                  {step.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {chips.length > 0 && (
        <ul className="ally-ws__chips" aria-label={S.chipsLabel}>
          {chips.map(chip => (
            <li key={chip.id}>
              <button
                type="button"
                className="ally-chip ally-chip--outline"
                onClick={() => onOpenForm(chip.field)}
              >
                {chip.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      <Button variant="primary" onClick={() => onOpenForm()} data-testid="open-form">
        {S.openForm}
      </Button>
    </aside>
  );
};

/**
 * The "Working" indicator in the workspace header (stories K1, K3): while a document is being
 * read, its plain step name; nothing when nothing is running. The chaptering steps arrive with
 * the knowledge book (P2, P3), which can swap the step names here.
 */
export const WorkingIndicator: React.FC<{ chatbotId: string }> = ({ chatbotId }) => {
  const docs = useGetChatbotDocumentsQuery(chatbotId, { pollingInterval: 15_000 });
  const running = (docs.data ?? []).filter(
    d => !d.archived && d.status !== "indexed" && d.status !== "failed" && d.status !== "ready",
  );
  return (
    <p className="ally-small ally-ws__working" role="status" aria-live="polite">
      {running.length > 0 && (
        <>
          <span className="ally-ws__working-dot" aria-hidden="true" />
          <span className="ally-sr-only">{WS.working.label}: </span>
          {WS.working.reading(running[0].title)}
          {running.length > 1 ? WS.working.more(running.length - 1) : ""}
          <Help text={WS.working.leave} />
        </>
      )}
    </p>
  );
};
