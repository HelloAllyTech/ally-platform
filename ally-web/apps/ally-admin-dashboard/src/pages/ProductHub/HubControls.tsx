import React from "react";

import {
  Button as DsButton,
  Checkbox as DsCheckbox,
  Dialog,
  Field,
  Input,
  Select as DsSelect,
  Skeleton,
  Tag as DsTag,
  Textarea,
  type TagTone,
} from "@ally-ui-mono/design-system";
import {
  Checkbox as OldCheckbox,
  InlineLoading as OldInlineLoading,
  Modal as OldModal,
  Select as OldSelect,
  Tag as OldTag,
  TextArea as OldTextArea,
  TextInput as OldTextInput,
} from "@ally-ui-mono/ui-shared";
import { useDesignSystemV2 } from "@hooks/useDesignSystemV2";

/**
 * The Hub's form controls. They take the old controls' props, so a Hub file only changes its
 * import; with the `design_system_v2` toggle on they draw the design-system control instead
 * (label above, hairline border, no extra classes). Gone when the toggle is promoted.
 */

type Text = Record<string, unknown> & {
  id?: string;
  labelText?: React.ReactNode;
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  rows?: number;
  helperText?: React.ReactNode;
  invalid?: boolean;
  invalidText?: React.ReactNode;
  onChange?: React.ChangeEventHandler<HTMLInputElement & HTMLTextAreaElement>;
};

const asText = (n: React.ReactNode): string | undefined =>
  typeof n === "string" ? n : typeof n === "number" ? String(n) : undefined;

// No `id`: the Field gives its control one, and that is what its label points at.
const pick = (p: Text) => ({
  value: p.value,
  placeholder: p.placeholder,
  disabled: p.disabled,
  maxLength: p.maxLength,
  onChange: p.onChange,
});

export const TextInput: React.FC<React.ComponentProps<typeof OldTextInput>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as Text;
  const label = asText(p.labelText);
  if (!v2 || label === undefined) return <OldTextInput {...props} />;
  return (
    <Field
      label={label}
      hint={asText(p.helperText)}
      error={p.invalid ? (asText(p.invalidText) ?? "Check this field") : undefined}
    >
      <Input {...pick(p)} />
    </Field>
  );
};

export const TextArea: React.FC<React.ComponentProps<typeof OldTextArea>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as Text;
  const label = asText(p.labelText);
  if (!v2 || label === undefined) return <OldTextArea {...props} />;
  return (
    <Field
      label={label}
      hint={asText(p.helperText)}
      error={p.invalid ? (asText(p.invalidText) ?? "Check this field") : undefined}
    >
      <Textarea {...pick(p)} rows={p.rows} />
    </Field>
  );
};

export const Checkbox: React.FC<React.ComponentProps<typeof OldCheckbox>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as {
    labelText?: React.ReactNode;
    checked?: boolean;
    defaultChecked?: boolean;
    disabled?: boolean;
    onChange?: (e: unknown, state: { checked: boolean; id: string }) => void;
    id?: string;
  };
  if (!v2 || p.labelText === undefined) return <OldCheckbox {...props} />;
  return (
    <DsCheckbox
      label={p.labelText}
      checked={p.checked}
      defaultChecked={p.defaultChecked}
      disabled={p.disabled}
      onCheckedChange={checked => p.onChange?.(undefined, { checked, id: p.id ?? "" })}
    />
  );
};

// Carbon's tag colours in the design system's words: green is good, red is bad, the cool colours
// are the accent, everything else is quiet.
const TONE: Record<string, TagTone> = {
  green: "success",
  red: "danger",
  magenta: "danger",
  blue: "accent",
  cyan: "accent",
  teal: "accent",
  purple: "accent",
  "warm-gray": "warning",
};

export const Tag: React.FC<React.ComponentProps<typeof OldTag>> = props => {
  const v2 = useDesignSystemV2();
  if (!v2) return <OldTag {...props} />;
  const { type, children } = props as { type?: string; children?: React.ReactNode };
  return <DsTag tone={TONE[type ?? ""] ?? "neutral"}>{children}</DsTag>;
};

// Radix selects cannot hold an empty value, and the Hub uses "" for "nothing chosen yet" (an "Add
// person…" row, a "Choose a tag" row), so it travels as a stand-in and is turned back on the way out.
const EMPTY = "__empty__";

/**
 * The Hub's select. Carbon style: `SelectItem` children with `value` and `text`, and an `onChange`
 * that reads `event.target.value`. With the toggle on it draws the design-system select and calls
 * `onChange` with the same shape, so the page's handler is untouched. `hideLabel` keeps the label
 * for screen readers only.
 */
export const Select: React.FC<React.ComponentProps<typeof OldSelect>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as {
    id?: string;
    labelText?: React.ReactNode;
    hideLabel?: boolean;
    value?: string;
    disabled?: boolean;
    children?: React.ReactNode;
    onChange?: (e: { target: { value: string } }) => void;
  };
  const label = asText(p.labelText);
  if (!v2 || label === undefined) return <OldSelect {...props} />;
  const options = React.Children.toArray(p.children).flatMap(c =>
    React.isValidElement(c)
      ? [
          {
            value: String((c.props as { value?: string }).value ?? ""),
            label: String((c.props as { text?: string }).text ?? ""),
            disabled: Boolean((c.props as { disabled?: boolean }).disabled),
          },
        ]
      : [],
  );
  const select = (
    <DsSelect
      id={p.id}
      aria-label={label}
      disabled={p.disabled}
      value={p.value === "" ? EMPTY : p.value}
      options={options.map(o => ({ ...o, value: o.value === "" ? EMPTY : o.value }))}
      onValueChange={v => p.onChange?.({ target: { value: v === EMPTY ? "" : v } })}
    />
  );
  return p.hideLabel ? select : <Field label={label}>{select}</Field>;
};

/** The Hub's loading line: a quiet skeleton with the words kept for screen readers. */
export const InlineLoading: React.FC<React.ComponentProps<typeof OldInlineLoading>> = props => {
  const v2 = useDesignSystemV2();
  if (!v2) return <OldInlineLoading {...props} />;
  const words = asText((props as { description?: React.ReactNode }).description) ?? "Loading";
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{words}</span>
      <Skeleton lines={1} />
    </div>
  );
};

/**
 * The Hub's dialog. Carbon style props in (`modalHeading`, `primaryButtonText`, `onRequestSubmit`,
 * `onRequestClose`...), the design-system dialog out when the toggle is on, with its two buttons
 * in the footer. Dialogs are for confirming; this one keeps its size and fields as given.
 */
export const Modal: React.FC<React.ComponentProps<typeof OldModal>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as {
    open?: boolean;
    modalHeading?: React.ReactNode;
    modalLabel?: React.ReactNode;
    primaryButtonText?: React.ReactNode;
    secondaryButtonText?: React.ReactNode;
    primaryButtonDisabled?: boolean;
    passiveModal?: boolean;
    danger?: boolean;
    onRequestSubmit?: () => void;
    onRequestClose?: () => void;
    onSecondarySubmit?: () => void;
    children?: React.ReactNode;
  };
  const title = asText(p.modalHeading);
  if (!v2 || title === undefined) return <OldModal {...props} />;
  return (
    <Dialog
      open={Boolean(p.open)}
      onOpenChange={o => {
        if (!o) p.onRequestClose?.();
      }}
      title={title}
      description={asText(p.modalLabel)}
      footer={
        p.passiveModal ? undefined : (
          <>
            {p.secondaryButtonText !== undefined && (
              <DsButton variant="secondary" onClick={p.onSecondarySubmit ?? p.onRequestClose}>
                {p.secondaryButtonText}
              </DsButton>
            )}
            <DsButton
              variant={p.danger ? "danger" : "primary"}
              disabled={p.primaryButtonDisabled}
              onClick={p.onRequestSubmit}
            >
              {p.primaryButtonText}
            </DsButton>
          </>
        )
      }
    >
      {p.children}
    </Dialog>
  );
};
