import React, { useState } from "react";

import { Button, Input } from "@ally-ui-mono/design-system";

import { TEMPLATES_ADMIN_COPY as C } from "./copy";
import { errorCode, Field, keyFromName, Select, TextInput } from "./fields";
import { useCreateTemplateDraftMutation } from "./templatesAdminApi";

import type { TemplateRow } from "./templatesAdminApi";

const N = C.create;

/** The "Start from" choice that saves a good bot as the template (Good Bots phase 4). */
const FROM_BOT = "__good_bot";

/** A good bot's id, from its id or any builder address that holds it. */
export const botIdFrom = (text: string): string | null =>
  text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0].toLowerCase() ??
  null;

/**
 * Starts a draft of a new template: blank, or a copy of another. The key follows the name until
 * it is edited by hand; it can't change once the draft exists.
 */
export const NewTemplateForm: React.FC<{
  /** The templates to copy from. Left out when copying one fixed template (`from`). */
  templates?: TemplateRow[];
  from?: { key: string; name: string };
  onCancel: () => void;
  onCreated: (key: string) => void;
}> = ({ templates, from, onCancel, onCreated }) => {
  const [create, { isLoading }] = useCreateTemplateDraftMutation();
  const [source, setSource] = useState(from?.key ?? "");
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [keyEdited, setKeyEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bot, setBot] = useState("");
  const fromBot = source === FROM_BOT;
  const botId = fromBot ? botIdFrom(bot) : null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await create({
        key,
        name: name.trim(),
        ...(fromBot ? { fromBot: botId ?? "" } : source ? { from: { key: source } } : {}),
      }).unwrap();
      onCreated(key);
    } catch (e) {
      setError(N.failed[errorCode(e) ?? "default"] ?? N.failed.default);
    }
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      className="space-y-3 max-w-xl rounded-md border border-border-light p-4"
      data-testid="new-template-form"
    >
      <h3 className="font-medium">{N.title}</h3>
      {templates && (
        <Field label={N.startFrom}>
          <Select
            value={source}
            onChange={setSource}
            testId="new-template-source"
            options={[
              { value: "", label: N.blank },
              { value: FROM_BOT, label: N.fromBot },
              ...templates.map(t => ({ value: t.key, label: N.copyOf(t.name) })),
            ]}
          />
        </Field>
      )}
      {fromBot && (
        <Field
          label={N.bot}
          tip={N.botTip}
          issues={
            bot.trim() !== "" && !botId
              ? [{ severity: "error", path: "bot", message: N.botInvalid }]
              : []
          }
        >
          <Input
            id="new-template-bot"
            value={bot}
            data-testid="new-template-bot"
            aria-invalid={bot.trim() !== "" && !botId ? true : undefined}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setBot(e.target.value)}
          />
        </Field>
      )}
      {from && <p className="text-sm">{N.copyOf(from.name)}</p>}
      <Field label={N.name} hint={N.nameHint}>
        <TextInput
          value={name}
          data-testid="new-template-name"
          onChange={v => {
            setName(v);
            if (!keyEdited) setKey(keyFromName(v));
          }}
        />
      </Field>
      <Field label={N.key} hint={N.keyHint}>
        <TextInput
          value={key}
          data-testid="new-template-key"
          onChange={v => {
            setKeyEdited(true);
            setKey(v);
          }}
        />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          type="submit"
          variant="primary"
          disabled={isLoading || !name.trim() || !key || (fromBot && !botId)}
          data-testid="new-template-start"
        >
          {N.start}
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
          {N.cancel}
        </Button>
      </div>
    </form>
  );
};
