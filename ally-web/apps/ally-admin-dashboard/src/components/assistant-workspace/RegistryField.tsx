import React, { useEffect, useId, useRef, useState } from "react";

import {
  Button,
  Dropdown,
  HelpPopover,
  Input,
  Switch,
  Textarea,
} from "@ally-ui-mono/design-system";
import type { AssistantConfigField } from "@types";

import { WS } from "./copy";
import {
  InvalidFieldText,
  choiceHelp,
  choiceLabel,
  choicesOf,
  fromText as fromTextOf,
  isLanguageField,
  kindOf,
  toLanguageCodes,
  toLanguageWords,
  toText as toTextOf,
} from "./fieldValue";

const F = WS.form;
const H = WS.held;

/** A help tooltip for a non-obvious control (ally-web convention). */
export const Help: React.FC<{ text: string }> = ({ text }) => <HelpPopover>{text}</HelpPopover>;

/** What a save said back, as the field needs it. */
export type SaveOutcome =
  | { status: "saved"; version: string; value: unknown }
  | { status: "stale"; value: unknown; version: string }
  | { status: "confirm" }
  | { status: "refused"; message: string }
  | { status: "failed" };

/**
 * One setting in the workspace form, driven by its config-registry row (book plan P6).
 *
 * Saves when you leave the field (or pick a choice). A change that arrives from the copilot or a
 * teammate while you are typing never replaces your text (story C9): it is held as a suggestion
 * with Use and Dismiss. Otherwise the new value replaces the old one and a short note says so.
 */
export const RegistryField: React.FC<{
  field: AssistantConfigField;
  /** Why it can't be changed here, if it can't. */
  disabledReason: string | null;
  save: (value: unknown, version: string, confirmed?: boolean) => Promise<SaveOutcome>;
  /** The field to put focus on (a chip or the copilot named it). */
  focusRequest?: number;
}> = ({ field, disabledReason, save, focusRequest }) => {
  const id = useId();
  const kind = kindOf(field);
  // TE1 Stop 1 fix: languages read as words (English, Hindi), saved as codes.
  const languages = isLanguageField(field.name);
  const toText = (k: typeof kind, value: unknown) =>
    toTextOf(k, languages ? toLanguageWords(value) : value);
  const fromText = (k: typeof kind, value: string) =>
    languages ? toLanguageCodes(fromTextOf(k, value)) : fromTextOf(k, value);
  const [text, setText] = useState(() => toText(kind, field.value));
  const [base, setBase] = useState(field.version);
  const [dirty, setDirty] = useState(false);
  const [held, setHeld] = useState<{ value: unknown; version: string } | null>(null);
  const [kept, setKept] = useState(false);
  const [status, setStatus] = useState<
    "idle" | "saving" | "saved" | "confirm" | "changed" | { error: string }
  >("idle");
  const box = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // A newer value from the server (the copilot, a teammate, Undo).
  useEffect(() => {
    if (field.version === base) return;
    if (dirtyRef.current) {
      setHeld({ value: field.value, version: field.version });
      return;
    }
    setText(toText(kind, field.value));
    setBase(field.version);
    setHeld(null);
    setStatus("changed");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.version]);

  useEffect(() => {
    if (!focusRequest) return;
    box.current?.scrollIntoView?.({ block: "center" });
    box.current?.focus();
  }, [focusRequest]);

  const commit = async (nextText = text, confirmed = false) => {
    let value: unknown;
    try {
      value = fromText(kind, nextText);
    } catch (error) {
      if (error instanceof InvalidFieldText) setStatus({ error: F.invalidJson });
      return;
    }
    setStatus("saving");
    const outcome = await save(value, base, confirmed);
    switch (outcome.status) {
      case "saved":
        setBase(outcome.version);
        setDirty(false);
        setHeld(null);
        setKept(false);
        setStatus("saved");
        return;
      case "stale":
        setHeld({ value: outcome.value, version: outcome.version });
        setStatus("idle");
        return;
      case "confirm":
        setStatus("confirm");
        return;
      case "refused":
        setStatus({ error: outcome.message });
        return;
      default:
        setStatus({ error: F.failed });
    }
  };

  const onBlur = () => {
    if (dirty && status !== "confirm") void commit();
  };

  const useHeld = () => {
    if (!held) return;
    setText(toText(kind, held.value));
    setBase(held.version);
    setDirty(false);
    setHeld(null);
    setKept(false);
    setStatus("idle");
  };

  const dismissHeld = () => {
    if (!held) return;
    // My text wins: my next save is based on the newer version, so it replaces theirs.
    setBase(held.version);
    setHeld(null);
    setKept(true);
  };

  const disabled = Boolean(disabledReason);
  const describedBy = `${id}-status`;
  const statusText =
    status === "saving"
      ? F.saving
      : status === "saved"
        ? F.saved
        : status === "changed"
          ? H.changed
          : "";

  let control: React.ReactNode;
  if (kind === "choice") {
    // The app's own listbox select, never a native `<select>`. A saved value outside the list
    // (an older free-text one) stays shown, so nothing looks blank, until the person picks one.
    const choices = choicesOf(field);
    const options = choices.map(choice => ({
      value: choice,
      label: choiceLabel(field.name, choice),
    }));
    if (!choices.includes(text)) options.unshift({ value: text, label: text || F.empty });
    control = (
      <Dropdown
        aria-label={field.label}
        value={text}
        options={options}
        disabled={disabled}
        onValueChange={next => {
          setText(next);
          void commit(next);
        }}
      />
    );
  } else if (kind === "toggle") {
    control = (
      <Switch
        label={field.label}
        checked={text === "true"}
        disabled={disabled}
        onCheckedChange={checked => {
          const next = checked ? "true" : "false";
          setText(next);
          void commit(next);
        }}
      />
    );
  } else if (kind === "text") {
    control = (
      <Input
        id={id}
        ref={box}
        value={text}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={event => {
          setText(event.target.value);
          setDirty(true);
          if (typeof status === "object" || status === "changed") setStatus("idle");
        }}
        onBlur={onBlur}
        onKeyDown={event => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (dirty) void commit();
          }
        }}
      />
    );
  } else {
    control = (
      <Textarea
        id={id}
        ref={box}
        mono={kind === "json"}
        value={text}
        rows={kind === "json" ? 5 : kind === "lines" ? 3 : 4}
        disabled={disabled}
        aria-describedby={describedBy}
        spellCheck={kind !== "json"}
        onChange={event => {
          setText(event.target.value);
          setDirty(true);
          if (typeof status === "object" || status === "changed") setStatus("idle");
        }}
        onBlur={onBlur}
      />
    );
  }

  return (
    <div className="ally-ws__field" data-field={field.name} data-testid={`ws-field-${field.name}`}>
      <div className="ally-ws__field-head">
        {/* FIX-14DEC 6 (UI11): a toggle has no label of its own here (the switch carries it), so
            the switch sits in this row; its "?" was alone on a line above it. */}
        {kind === "toggle" && control}
        {kind === "choice" ? (
          <span className="ds-type-label text-ds-muted">{field.label}</span>
        ) : (
          kind !== "toggle" && (
            <label className="ds-type-label text-ds-muted" htmlFor={id}>
              {field.label}
            </label>
          )
        )}
        {field.pending && <span className="ally-badge ally-ws__tag">{F.waiting}</span>}
        {field.staged && !field.pending && <Help text={F.stagedHint} />}
        {field.confirm && (
          <>
            <span className="ally-ws__tag ally-ws__tag--quiet">{F.asksFirst}</span>
            <Help text={F.asksFirstHint} />
          </>
        )}
        {kind === "json" && <Help text={F.advancedHint} />}
      </div>
      {kind !== "toggle" && control}
      {kind === "choice" && choiceHelp(field.name, text) && (
        <p className="ds-type-body-compact text-ds-muted ally-ws__hint">
          {choiceHelp(field.name, text)}
        </p>
      )}
      {kind === "lines" && !disabled && (
        <p className="ds-type-body-compact text-ds-muted ally-ws__hint">{F.lines}</p>
      )}
      {disabledReason && (
        <p className="ds-type-body-compact text-ds-muted ally-ws__hint">{disabledReason}</p>
      )}
      <p
        id={`${id}-status`}
        className="ds-type-body-compact text-ds-muted ally-ws__status"
        aria-live="polite"
      >
        {statusText}
      </p>

      {held && (
        <div className="ally-ws__held" role="group" aria-label={H.heading(H.someone)}>
          <p className="ds-type-body-compact text-ds-muted">{H.heading(H.someone)}</p>
          <p className="ally-ws__held-value">{toText(kind, held.value) || F.empty}</p>
          <div className="ally-btn-row">
            <Button variant="secondary" onClick={useHeld}>
              {H.use}
            </Button>
            <Button variant="ghost" onClick={dismissHeld}>
              {H.dismiss}
            </Button>
          </div>
        </div>
      )}
      {kept && !held && (
        <p className="ds-type-body-compact text-ds-muted ally-ws__hint">{H.kept}</p>
      )}

      {status === "confirm" && (
        <div className="ally-ws__confirm" role="alertdialog" aria-label={F.confirm(field.label)}>
          <p className="ds-type-body-compact text-ds-muted">{F.confirm(field.label)}</p>
          <div className="ally-btn-row">
            <Button variant="primary" onClick={() => void commit(text, true)}>
              {F.confirmYes}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setStatus("idle");
              }}
            >
              {F.confirmNo}
            </Button>
          </div>
        </div>
      )}
      {typeof status === "object" && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {status.error}
        </p>
      )}
    </div>
  );
};
