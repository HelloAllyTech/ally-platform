import React from "react";

import { Button, Checkbox, Dropdown, Field, Input, Textarea } from "@ally-ui-mono/design-system";
import { ChatbotStatus } from "@types";
import type { BotPageLimits, PrechatField } from "@types";

import { fill, HOME } from "../copy";
import { CHANNELS_COPY } from "../copy/channels";
import { UX3_COPY, awayMessage } from "../copy/ux3";
import { Group, TextField, useDraftList } from "../fields";
import { HomeField, useHomeField } from "../useHomeField";

import type { SectionProps } from "./props";

const t = HOME.page;
const TYPES = Object.keys(t.types) as PrechatField["type"][];
const MAX_PRECHAT = 8;

const newId = (fields: PrechatField[]): string => {
  let n = fields.length + 1;
  while (fields.some(f => f.id === `q${n}`)) n += 1;
  return `q${n}`;
};

/** One question before the chat: its wording, type, options or agreement text, and Required. */
const Question: React.FC<{
  field: PrechatField;
  index: number;
  disabled: boolean;
  onChange: (next: PrechatField, now?: boolean) => void;
  onRemove: () => void;
  onBlur: () => void;
}> = ({ field, index, disabled, onChange, onRemove, onBlur }) => {
  return (
    <li className="ally-card ally-home__question" data-testid={`prechat-${field.id}`}>
      <Field label={fill(t.question, { n: index + 1 })}>
        <Input
          value={field.label}
          disabled={disabled}
          maxLength={200}
          onChange={event => onChange({ ...field, label: event.target.value })}
          onBlur={onBlur}
        />
      </Field>
      <div className="ally-home__row">
        <Dropdown
          aria-label={t.types[field.type]}
          value={field.type}
          disabled={disabled}
          options={TYPES.map(type => ({ value: type, label: t.types[type] }))}
          onValueChange={value => {
            const type = value as PrechatField["type"];
            onChange(
              {
                id: field.id,
                label: field.label,
                type,
                required: type === "consent" ? true : field.required,
                ...(type === "choice" ? { options: field.options ?? [] } : {}),
                ...(type === "consent" ? { consentText: field.consentText ?? "" } : {}),
              },
              type !== "choice" && type !== "consent",
            );
          }}
        />
        {field.type !== "consent" && (
          <Checkbox
            label={t.required}
            checked={field.required}
            disabled={disabled}
            onCheckedChange={required => onChange({ ...field, required }, true)}
          />
        )}
        {!disabled && (
          <Button
            variant="link"
            type="button"
            aria-label={`${HOME.safety.remove}: ${field.label || fill(t.question, { n: index + 1 })}`}
            onClick={onRemove}
          >
            {HOME.safety.remove}
          </Button>
        )}
      </div>
      {field.type === "choice" && (
        <Field label={t.options}>
          <Textarea
            rows={3}
            disabled={disabled}
            value={(field.options ?? []).join("\n")}
            onChange={event => onChange({ ...field, options: event.target.value.split("\n") })}
            onBlur={onBlur}
          />
        </Field>
      )}
      {field.type === "consent" && (
        <Field label={t.consentText}>
          <Textarea
            rows={2}
            disabled={disabled}
            value={field.consentText ?? ""}
            maxLength={1000}
            onChange={event => onChange({ ...field, consentText: event.target.value })}
            onBlur={onBlur}
          />
        </Field>
      )}
    </li>
  );
};

const isComplete = (q: PrechatField): boolean =>
  q.label.trim() !== "" &&
  (q.type !== "choice" || (q.options ?? []).some(o => o.trim())) &&
  (q.type !== "consent" || Boolean(q.consentText?.trim()));

const PrechatEditor: React.FC<{ field: HomeField<PrechatField[]>; disabled: boolean }> = ({
  field,
  disabled,
}) => {
  // A question is saved once it's complete: its words, a choice's options, an agreement's text.
  // Until then it stays on screen only.
  const [questions, set] = useDraftList(field, isComplete);
  // A choice's options are saved without blank lines (the server refuses an empty option).
  const clean = (list: PrechatField[]) =>
    list.map(q =>
      q.type === "choice"
        ? { ...q, options: (q.options ?? []).map(o => o.trim()).filter(Boolean) }
        : q,
    );
  return (
    <>
      {questions.length > 0 && (
        <ol className="ally-home__questions">
          {questions.map((question, index) => (
            <Question
              key={question.id}
              field={question}
              index={index}
              disabled={disabled}
              onChange={(next, now) =>
                set(
                  questions.map((q, n) => (n === index ? next : q)),
                  now,
                )
              }
              onRemove={() =>
                set(
                  questions.filter((_, n) => n !== index),
                  true,
                )
              }
              onBlur={() => {
                const cleaned = clean(questions);
                if (JSON.stringify(cleaned) !== JSON.stringify(questions)) set(cleaned, true);
                else field.flush();
              }}
            />
          ))}
        </ol>
      )}
      {!disabled && questions.length < MAX_PRECHAT && (
        <div>
          <Button
            variant="secondary"
            type="button"
            onClick={() =>
              // A new question waits for its wording before it's saved.
              set([
                ...questions,
                { id: newId(questions), label: "", type: "text", required: false },
              ])
            }
          >
            {t.addQuestion}
          </Button>
        </div>
      )}
      {field.error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {field.error}
        </p>
      )}
    </>
  );
};

const LimitsEditor: React.FC<{ field: HomeField<BotPageLimits>; disabled: boolean }> = ({
  field,
  disabled,
}) => {
  const limits = field.value;
  const row = (key: keyof BotPageLimits, label: string, min: number, max: number) => (
    <Field label={label}>
      <Input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        disabled={disabled}
        value={Number.isFinite(limits[key]) ? (limits[key] as number) : ""}
        onChange={event => field.set({ ...limits, [key]: Number(event.target.value) })}
        onBlur={field.flush}
      />
    </Field>
  );
  return (
    <>
      <div className="ally-home__limits">
        {row("messagesPerVisitorPerHour", t.perHour, 1, 200)}
        {row("messagesPerVisitorPerDay", CHANNELS_COPY.limits.perVisitorDay, 1, 5000)}
        {row("maxMessageChars", t.maxChars, 50, 2000)}
        {row("dailyCapPerBot", t.perDay, 1, 20000)}
      </div>
      <p className="ally-field__hint ds-type-body-compact">{CHANNELS_COPY.limits.crisisNote}</p>
      {field.error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {field.error}
        </p>
      )}
    </>
  );
};

/**
 * The page's state and the business's name (CP1: Share → Chat page → Link and QR). One switch, the
 * assistant's, in Overview: this says where the page stands and why.
 */
export const PageStatusGroups: React.FC<SectionProps> = ({ bot, home, canEdit, go }) => {
  const f = home.fields;
  const name = useHomeField(bot.id, "name", f.name, HOME.saving.failed);
  const on = f.pageStatus.value === "on";
  return (
    <>
      <Group testId="page-status">
        <div className="ally-home__row">
          <div>
            {/* UX3 (U18): while paused, quote exactly what people see. */}
            <p className="ds-type-body text-ds-ink-2 ally-home__strong">
              {bot.status === ChatbotStatus.PAUSED ? UX3_COPY.paused.page : on ? t.on : t.off}
            </p>
            <p className="ds-type-body-compact text-ds-muted" data-testid="page-status-note">
              {bot.status === ChatbotStatus.PAUSED
                ? fill(UX3_COPY.paused.people, { message: awayMessage(f.archivedMessage?.value) })
                : t.followsLive}
            </p>
          </div>
          {canEdit && (
            <Button variant="secondary" type="button" onClick={() => go("overview")}>
              {t.toOverview}
            </Button>
          )}
        </div>
      </Group>

      <Group testId="page-name">
        <TextField
          label={t.businessName}
          hint={t.businessNameHint}
          field={name}
          disabled={!canEdit}
          maxLength={80}
        />
      </Group>
    </>
  );
};

/** The questions before a chat (CP1: Share → Chat page → Before the chat). */
export const PagePrechatGroup: React.FC<SectionProps> = ({ bot, home, canEdit }) => {
  const prechat = useHomeField(bot.id, "prechat", home.fields.prechat, HOME.saving.failed);
  return (
    <Group title={t.prechat} hint={t.prechatHint} testId="page-prechat">
      <PrechatEditor field={prechat} disabled={!canEdit} />
    </Group>
  );
};

/** The page's limits and its busy message (CP1: Share → Chat page → Limits). */
export const PageLimitsGroup: React.FC<SectionProps> = ({ bot, home, canEdit }) => {
  const f = home.fields;
  const limits = useHomeField(bot.id, "pageLimits", f.pageLimits, HOME.saving.failed);
  const busy = useHomeField(bot.id, "busyText", f.busyText, HOME.saving.failed);
  return (
    <Group title={t.limits} testId="page-limits">
      <LimitsEditor field={limits} disabled={!canEdit} />
      <TextField label={t.busy} field={busy} disabled={!canEdit} multiline maxLength={500} />
    </Group>
  );
};
