import React, { useMemo, useState } from "react";

import {
  TEMPLATE_VARIABLE_SOURCES,
  useCreateMessageTemplateMutation,
  useGetTemplateFieldsQuery,
  useUpdateMessageTemplateMutation,
  type MessageTemplate,
  type TemplateCategory,
  type TemplateContent,
  type TemplateVariableMapping,
  type TemplateVariableSource,
} from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";
import { Select } from "@components/v2";

import { refusalOf } from "./shared";
import { fill } from "../../copy";
import { WA_B } from "../../copy/waB";

const t = WA_B.templateForm;

/** A list field as a choice in the fill dropdown: `field:<list>.<field>`. */
const FIELD_PREFIX = "field:";
export const choiceOf = (mapping: TemplateVariableMapping | undefined): string =>
  !mapping
    ? ""
    : typeof mapping === "string"
      ? mapping
      : `${FIELD_PREFIX}${mapping.list}.${mapping.field}`;
export const mappingOf = (
  choice: string,
  previous?: TemplateVariableMapping,
): TemplateVariableMapping | undefined => {
  if (!choice) return undefined;
  if (!choice.startsWith(FIELD_PREFIX)) return choice as TemplateVariableSource;
  const [list, field] = choice.slice(FIELD_PREFIX.length).split(".");
  const fallback = typeof previous === "object" ? previous.fallback : undefined;
  return { list, field, ...(fallback ? { fallback } : {}) };
};

/** The detail numbers in a message, `{{1}}` first. */
export const detailsIn = (body: string): number[] => {
  const found = [...body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map(m => Number(m[1]));
  return [...new Set(found)].sort((a, b) => a - b);
};

/**
 * WA-B §1: write or change a template: name, language, type (Utility unless chosen), the message
 * with its {{n}} details, an example and a fill for each, and quick-reply buttons. Meta's rules are
 * checked on the server; each problem comes back in plain words.
 */
export const TemplateForm: React.FC<{
  botId: string;
  template?: MessageTemplate;
  health: boolean;
  onDone: () => void;
}> = ({ botId, template, health, onDone }) => {
  const [content, setContent] = useState<TemplateContent>(
    template?.content ?? {
      name: "",
      language: "en",
      category: "UTILITY",
      body: "",
      bodyExamples: [],
    },
  );
  const [variableMap, setVariableMap] = useState<Record<string, TemplateVariableMapping>>(
    template?.variableMap ?? {},
  );
  // The assistant's list fields a detail may be filled from (none for a health assistant).
  const { data: fieldLists = [] } = useGetTemplateFieldsQuery(botId, { skip: health });
  const [buttons, setButtons] = useState((template?.content.buttons ?? []).join("\n"));
  const [problems, setProblems] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [create, creating] = useCreateMessageTemplateMutation();
  const [update, updating] = useUpdateMessageTemplateMutation();
  const busy = creating.isLoading || updating.isLoading;
  const details = useMemo(() => detailsIn(content.body), [content.body]);
  const sources = health
    ? TEMPLATE_VARIABLE_SOURCES.filter(source => source !== "entry_title")
    : TEMPLATE_VARIABLE_SOURCES;
  const choices = [
    ...sources.map(source => ({ value: source as string, label: t.sources[source] })),
    ...fieldLists.flatMap(list =>
      list.fields.map(f => ({
        value: `${FIELD_PREFIX}${list.list}.${f.key}`,
        label: fill(t.fieldOption, { list: list.name, field: f.label }),
      })),
    ),
  ];
  const setMapping = (n: number, mapping: TemplateVariableMapping | undefined) =>
    setVariableMap(m => {
      const next = { ...m };
      if (mapping) next[String(n)] = mapping;
      else delete next[String(n)];
      return next;
    });
  const set = (patch: Partial<TemplateContent>) => setContent(c => ({ ...c, ...patch }));

  const save = async (submit: boolean) => {
    setProblems([]);
    setFailed(false);
    const full: TemplateContent = {
      ...content,
      buttons: buttons
        .split(/[\n,]/)
        .map(b => b.trim())
        .filter(Boolean),
    };
    try {
      if (template) {
        // The name and language are Meta's key: never sent on an edit.
        const patch: Partial<TemplateContent> = { ...full };
        delete patch.name;
        delete patch.language;
        await update({
          id: botId,
          templateId: template.id,
          content: patch,
          variableMap,
          submit,
        }).unwrap();
      } else {
        await create({ id: botId, content: full, variableMap, submit }).unwrap();
      }
      onDone();
    } catch (error) {
      const refusal = refusalOf(error);
      if (refusal.problems?.length) setProblems(refusal.problems);
      else setFailed(true);
    }
  };

  const isNew = !template;
  return (
    <form
      className="ally-home__stack"
      data-testid="wa-template-form"
      onSubmit={event => {
        event.preventDefault();
        void save(true);
      }}
    >
      {isNew && (
        <>
          <label className="ally-field">
            <span>{t.name}</span>
            <span className="ally-field__hint">{t.nameHint}</span>
            <Input
              className="ally-input !w-full"
              value={content.name}
              onChange={e => set({ name: e.target.value })}
              data-testid="wa-template-name"
            />
          </label>
          <label className="ally-field">
            <span>{t.language}</span>
            <span className="ally-field__hint">{t.languageHint}</span>
            <Input
              className="ally-input !w-full"
              value={content.language}
              onChange={e => set({ language: e.target.value })}
            />
          </label>
        </>
      )}
      <Select
        label={t.category}
        value={content.category}
        options={(["UTILITY", "MARKETING"] as TemplateCategory[]).map(value => ({
          value,
          label: WA_B.templates.category[value],
        }))}
        onChange={value => set({ category: value as TemplateCategory })}
      />
      <p className="ally-field__hint">{t.categoryHint}</p>
      <label className="ally-field">
        <span>{t.header}</span>
        <Input
          className="ally-input !w-full"
          value={content.header ?? ""}
          onChange={e => set({ header: e.target.value })}
        />
      </label>
      <label className="ally-field">
        <span>{t.body}</span>
        <span className="ally-field__hint">{t.bodyHint}</span>
        <textarea
          className="ally-input !w-full"
          rows={5}
          value={content.body}
          onChange={e => set({ body: e.target.value })}
          data-testid="wa-template-body"
        />
      </label>
      {health ? (
        <p className="ally-note">{t.healthNote}</p>
      ) : (
        fieldLists.length > 0 && <p className="ally-field__hint">{t.fieldsHint}</p>
      )}
      {details.map(n => (
        <div key={n} className="ally-home__row" data-testid={`wa-detail-${n}`}>
          <label className="ally-field">
            <span>{`${t.example} {{${n}}}`}</span>
            <Input
              className="ally-input !w-full"
              value={content.bodyExamples[n - 1] ?? ""}
              onChange={e => {
                const examples = [...content.bodyExamples];
                examples[n - 1] = e.target.value;
                set({ bodyExamples: examples });
              }}
            />
          </label>
          <Select
            label={`${t.fillPrefix} {{${n}}} ${t.fillSuffix}`}
            value={choiceOf(variableMap[String(n)])}
            placeholder={t.none}
            options={choices}
            onChange={value => setMapping(n, mappingOf(value, variableMap[String(n)]))}
          />
          {typeof variableMap[String(n)] === "object" && (
            <Select
              label={t.fallback}
              value={(variableMap[String(n)] as { fallback?: string }).fallback ?? ""}
              placeholder={t.noFallback}
              options={[
                { value: "", label: t.noFallback },
                ...sources.map(source => ({ value: source as string, label: t.sources[source] })),
              ]}
              onChange={value => {
                const current = variableMap[String(n)];
                if (typeof current !== "object") return;
                const field = { list: current.list, field: current.field };
                setMapping(
                  n,
                  value ? { ...field, fallback: value as TemplateVariableSource } : field,
                );
              }}
            />
          )}
        </div>
      ))}
      <label className="ally-field">
        <span>{t.footer}</span>
        <Input
          className="ally-input !w-full"
          value={content.footer ?? ""}
          onChange={e => set({ footer: e.target.value })}
        />
      </label>
      <label className="ally-field">
        <span>{t.buttons}</span>
        <span className="ally-field__hint">{t.buttonsHint}</span>
        <textarea
          className="ally-input !w-full"
          rows={3}
          value={buttons}
          onChange={e => setButtons(e.target.value)}
        />
      </label>
      {problems.length > 0 && (
        <ul className="ally-error" role="alert" data-testid="wa-template-problems">
          {problems.map(p => (
            <li key={p}>{t.problems[p] ?? p}</li>
          ))}
        </ul>
      )}
      {failed && (
        <p className="ally-error" role="alert">
          {t.saveFailed}
        </p>
      )}
      <div className="ally-home__row">
        {(isNew || template?.status === "draft") && (
          <Button variant={ButtonVariant.TERTIARY} disabled={busy} onClick={() => void save(false)}>
            {t.save}
          </Button>
        )}
        <Button variant={ButtonVariant.PRIMARY} type="submit" disabled={busy}>
          {isNew || template?.status === "draft" ? t.submit : t.resubmit}
        </Button>
      </div>
      {template && <p className="ally-small">{fill(t.editTitle, { name: template.name })}</p>}
    </form>
  );
};
