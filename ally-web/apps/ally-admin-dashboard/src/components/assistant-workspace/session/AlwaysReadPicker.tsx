import React, { useEffect, useState } from "react";

import { useGetChatbotDocumentsQuery } from "@api";
import { Input } from "@components/v2";
import type { AssistantConfigField } from "@types";

import { SESSION_COPY } from "./copy";
import { WS } from "../copy";

import type { SaveOutcome } from "../RegistryField";

const S = SESSION_COPY.alwaysRead;
export const ALWAYS_READ_MAX = 3;

const idsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

/**
 * SS1 S11: which of the assistant's documents are read with every answer (up to 3), as ticks by
 * title instead of a list of ids. Saves on each tick, through the same registry as every setting.
 */
export const AlwaysReadPicker: React.FC<{
  chatbotId: string;
  field: AssistantConfigField;
  disabledReason: string | null;
  save: (value: unknown, version: string) => Promise<SaveOutcome>;
}> = ({ chatbotId, field, disabledReason, save }) => {
  const { data: documents = [] } = useGetChatbotDocumentsQuery(chatbotId);
  const [chosen, setChosen] = useState<string[]>(() => idsOf(field.value));
  const [base, setBase] = useState(field.version);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | { error: string }>("idle");
  const disabled = Boolean(disabledReason) || status === "saving";

  useEffect(() => {
    setChosen(idsOf(field.value));
    setBase(field.version);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.version]);

  const shown = documents.filter(d => !d.archived || chosen.includes(d.id));
  const full = chosen.length >= ALWAYS_READ_MAX;

  const toggle = async (id: string, on: boolean) => {
    const next = on ? [...chosen, id] : chosen.filter(x => x !== id);
    const before = chosen;
    setChosen(next);
    setStatus("saving");
    const outcome = await save(next.length ? next : null, base);
    if (outcome.status === "saved") {
      setBase(outcome.version);
      setStatus("saved");
      return;
    }
    setChosen(before);
    if (outcome.status === "stale") {
      setChosen(idsOf(outcome.value));
      setBase(outcome.version);
      setStatus("idle");
    } else {
      setStatus({ error: outcome.status === "refused" ? outcome.message : WS.form.failed });
    }
  };

  return (
    <div className="ally-ws__field" data-field={field.name} data-testid={`ws-field-${field.name}`}>
      <fieldset className="ally-ws__session-row">
        <legend className="ally-label">{field.label}</legend>
        <p className="ally-small ally-ws__hint">{S.hint}</p>
        {!shown.length && <p className="ally-small">{S.none}</p>}
        {shown.map(document => {
          const on = chosen.includes(document.id);
          return (
            <label key={document.id} className="ally-small ally-ws__inline">
              <Input
                type="checkbox"
                checked={on}
                disabled={disabled || (!on && full)}
                onChange={event => void toggle(document.id, event.target.checked)}
              />{" "}
              {document.title}
            </label>
          );
        })}
        {full && !disabledReason && <p className="ally-small ally-ws__hint">{S.max}</p>}
      </fieldset>
      {disabledReason && <p className="ally-small ally-ws__hint">{disabledReason}</p>}
      <p className="ally-small ally-ws__status" aria-live="polite">
        {status === "saved" ? S.saved : ""}
      </p>
      {typeof status === "object" && (
        <p className="ally-error ally-small" role="alert">
          {status.error}
        </p>
      )}
    </div>
  );
};
