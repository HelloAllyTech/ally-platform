import React, { useEffect, useId, useRef, useState } from "react";

import { Button, ChoiceRows, Input, Select, Switch, Textarea } from "@components/v2";
import type { AssistantConfigField, AssistantLeverPart } from "@types";

import { WS } from "./copy";
import { Help, SaveOutcome } from "./RegistryField";

const F = WS.form;
const H = WS.held;

/** A choice's stand-in for null ("reply with its words"): the legacy system's controls take strings. */
const NONE = "__none__";
/** Up to this many choices show as radio buttons; more as a dropdown. */
const RADIO_MAX = 3;

type Choice = { value: string; label: string };

const keyOf = (part: AssistantLeverPart) => part.key ?? "";

const partOf = (value: unknown, key: string | null): unknown =>
  key === null
    ? value
    : value && typeof value === "object"
      ? (value as Record<string, unknown>)[key]
      : undefined;

/** A part's value as its control shows it. */
const shown = (part: AssistantLeverPart, value: unknown): string => {
  if (value === null || value === undefined) return part.kind === "choice" ? NONE : "";
  if (part.kind === "lines") return Array.isArray(value) ? value.map(String).join("\n") : "";
  if (part.kind === "toggle") return value ? "true" : "false";
  return String(value);
};

/** A control's text back to the part's value. */
const parsed = (part: AssistantLeverPart, text: string): unknown => {
  switch (part.kind) {
    case "lines":
      return text
        .split("\n")
        .map(line => line.trim())
        .filter(Boolean);
    case "toggle":
      return text === "true";
    case "number":
      return text.trim() === "" ? null : Number(text);
    case "choice":
      return text === NONE ? null : text;
    default:
      return text;
  }
};

const textsOf = (parts: AssistantLeverPart[], value: unknown): Record<string, string> =>
  Object.fromEntries(parts.map(part => [keyOf(part), shown(part, partOf(value, part.key))]));

type Status =
  | "idle"
  | "saving"
  | "saved"
  | "changed"
  | { confirm: { key: string; text: string } }
  | { error: string };

/**
 * Good Bots phase 1: a setting merged from several stored ones ("Who can chat", "Reaching a
 * person", "How much it reads" …), edited part by part with legacy controls. Each save sends only
 * the part that changed, so the server writes that part alone, through its own rules (confirm-first,
 * owner-only loosening, the cost lock), and the rest stay as they are.
 *
 * A newer value from the copilot or a teammate updates every part except the one being typed in
 * (story C9). A reading level or model Ally set by hand shows as Custom, read-only.
 *
 * Good Bots phase 2: a setting with nothing set and a suggestion (the success measure) shows the
 * suggested value, says it is suggested and why, and "Keep this" sets it.
 */
export const LeverField: React.FC<{
  field: AssistantConfigField;
  disabledReason: string | null;
  save: (value: unknown, version: string, confirmed?: boolean) => Promise<SaveOutcome>;
  focusRequest?: number;
}> = ({ field, disabledReason, save, focusRequest }) => {
  const id = useId();
  const parts = field.form ?? [];
  const unset = field.value === null || field.value === undefined;
  const suggestion = unset ? (field.suggested ?? null) : null;
  // What the controls show: the value, or the suggestion while nothing is set.
  const current = suggestion ? suggestion.value : field.value;
  const [texts, setTexts] = useState(() => textsOf(parts, current));
  const [base, setBase] = useState(field.version);
  const [typing, setTyping] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const typingRef = useRef(typing);
  typingRef.current = typing;
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (field.version === base) return;
    const next = textsOf(parts, current);
    const mine = typingRef.current;
    setTexts(now => (mine === null ? next : { ...next, [mine]: now[mine] }));
    setBase(field.version);
    if (mine === null) setStatus("changed");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.version]);

  useEffect(() => {
    if (!focusRequest) return;
    box.current?.scrollIntoView?.({ block: "center" });
    box.current?.querySelector<HTMLElement>("input, textarea, button")?.focus();
  }, [focusRequest]);

  const commit = async (
    part: AssistantLeverPart,
    text: string,
    confirmed = false,
    version = base,
  ): Promise<void> => {
    const value = parsed(part, text);
    setStatus("saving");
    const outcome = await save(
      part.key === null ? value : { [part.key]: value },
      version,
      confirmed,
    );
    switch (outcome.status) {
      case "saved":
        setBase(outcome.version);
        setTyping(null);
        setTexts(textsOf(parts, outcome.value));
        setStatus("saved");
        return;
      case "stale":
        // Another part changed meanwhile. This part is still the person's own change, and only it
        // is sent, so it is saved again over the newer version.
        if (outcome.version !== version) {
          setBase(outcome.version);
          return commit(part, text, confirmed, outcome.version);
        }
        setStatus({ error: F.failed });
        return;
      case "confirm":
        setStatus({ confirm: { key: keyOf(part), text } });
        return;
      case "refused":
        setStatus({ error: outcome.message });
        return;
      default:
        setStatus({ error: F.failed });
    }
  };

  const disabled = Boolean(disabledReason);
  const single = parts.length === 1 && parts[0].key === null;
  // TE1 UI audit (W7): a small "NAME" over a "Name" field said it twice. When the lever is one part,
  // or a part already carries its name, the part's own label is the heading (the group keeps it).
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const echoed = parts.length === 1 || parts.some(part => same(part.label, field.label));
  const type = (part: AssistantLeverPart, text: string) => {
    setTexts(now => ({ ...now, [keyOf(part)]: text }));
    setTyping(keyOf(part));
    if (typeof status === "object" || status === "changed") setStatus("idle");
  };
  const leave = (part: AssistantLeverPart) => {
    if (typing === keyOf(part) && !(typeof status === "object" && "confirm" in status)) {
      void commit(part, texts[keyOf(part)]);
    }
  };
  const pick = (part: AssistantLeverPart, text: string) => {
    setTexts(now => ({ ...now, [keyOf(part)]: text }));
    void commit(part, text);
  };

  const control = (part: AssistantLeverPart) => {
    const key = keyOf(part);
    const partId = `${id}-${key || "value"}`;
    const text = texts[key] ?? "";
    switch (part.kind) {
      case "choice": {
        const choices: Choice[] = (part.choices ?? []).map(c => ({
          value: c.value ?? NONE,
          label: c.label,
        }));
        // A value outside the choices is Ally's own setting: shown as Custom, never offered.
        const custom = !choices.some(c => c.value === text);
        if (choices.length <= RADIO_MAX) {
          return (
            <div key={key}>
              <ChoiceRows
                label={part.label}
                showLabel
                radio
                disabled={disabled}
                value={custom ? null : text}
                rows={choices.map(c => ({ id: c.value, name: c.label }))}
                onChange={next => pick(part, next)}
              />
              {custom && <p className="ally-small ally-ws__hint">{F.custom}</p>}
            </div>
          );
        }
        return (
          <Select
            key={key}
            label={part.label}
            value={custom ? "" : text}
            placeholder={custom ? F.custom : undefined}
            options={choices.map(c => ({ value: c.value, label: c.label }))}
            disabled={disabled}
            onChange={next => pick(part, next)}
          />
        );
      }
      case "toggle":
        return (
          <Switch
            key={key}
            label={part.label}
            checked={text === "true"}
            disabled={disabled}
            onChange={checked => pick(part, checked ? "true" : "false")}
          />
        );
      case "number":
        return (
          <div key={key} className="ally-field">
            <label className="ally-field__label" htmlFor={partId}>
              {part.label}
            </label>
            <Input
              id={partId}
              type="number"
              value={text}
              min={part.min}
              max={part.max}
              disabled={disabled}
              onChange={event => type(part, event.target.value)}
              onBlur={() => leave(part)}
            />
          </div>
        );
      case "long":
      case "lines":
        return (
          <div key={key} className="ally-field">
            <label className="ally-field__label" htmlFor={partId}>
              {part.label}
            </label>
            <Textarea
              id={partId}
              rows={part.kind === "lines" ? 3 : 4}
              value={text}
              disabled={disabled}
              onChange={event => type(part, event.target.value)}
              onBlur={() => leave(part)}
            />
            {part.kind === "lines" && !disabled && <p className="ally-field__hint">{F.lines}</p>}
          </div>
        );
      default:
        return (
          <div key={key} className="ally-field">
            <label className="ally-field__label" htmlFor={partId}>
              {part.label}
            </label>
            <Input
              id={partId}
              value={text}
              disabled={disabled}
              onChange={event => type(part, event.target.value)}
              onBlur={() => leave(part)}
              onKeyDown={event => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  leave(part);
                }
              }}
            />
          </div>
        );
    }
  };

  const statusText =
    status === "saving"
      ? F.saving
      : status === "saved"
        ? F.saved
        : status === "changed"
          ? H.changed
          : "";
  const confirming = typeof status === "object" && "confirm" in status ? status.confirm : null;

  return (
    <div
      ref={box}
      className="ally-ws__field ally-ws__lever"
      data-field={field.name}
      data-testid={`ws-field-${field.name}`}
      role="group"
      aria-label={field.label}
    >
      {/* FIX-14DEC 6 (UI11): with no name of its own here (its one part carries it), the head's
          "?" and tags go at the end of that part's label line, not on a line of their own. */}
      <div
        className={`ally-ws__field-head${!single && !echoed ? "" : " ally-ws__field-head--bare"}`}
      >
        {!single && !echoed && <span className="ally-label">{field.label}</span>}
        {field.pending && <span className="ally-badge ally-ws__tag">{F.waiting}</span>}
        {field.staged && !field.pending && <Help text={F.stagedHint} />}
        {field.confirm && (
          <>
            <span className="ally-ws__tag ally-ws__tag--quiet">{F.asksFirst}</span>
            <Help text={F.asksFirstHint} />
          </>
        )}
      </div>
      <div className="ally-ws__lever-parts">{parts.map(control)}</div>
      {suggestion && (
        <div className="ally-ws__suggested" data-testid={`ws-suggested-${field.name}`}>
          <p className="ally-small ally-ws__hint">{F.suggested(suggestion.why)}</p>
          {single && !disabled && (
            <Button
              variant="ghost"
              onClick={() => {
                setTexts(now => ({ ...now, [keyOf(parts[0])]: suggestion.value }));
                void commit(parts[0], suggestion.value);
              }}
            >
              {F.keepSuggested}
            </Button>
          )}
        </div>
      )}
      {disabledReason && <p className="ally-small ally-ws__hint">{disabledReason}</p>}
      <p className="ally-small ally-ws__status" aria-live="polite">
        {statusText}
      </p>

      {confirming && (
        <div className="ally-ws__confirm" role="alertdialog" aria-label={F.confirm(field.label)}>
          <p className="ally-small">{F.confirm(field.label)}</p>
          <div className="ally-btn-row">
            <Button
              variant="primary"
              onClick={() => {
                const part = parts.find(p => keyOf(p) === confirming.key);
                if (part) void commit(part, confirming.text, true);
              }}
            >
              {F.confirmYes}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setTexts(textsOf(parts, current));
                setTyping(null);
                setStatus("idle");
              }}
            >
              {F.confirmNo}
            </Button>
          </div>
        </div>
      )}
      {typeof status === "object" && "error" in status && (
        <p className="ally-error ally-small" role="alert">
          {status.error}
        </p>
      )}
    </div>
  );
};
