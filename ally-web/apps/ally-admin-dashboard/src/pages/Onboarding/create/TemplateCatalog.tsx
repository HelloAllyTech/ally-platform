import React, { useState } from "react";

import { ArrowLeft } from "lucide-react";

import {
  Button,
  ChoiceInput,
  Input as DsInput,
  RowButton,
  Textarea,
} from "@ally-ui-mono/design-system";
import { useGetBotTemplatesQuery } from "@api";
import type { BotTemplateCard, BotTemplateField } from "@api";

import { BUILD_COPY } from "./copy";
import { useReportStage } from "./CreateProgress";
import { AboutTemplateButton } from "../../Templates/TemplateAbout";
import { fill } from "../copy";

const T = BUILD_COPY.templates;

type Answer = string | boolean | string[];

const FieldInput: React.FC<{
  field: BotTemplateField;
  value: Answer | undefined;
  onChange: (value: Answer) => void;
}> = ({ field, value, onChange }) => {
  const id = `tpl-${field.key}`;
  if (field.kind === "yes_no") {
    return (
      <fieldset className="ally-field ally-build__choices">
        <legend className="ally-field__label ds-type-label">{field.label}</legend>
        {field.hint && <p className="ds-type-caption text-ds-muted">{field.hint}</p>}
        {[true, false].map(v => (
          <label key={String(v)} className="ally-build__choice">
            <ChoiceInput
              type="radio"
              name={id}
              checked={value === v}
              onChange={() => onChange(v)}
            />
            <span>{v ? T.yes : T.no}</span>
          </label>
        ))}
      </fieldset>
    );
  }
  if (field.kind === "choices" && field.choices?.length) {
    const picked = Array.isArray(value) ? value : [];
    return (
      <fieldset className="ally-field ally-build__choices">
        <legend className="ally-field__label ds-type-label">{field.label}</legend>
        {field.hint && <p className="ds-type-caption text-ds-muted">{field.hint}</p>}
        {field.choices.map(choice => (
          <label key={choice} className="ally-build__choice">
            <ChoiceInput
              type="checkbox"
              checked={picked.includes(choice)}
              onChange={() =>
                onChange(
                  picked.includes(choice) ? picked.filter(c => c !== choice) : [...picked, choice],
                )
              }
            />
            <span>{choice}</span>
          </label>
        ))}
      </fieldset>
    );
  }
  return (
    <div className="ally-field">
      <label className="ally-field__label ds-type-label" htmlFor={id}>
        {field.label}
      </label>
      {field.hint && <p className="ds-type-caption text-ds-muted">{field.hint}</p>}
      {field.kind === "long_text" || field.kind === "choices" ? (
        <Textarea
          id={id}
          rows={3}
          value={typeof value === "string" ? value : ""}
          onChange={e => onChange(e.target.value)}
        />
      ) : (
        <DsInput
          id={id}
          value={typeof value === "string" ? value : ""}
          onChange={e => onChange(e.target.value)}
        />
      )}
    </div>
  );
};

/**
 * Pick a template: Ally's template chatbots (`GET /v1/bot-templates`), each one's setup questions
 * as form fields. Applying works at $0 (Ally pays to index its knowledge, R4).
 */
export const TemplateCatalog: React.FC<{
  busy: boolean;
  problem: string | null;
  onApply: (template: BotTemplateCard, answers: Record<string, Answer>) => void;
  onBack: () => void;
}> = ({ busy, problem, onApply, onBack }) => {
  const catalogue = useGetBotTemplatesQuery();
  const [chosen, setChosen] = useState<BotTemplateCard | null>(null);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [missing, setMissing] = useState(false);
  useReportStage(chosen ? "yours" : "start");

  if (chosen) {
    return (
      <form
        className="ally-build__template ally-create"
        data-testid="template-setup"
        onSubmit={event => {
          event.preventDefault();
          const lacking = chosen.fields.some(
            f =>
              f.required && !(typeof answers[f.key] === "string" && String(answers[f.key]).trim()),
          );
          setMissing(lacking);
          if (!lacking) onApply(chosen, answers);
        }}
      >
        <Button variant="ghost" onClick={() => setChosen(null)}>
          <ArrowLeft size={16} aria-hidden="true" />
          {T.back}
        </Button>
        <h2 className="ally-create__title">{chosen.name}</h2>
        <p className="ally-create__lede ds-type-body">{chosen.oneLiner}</p>
        <AboutTemplateButton
          name={chosen.name}
          about={chosen.about}
          documents={chosen.about ? chosen.documents : undefined}
          testId="library-about-chosen"
        />
        {chosen.fields.map(field => (
          <FieldInput
            key={field.key}
            field={field}
            value={answers[field.key]}
            onChange={value => setAnswers(a => ({ ...a, [field.key]: value }))}
          />
        ))}
        {missing && (
          <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
            {T.required}
          </p>
        )}
        {problem && (
          <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
            {problem}
          </p>
        )}
        <div className="ally-create__actions">
          <Button variant="primary" type="submit" disabled={busy}>
            {busy ? T.applying : T.apply}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="ally-build__templates ally-create" data-testid="template-catalog">
      <Button variant="ghost" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" />
        {BUILD_COPY.start.back}
      </Button>
      <h2 className="ally-create__title">{T.heading}</h2>
      {catalogue.isLoading && <p className="ds-type-caption text-ds-muted">{T.loading}</p>}
      {catalogue.isError && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {T.failed}{" "}
          <Button variant="link" onClick={() => void catalogue.refetch()}>
            {BUILD_COPY.retry}
          </Button>
        </p>
      )}
      <ul className="ally-build__cards">
        {(catalogue.data?.templates ?? []).map(t => (
          <li key={t.id}>
            <RowButton
              data-testid={`template-${t.id}`}
              onClick={() => {
                setChosen(t);
                setAnswers({});
              }}
            >
              <span className="ally-option__text">
                <strong>{t.name}</strong>
                <span className="ds-type-caption text-ds-muted"> {t.oneLiner}</span>
                {t.documents.length > 0 && (
                  <span className="ds-type-caption text-ds-muted">
                    {" "}
                    · {fill(T.documents, { n: t.documents.length })}
                  </span>
                )}
              </span>
              <span aria-hidden="true">→</span>
            </RowButton>
            <AboutTemplateButton
              name={t.name}
              about={t.about}
              documents={t.about ? t.documents : undefined}
              testId={`library-about-${t.id}`}
            />
          </li>
        ))}
      </ul>
    </div>
  );
};
