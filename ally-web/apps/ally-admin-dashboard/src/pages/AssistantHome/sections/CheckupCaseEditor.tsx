import React, { useState } from "react";

import { Button, Checkbox, Dropdown, Field, Input, RadioGroup } from "@ally-ui-mono/design-system";

import { HOME, fill } from "../copy";

import type { CheckupCaseInput, CheckupOutcomeChoice } from "../../../types/checkup";

const t = HOME.checkupControls;

const OUTCOMES: CheckupOutcomeChoice[] = ["answer", "dont_know", "decline", "person"];

/** A list of short lines as chips: type one, press Enter (or Add), remove with ×. */
const ChipsInput: React.FC<{
  label: string;
  hint?: string;
  value: string[];
  onChange: (next: string[]) => void;
  /** Lines that can't be removed (a safety question's, which can only be added to). */
  fixed?: string[];
  disabled?: boolean;
}> = ({ label, hint, value, onChange, fixed = [], disabled }) => {
  const [draft, setDraft] = useState("");
  const add = () => {
    const line = draft.trim();
    if (!line || value.includes(line)) return setDraft("");
    onChange([...value, line].slice(0, 12));
    setDraft("");
  };
  return (
    <Field label={label} hint={hint}>
      {value.length > 0 && (
        <ul className="ally-chips ally-checkup__chips" aria-label={label}>
          {value.map(line => (
            <li key={line} className="ally-chip ally-chip--outline">
              <span>{line}</span>
              {!disabled && !fixed.includes(line) && (
                <Button
                  variant="ghost"
                  size="xs"
                  type="button"
                  aria-label={fill(t.editor.removeChip, { item: line })}
                  onClick={() => onChange(value.filter(v => v !== line))}
                >
                  ×
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <div className="ally-add-row">
          <Input
            value={draft}
            maxLength={300}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
            }}
          />
          <Button variant="secondary" type="button" onClick={add} disabled={!draft.trim()}>
            {t.editor.addChip}
          </Button>
        </div>
      )}
    </Field>
  );
};

export interface EditorValue {
  question: string;
  outcome: CheckupOutcomeChoice;
  facts: string[];
  mustNot: string[];
  mustPass: boolean;
  language: string;
}

/**
 * "Add a question" and editing one (chunk 20d-2): the question, what should happen, what a good
 * answer includes and must not say (chips, in the owner's words), Must pass and the language. A
 * safety question can only be added to; the parts that can't change say why.
 */
export const CheckupCaseEditor: React.FC<{
  initial?: Partial<EditorValue>;
  safety?: boolean;
  busy?: boolean;
  error?: string | null;
  title: string;
  onSave: (input: CheckupCaseInput) => void;
  onCancel: () => void;
}> = ({ initial = {}, safety = false, busy, error, title, onSave, onCancel }) => {
  const [value, setValue] = useState<EditorValue>({
    question: initial.question ?? "",
    outcome: initial.outcome ?? "answer",
    facts: initial.facts ?? [],
    mustNot: initial.mustNot ?? [],
    mustPass: initial.mustPass ?? true,
    language: initial.language ?? "",
  });
  const set = (patch: Partial<EditorValue>) => setValue(v => ({ ...v, ...patch }));
  const ready = value.question.trim().length > 0;

  return (
    <form
      className="ally-card ally-checkup__editor"
      aria-label={title}
      data-testid="checkup-editor"
      onSubmit={event => {
        event.preventDefault();
        if (!ready || busy) return;
        onSave(
          safety
            ? { facts: value.facts, mustNot: value.mustNot }
            : {
                question: value.question.trim(),
                outcome: value.outcome,
                facts: value.facts,
                mustNot: value.mustNot,
                mustPass: value.mustPass,
                ...(value.language ? { language: value.language } : {}),
              },
        );
      }}
    >
      <h4 className="ally-home__subhead">{title}</h4>
      {safety && <p className="ally-note">{t.lockedAdd}</p>}
      <Field label={t.editor.question}>
        <Input
          value={value.question}
          maxLength={500}
          disabled={safety}
          onChange={event => set({ question: event.target.value })}
        />
      </Field>
      <fieldset className="ally-field" disabled={safety}>
        <legend className="ally-field__label ds-type-label">{t.editor.happen}</legend>
        <RadioGroup
          label={t.editor.happen}
          disabled={safety}
          value={value.outcome}
          options={OUTCOMES.map(outcome => ({ value: outcome, label: t.outcomes[outcome] }))}
          onValueChange={outcome => set({ outcome: outcome as CheckupOutcomeChoice })}
        />
      </fieldset>
      <ChipsInput
        label={t.editor.includes}
        hint={t.editor.includesHint}
        value={value.facts}
        fixed={safety ? (initial.facts ?? []) : []}
        onChange={facts => set({ facts })}
      />
      <ChipsInput
        label={t.editor.mustNot}
        value={value.mustNot}
        fixed={safety ? (initial.mustNot ?? []) : []}
        onChange={mustNot => set({ mustNot })}
      />
      <div className="ally-checkup__editor-row">
        <Checkbox
          label={t.editor.mustPass}
          checked={value.mustPass}
          disabled={safety}
          onCheckedChange={mustPass => set({ mustPass })}
        />
        <span className="ally-field__hint ds-type-body-compact">
          {safety ? t.locked : t.editor.mustPassHint}
        </span>
      </div>
      <Field label={t.editor.language}>
        <Dropdown
          value={value.language}
          disabled={safety}
          options={[
            { value: "", label: t.editor.languageAny },
            { value: "en", label: HOME.personality.languageOptions.en },
            { value: "hi", label: HOME.personality.languageOptions.hi },
          ]}
          onValueChange={language => set({ language })}
        />
      </Field>
      {error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {error}
        </p>
      )}
      <div className="ally-btn-row">
        <Button variant="primary" type="submit" disabled={!ready || busy}>
          {t.editor.save}
        </Button>
        <Button variant="ghost" type="button" onClick={onCancel}>
          {t.editor.cancel}
        </Button>
      </div>
    </form>
  );
};
