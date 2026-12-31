import React, { useState } from "react";

import { Button, Card, Field, PrimaryAction, Textarea } from "@ally-ui-mono/design-system";

export interface GapCardLabels {
  prompt: string;
  said: string;
  answer: string;
  placeholder: string;
  add: string;
  notOffered: string;
  counter: string;
}

/**
 * One question the assistant couldn't answer (DESIGN.md §4 GapCard): the question, what it said,
 * an answer box, "Add answer" and "We don't offer this", and a "1 of 2" counter. `onAdd` and
 * `onNotOffered` resolve false when the change was refused, which keeps the card.
 */
export const GapCard: React.FC<{
  said: string;
  labels: GapCardLabels;
  busy?: boolean;
  onAdd: (text: string) => Promise<boolean>;
  onNotOffered: () => Promise<boolean>;
}> = ({ said, labels, busy = false, onAdd, onNotOffered }) => {
  const [value, setValue] = useState("");
  return (
    <Card data-testid="gap-card">
      <div className="ally-gap">
        <div className="ally-gap__top">
          <p className="ally-gap__prompt">{labels.prompt}</p>
          <span className="ally-gap__counter">{labels.counter}</span>
        </div>
        <p className="ds-type-label text-ds-muted">{labels.said}</p>
        <p className="ally-gap__said ds-type-body">{said}</p>
        <form
          onSubmit={async event => {
            event.preventDefault();
            if (value.trim() && (await onAdd(value.trim()))) setValue("");
          }}
        >
          <Field label={labels.answer}>
            <Textarea
              placeholder={labels.placeholder}
              value={value}
              onChange={event => setValue(event.target.value)}
            />
          </Field>
          <div className="ally-btn-row">
            <PrimaryAction type="submit" disabled={!value.trim() || busy}>
              {labels.add}
            </PrimaryAction>
            <Button variant="ghost" disabled={busy} onClick={() => void onNotOffered()}>
              {labels.notOffered}
            </Button>
          </div>
        </form>
      </div>
    </Card>
  );
};
