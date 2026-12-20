import React from "react";

import {
  Checkbox as DsCheckbox,
  Field,
  Input,
  Tag as DsTag,
  Textarea,
  type TagTone,
} from "@ally-ui-mono/design-system";
import {
  Checkbox as OldCheckbox,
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
