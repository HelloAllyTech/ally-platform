import React, { useState } from "react";

import { Button, PrimaryAction, Textarea } from "@ally-ui-mono/design-system";
import { SourceChip } from "@components/good-bots";

export interface LearnedCardLabels {
  edit: string;
  remove: string;
  viewSource: string;
  save: string;
  cancel: string;
}

/**
 * One learned fact (DESIGN.md §4): the text, its SourceChip, and Edit (inline input) and Remove.
 * `onSave` and `onRemove` resolve false when the change was refused, which keeps the editor open.
 */
export const LearnedCard: React.FC<{
  text: string;
  source: { label: string; href?: string | null };
  labels: LearnedCardLabels;
  busy?: boolean;
  index?: number;
  onSave: (text: string) => Promise<boolean>;
  onRemove: () => void;
}> = ({ text, source, labels, busy = false, index = 0, onSave, onRemove }) => {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(text);
  return (
    <li className="ally-learned ally-rise" style={{ ["--ally-i" as string]: Math.min(index, 8) }}>
      {editing ? (
        <form
          onSubmit={async event => {
            event.preventDefault();
            if (value.trim() && (await onSave(value.trim()))) setEditing(false);
          }}
        >
          <Textarea
            aria-label={labels.edit}
            value={value}
            autoFocus
            onChange={event => setValue(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Escape") setEditing(false);
            }}
          />
          <div className="ally-btn-row">
            <PrimaryAction type="submit" disabled={!value.trim() || busy}>
              {labels.save}
            </PrimaryAction>
            <Button variant="secondary" onClick={() => setEditing(false)}>
              {labels.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <p className="ally-learned__text ds-type-body">{text}</p>
      )}
      <div className="ally-learned__meta ds-type-body-compact">
        <SourceChip label={source.label} />
        {!editing && (
          <>
            {source.href && (
              <a className="ally-link" href={source.href} target="_blank" rel="noreferrer">
                {labels.viewSource}
              </a>
            )}
            <Button
              variant="link"
              disabled={busy}
              onClick={() => {
                setValue(text);
                setEditing(true);
              }}
            >
              {labels.edit}
            </Button>
            <Button variant="link" disabled={busy} onClick={onRemove}>
              {labels.remove}
            </Button>
          </>
        )}
      </div>
    </li>
  );
};
