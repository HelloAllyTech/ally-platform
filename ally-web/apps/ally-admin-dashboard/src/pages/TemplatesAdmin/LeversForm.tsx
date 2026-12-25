import React, { useState } from "react";

import { Button, Combobox, Field } from "@ally-ui-mono/design-system";
import { NumberInput } from "@ally-ui-mono/ui-shared";
import { Dropdown as CarbonDropdown } from "@components/design-system-v2/adapters/Controls";
import { Toggle as CarbonToggle } from "@components/design-system-v2/adapters/Controls";
import { Tag, TextArea as CarbonTextArea } from "@components/design-system-v2/adapters/Controls";

import { Card, issuesAt, issuesOn, Problems } from "./fields";
import { LEVERS_COPY as L } from "./leversCopy";

import type { FormProps } from "./BasicsForm";
import type { LeverValueShape, TemplateLeverMeta } from "./templatesAdminApi";

/** The value a lever starts with when it is added. */
export const startingValue = (shape: LeverValueShape): unknown => {
  switch (shape.kind) {
    case "boolean":
      return false;
    case "choice":
      return shape.values[0];
    case "number":
      return shape.min;
    case "text":
      return "";
    case "parts":
      return {};
    default:
      return [];
  }
};

/** A copy of a record without one key. */
const omit = <T extends object>(record: T, key: string): T => {
  const next = { ...record } as Record<string, unknown>;
  delete next[key];
  return next as T;
};

/** "readingLevel" → "Reading level". */
const partLabel = (part: string) =>
  part
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, c => c.toUpperCase())
    .replace(/ ([A-Z])/g, (_, c: string) => ` ${c.toLowerCase()}`);

interface Choice {
  value: string;
  label: string;
}

const Pick: React.FC<{
  id: string;
  label: string;
  choices: Choice[];
  value: string | undefined;
  onChange: (value: string) => void;
}> = ({ id, label, choices, value, onChange }) => (
  <CarbonDropdown
    id={id}
    titleText={label}
    label={label}
    size="md"
    items={choices}
    selectedItem={choices.find(c => c.value === value) ?? null}
    itemToString={(item: Choice | null) => item?.label ?? ""}
    onChange={({ selectedItem }: { selectedItem: Choice | null }) => {
      if (selectedItem) onChange(selectedItem.value);
    }}
  />
);

/** A list of short texts, one per line. Blank lines are dropped when the field is left. */
const LinesArea: React.FC<{
  id: string;
  label: string;
  value: unknown;
  max: number;
  onChange: (value: string[]) => void;
}> = ({ id, label, value, max, onChange }) => {
  const lines = Array.isArray(value) ? (value as unknown[]).map(String) : [];
  return (
    <CarbonTextArea
      id={id}
      labelText={label}
      helperText={L.onePerLine(max)}
      rows={Math.min(Math.max(lines.length + 1, 3), 10)}
      value={lines.join("\n")}
      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value.split("\n"))}
      onBlur={() => onChange(lines.map(l => l.trim()).filter(Boolean))}
    />
  );
};

/** Records (opening questions, follow-ups, a practice step's briefs) as JSON, kept once it parses. */
const JsonArea: React.FC<{
  id: string;
  label: string;
  value: unknown;
  onChange: (value: unknown) => void;
}> = ({ id, label, value, onChange }) => {
  const [text, setText] = useState(() => JSON.stringify(value ?? [], null, 2));
  const [bad, setBad] = useState(false);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(JSON.stringify(value ?? [], null, 2));
  }
  return (
    <CarbonTextArea
      id={id}
      labelText={label}
      helperText={L.records}
      rows={8}
      value={text}
      invalid={bad}
      invalidText={L.badJson}
      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value)}
      onBlur={() => {
        try {
          onChange(JSON.parse(text));
          setBad(false);
        } catch {
          setBad(true);
        }
      }}
    />
  );
};

/**
 * One value in its lever's shape. Inside a set of parts (`optional`), a part can be left out, so
 * the bot keeps what it has for it: "Leave as it is", or an empty box.
 */
export const LeverValueControl: React.FC<{
  id: string;
  label: string;
  shape: LeverValueShape;
  value: unknown;
  onChange: (value: unknown) => void;
  optional?: boolean;
  floor?: boolean;
}> = ({ id, label, shape, value, onChange, optional = false, floor = false }) => {
  switch (shape.kind) {
    case "boolean":
      return optional ? (
        <Pick
          id={id}
          label={label}
          choices={[
            { value: "", label: L.leaveAsIs },
            { value: "true", label: L.yes },
            { value: "false", label: L.no },
          ]}
          value={value === undefined ? "" : String(value)}
          onChange={v => onChange(v === "" ? undefined : v === "true")}
        />
      ) : (
        <CarbonToggle
          id={id}
          labelText={label}
          labelA={L.no}
          labelB={L.yes}
          toggled={value === true}
          onToggle={(on: boolean) => onChange(on)}
        />
      );
    case "choice":
      return (
        <Pick
          id={id}
          label={label}
          choices={[
            ...(optional ? [{ value: "", label: L.leaveAsIs }] : []),
            ...shape.values.map(v => ({ value: v, label: v.replace(/_/g, " ") })),
          ]}
          value={typeof value === "string" ? value : ""}
          onChange={v => onChange(v === "" ? undefined : v)}
        />
      );
    case "number":
      return (
        <NumberInput
          id={id}
          label={`${label} (${shape.min}–${shape.max} ${shape.unit})`}
          min={shape.min}
          max={shape.max}
          allowEmpty={optional}
          value={typeof value === "number" ? value : ""}
          onChange={(_e: unknown, { value: v }: { value: number | string }) =>
            onChange(v === "" || v === undefined ? undefined : Number(v))
          }
        />
      );
    case "text":
      return (
        <CarbonTextArea
          id={id}
          labelText={label}
          rows={shape.maxChars > 200 ? 4 : 2}
          maxCount={shape.maxChars}
          enableCounter
          value={typeof value === "string" ? value : ""}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
            onChange(optional && !e.target.value ? undefined : e.target.value)
          }
        />
      );
    case "list":
      return shape.item === "text" ? (
        <LinesArea id={id} label={label} value={value} max={shape.maxItems} onChange={onChange} />
      ) : (
        <JsonArea id={id} label={label} value={value} onChange={onChange} />
      );
    case "collection":
      return <JsonArea id={id} label={label} value={value} onChange={onChange} />;
    case "parts": {
      const parts = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
      const setPart = (part: string, next: unknown) =>
        onChange(next === undefined ? omit(parts, part) : { ...parts, [part]: next });
      return (
        <div className="space-y-3">
          {Object.entries(shape.parts).map(([part, partShape]) => (
            <LeverValueControl
              key={part}
              id={`${id}-${part}`}
              label={partLabel(part)}
              shape={partShape}
              value={parts[part]}
              onChange={next => setPart(part, next)}
              optional
            />
          ))}
          {floor && (
            <CarbonToggle
              id={`${id}-floor`}
              labelText={L.floor}
              labelA={L.no}
              labelB={L.yes}
              toggled={parts.floor === true}
              onToggle={(on: boolean) => setPart("floor", on ? true : undefined)}
            />
          )}
        </div>
      );
    }
  }
};

/** Good Bots: the lever values a template presets. */
export const LeversForm: React.FC<FormProps> = ({ value: t, onChange, issues, meta }) => {
  const all = meta.levers ?? [];
  const levers = t.levers ?? {};
  const setLever = (key: string, next: unknown) =>
    onChange({ ...t, levers: { ...levers, [key]: next } });
  const removeLever = (key: string) => {
    const rest = omit(levers, key);
    onChange(Object.keys(rest).length ? { ...t, levers: rest } : omit(t, "levers"));
  };
  const chosen = all.filter(l => l.key in levers);
  const unset = all.filter(l => !(l.key in levers));
  // Presets this editor doesn't know (a lever since retired): shown so they can be removed.
  const unknown = Object.keys(levers).filter(k => !all.some(l => l.key === k));

  return (
    <div className="space-y-3 max-w-3xl" data-testid="template-levers">
      <p className="text-sm text-typography-600">{L.intro}</p>
      <Problems issues={issuesOn(issues, "levers")} />
      {!chosen.length && !unknown.length && <p className="text-sm">{L.empty}</p>}

      {chosen.map((l: TemplateLeverMeta) => {
        const at = `levers.${l.key}`;
        return (
          <Card
            key={l.key}
            testId={`template-lever-${l.key}`}
            title={l.label}
            problems={issuesAt(issues, at).filter(x => x.severity === "error").length}
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => removeLever(l.key)}
              >
                {L.remove}
              </Button>
            }
          >
            <p className="text-xs text-typography-600">{l.changes}</p>
            <div className="flex flex-wrap gap-1">
              <Tag size="sm" type={l.status === "live" ? "green" : "gray"}>
                {l.status === "live" ? L.live : L.planned(l.phase)}
              </Tag>
              {l.asks_first && (
                <Tag size="sm" type="blue">
                  {L.asksFirst}
                </Tag>
              )}
            </div>
            <LeverValueControl
              id={`lever-${l.key}`}
              label={l.label}
              shape={l.value}
              value={levers[l.key]}
              onChange={next => setLever(l.key, next)}
              floor={l.floor}
            />
            <Problems issues={issuesAt(issues, at)} />
          </Card>
        );
      })}

      {unknown.map(key => (
        <Card
          key={key}
          testId={`template-lever-${key}`}
          title={key}
          problems={1}
          actions={
            <Button type="button" variant="secondary" size="sm" onClick={() => removeLever(key)}>
              {L.remove}
            </Button>
          }
        >
          <Problems issues={issuesAt(issues, `levers.${key}`)} />
        </Card>
      ))}

      {unset.length > 0 && (
        <Field label={L.add}>
          <Combobox
            placeholder={L.addPlaceholder}
            options={unset.map(item => ({ value: item.key, label: item.label }))}
            value=""
            onValueChange={key => {
              const selectedItem = unset.find(item => item.key === key);
              if (selectedItem) setLever(selectedItem.key, startingValue(selectedItem.value));
            }}
          />
        </Field>
      )}
    </div>
  );
};
