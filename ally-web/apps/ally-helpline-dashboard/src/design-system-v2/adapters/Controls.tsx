import React from "react";

import {
  Field,
  Input,
  Textarea,
  Tooltip as DsTooltip,
  TooltipProvider,
} from "@ally-ui-mono/design-system";
import {
  TextArea as OldTextArea,
  TextInput as OldTextInput,
  Tooltip as OldTooltip,
} from "@ally-ui-mono/ui-shared";

import { DesignSystemV2Scope } from "../DesignSystemV2Scope";
import { useDesignSystemV2 } from "../useDesignSystemV2";

/**
 * The helpline's form controls and tooltip. They take the old controls' props, so a screen only
 * changes its import; with the helpline's new look on they draw the design-system control instead.
 * Anything the library cannot draw yet keeps the old control. Gone when the old look is deleted.
 */

/**
 * The Hub's form controls. They take the old controls' props, so a Hub file only changes its
 * import; with the `design_system_v2` toggle on they draw the design-system control instead
 * (label above, hairline border, no extra classes). Gone when the toggle is promoted.
 */

type Text = Record<string, unknown> & {
  className?: string;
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

/**
 * True when every prop is one the new control understands (or an aria-/data- attribute, which is
 * passed through). Anything else (a ref, an icon, a render prop...) keeps the old control, so
 * widening an adapter to the whole admin never drops behaviour a screen relies on.
 */
const supports = (props: Record<string, unknown>, allowed: readonly string[]): boolean =>
  Object.keys(props).every(
    k => allowed.includes(k) || k.startsWith("aria-") || k.startsWith("data-"),
  );
const passAttrs = (props: Record<string, unknown>, names: readonly string[]) =>
  Object.fromEntries(
    Object.entries(props).filter(
      ([k, v]) =>
        v !== undefined && (names.includes(k) || k.startsWith("aria-") || k.startsWith("data-")),
    ),
  );
/** Keeps the old control's margin and width classes around the new one. */
const Wrap: React.FC<{ className?: unknown; children: React.ReactNode }> = ({
  className,
  children,
}) =>
  typeof className === "string" && className.trim() ? (
    <div className={className}>{children}</div>
  ) : (
    <>{children}</>
  );

const TEXT_ALLOWED = [
  "id",
  "labelText",
  "helperText",
  "invalid",
  "invalidText",
  "value",
  "defaultValue",
  "placeholder",
  "disabled",
  "maxLength",
  "rows",
  "onChange",
  "onBlur",
  "onFocus",
  "onKeyDown",
  "name",
  "type",
  "autoComplete",
  "readOnly",
  "required",
  "min",
  "max",
  "step",
  "size",
  "light",
  "className",
] as const;
const TEXT_PASS = [
  "value",
  "defaultValue",
  "placeholder",
  "disabled",
  "maxLength",
  "onChange",
  "onBlur",
  "onFocus",
  "onKeyDown",
  "name",
  "type",
  "autoComplete",
  "readOnly",
  "min",
  "max",
  "step",
] as const;
const textOk = (p: Record<string, unknown>): boolean =>
  supports(p, TEXT_ALLOWED) &&
  typeof p.labelText === "string" &&
  (p.helperText === undefined || typeof p.helperText === "string") &&
  (p.invalidText === undefined || typeof p.invalidText === "string") &&
  (p.type === undefined ||
    ["text", "number", "email", "url", "tel", "password", "search"].includes(String(p.type)));

export const TextInput: React.FC<React.ComponentProps<typeof OldTextInput>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as Text;
  if (!v2 || !textOk(p)) return <OldTextInput {...props} />;
  return (
    <DesignSystemV2Scope>
      <Wrap className={p.className}>
        <Field
          label={p.labelText as string}
          hint={asText(p.helperText)}
          error={p.invalid ? (asText(p.invalidText) ?? "Check this field") : undefined}
        >
          <Input {...passAttrs(p, TEXT_PASS)} />
        </Field>
      </Wrap>
    </DesignSystemV2Scope>
  );
};

export const TextArea: React.FC<React.ComponentProps<typeof OldTextArea>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as Text;
  if (!v2 || !textOk(p)) return <OldTextArea {...props} />;
  return (
    <DesignSystemV2Scope>
      <Wrap className={p.className}>
        <Field
          label={p.labelText as string}
          hint={asText(p.helperText)}
          error={p.invalid ? (asText(p.invalidText) ?? "Check this field") : undefined}
        >
          <Textarea {...(passAttrs(p, TEXT_PASS) as object)} rows={p.rows} />
        </Field>
      </Wrap>
    </DesignSystemV2Scope>
  );
};

const TOOLTIP_ALLOWED = ["label", "align", "autoAlign", "children"] as const;

/** Needs a text label and one plain, enabled element; anything else keeps the old tooltip. */
export const Tooltip: React.FC<React.ComponentProps<typeof OldTooltip>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as { label?: unknown; children?: React.ReactNode };
  const child = p.children;
  if (
    !v2 ||
    typeof p.label !== "string" ||
    p.label === "" ||
    !React.isValidElement(child) ||
    typeof child.type !== "string" ||
    (child.props as { disabled?: boolean }).disabled ||
    !supports(p as Record<string, unknown>, TOOLTIP_ALLOWED)
  )
    return <OldTooltip {...props} />;
  return (
    <DesignSystemV2Scope>
      <TooltipProvider>
        <DsTooltip label={p.label}>{child}</DsTooltip>
      </TooltipProvider>
    </DesignSystemV2Scope>
  );
};
