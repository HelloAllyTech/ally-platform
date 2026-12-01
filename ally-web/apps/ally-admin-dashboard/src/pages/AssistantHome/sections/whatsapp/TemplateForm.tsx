import React, { useMemo, useState } from "react";

import {
  TEMPLATE_VARIABLE_SOURCES,
  useCreateMessageTemplateMutation,
  useUpdateMessageTemplateMutation,
  type MessageTemplate,
  type TemplateCategory,
  type TemplateContent,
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
  const [variableMap, setVariableMap] = useState<Record<string, TemplateVariableSource>>(
    template?.variableMap ?? {},
  );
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
      {health && <p className="ally-note">{t.healthNote}</p>}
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
            value={variableMap[String(n)] ?? ""}
            placeholder={t.none}
            options={sources.map(source => ({ value: source, label: t.sources[source] }))}
            onChange={value =>
              setVariableMap(m => ({ ...m, [String(n)]: value as TemplateVariableSource }))
            }
          />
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
