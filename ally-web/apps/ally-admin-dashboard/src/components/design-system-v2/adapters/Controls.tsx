import React from "react";

import {
  Button as DsButton,
  Checkbox as DsCheckbox,
  Dialog,
  Field,
  Input,
  Menu as DsMenu,
  Select as DsSelect,
  Skeleton,
  Switch as DsSwitch,
  Tabs as DsTabs,
  Tag as DsTag,
  Textarea,
  Tooltip as DsTooltip,
  TooltipProvider,
  type TagTone,
} from "@ally-ui-mono/design-system";
import {
  CarbonDropdown as OldDropdown,
  Checkbox as OldCheckbox,
  InlineLoading as OldInlineLoading,
  Modal as OldModal,
  OverflowMenu as OldOverflowMenu,
  OverflowMenuItem as OldOverflowMenuItem,
  Select as OldSelect,
  CarbonToggle as OldToggle,
  ContentSwitcher as OldContentSwitcher,
  Tag as OldTag,
  TextArea as OldTextArea,
  TextInput as OldTextInput,
  Tooltip as OldTooltip,
} from "@ally-ui-mono/ui-shared";
import { useDesignSystemV2 } from "@hooks/useDesignSystemV2";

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
    <Wrap className={p.className}>
      <Field
        label={p.labelText as string}
        hint={asText(p.helperText)}
        error={p.invalid ? (asText(p.invalidText) ?? "Check this field") : undefined}
      >
        <Input {...passAttrs(p, TEXT_PASS)} />
      </Field>
    </Wrap>
  );
};

export const TextArea: React.FC<React.ComponentProps<typeof OldTextArea>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as Text;
  if (!v2 || !textOk(p)) return <OldTextArea {...props} />;
  return (
    <Wrap className={p.className}>
      <Field
        label={p.labelText as string}
        hint={asText(p.helperText)}
        error={p.invalid ? (asText(p.invalidText) ?? "Check this field") : undefined}
      >
        <Textarea {...(passAttrs(p, TEXT_PASS) as object)} rows={p.rows} />
      </Field>
    </Wrap>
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
    className?: string;
  };
  if (
    !v2 ||
    typeof p.labelText !== "string" ||
    !supports(p as Record<string, unknown>, [
      "id",
      "labelText",
      "checked",
      "defaultChecked",
      "disabled",
      "onChange",
      "className",
    ])
  )
    return <OldCheckbox {...props} />;
  return (
    <Wrap className={p.className}>
      <DsCheckbox
        label={p.labelText}
        checked={p.checked}
        defaultChecked={p.defaultChecked}
        disabled={p.disabled}
        onCheckedChange={checked => p.onChange?.(undefined, { checked, id: p.id ?? "" })}
      />
    </Wrap>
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
  if (!v2 || !supports(props as Record<string, unknown>, ["type", "children", "size"]))
    return <OldTag {...props} />;
  const { type, children } = props as { type?: string; children?: React.ReactNode };
  return <DsTag tone={TONE[type ?? ""] ?? "neutral"}>{children}</DsTag>;
};

// Radix selects cannot hold an empty value, and screens use "" for "nothing chosen yet" (an "Add
// person…" row, a "Choose a tag" row), so it travels as a stand-in and is turned back on the way out.
const EMPTY = "__empty__";

/**
 * The admin's select. Carbon style: `SelectItem` children with `value` and `text`, and an `onChange`
 * that reads `event.target.value`. With the toggle on it draws the design-system select and calls
 * `onChange` with the same shape, so the page's handler is untouched. `hideLabel` keeps the label
 * for screen readers only. Uncontrolled selects and unusual children keep the old select.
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
    className?: string;
    onChange?: (e: { target: { value: string } }) => void;
  };
  const kids = React.Children.toArray(p.children);
  const kidsOk = kids.every(
    c => React.isValidElement(c) && typeof (c.props as { text?: unknown }).text === "string",
  );
  if (
    !v2 ||
    typeof p.labelText !== "string" ||
    typeof p.value !== "string" ||
    !kidsOk ||
    !supports(p as Record<string, unknown>, [
      "id",
      "labelText",
      "hideLabel",
      "value",
      "disabled",
      "children",
      "onChange",
      "size",
      "light",
      "className",
    ])
  )
    return <OldSelect {...props} />;
  const label = p.labelText;
  const options = kids.flatMap(c =>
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
  return (
    <Wrap className={p.className}>
      {p.hideLabel ? select : <Field label={label}>{select}</Field>}
    </Wrap>
  );
};

/** The admin's loading line: a quiet skeleton with the words kept for screen readers. */
export const InlineLoading: React.FC<React.ComponentProps<typeof OldInlineLoading>> = props => {
  const v2 = useDesignSystemV2();
  const q = props as Record<string, unknown>;
  if (
    !v2 ||
    !supports(q, ["description", "status"]) ||
    (q.status !== undefined && q.status !== "active")
  )
    return <OldInlineLoading {...props} />;
  const words = asText((props as { description?: React.ReactNode }).description) ?? "Loading";
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{words}</span>
      <Skeleton lines={1} />
    </div>
  );
};

/**
 * The admin's dialog. Carbon style props in (`modalHeading`, `primaryButtonText`,
 * `onRequestSubmit`, `onRequestClose`...), the design-system dialog out when the toggle is on, with
 * its two buttons in the footer. A dialog with other props keeps the old one.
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
  if (
    !v2 ||
    title === undefined ||
    !supports(p as Record<string, unknown>, [
      "open",
      "modalHeading",
      "modalLabel",
      "primaryButtonText",
      "secondaryButtonText",
      "primaryButtonDisabled",
      "passiveModal",
      "danger",
      "onRequestSubmit",
      "onRequestClose",
      "onSecondarySubmit",
      "children",
      "size",
      "closeButtonLabel",
    ])
  )
    return <OldModal {...props} />;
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

const DROPDOWN_ALLOWED = [
  "id",
  "items",
  "itemToString",
  "selectedItem",
  "onChange",
  "titleText",
  "label",
  "size",
  "disabled",
  "className",
  "hideLabel",
] as const;

/**
 * The old Carbon dropdown, drawn as the design-system select when the toggle is on. Takes a short
 * list (fewer than 8 items, the library's own limit for a plain select), a text title and a
 * controlled selection; anything else keeps the old one.
 */
export const Dropdown = (<ItemType,>(props: React.ComponentProps<typeof OldDropdown<ItemType>>) => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as {
    id?: string;
    items?: unknown[];
    itemToString?: (item: unknown) => string;
    selectedItem?: unknown;
    onChange?: (change: { selectedItem: unknown }) => void;
    titleText?: unknown;
    label?: unknown;
    hideLabel?: boolean;
    disabled?: boolean;
    className?: string;
  };
  const items = p.items;
  if (
    !v2 ||
    !Array.isArray(items) ||
    items.length === 0 ||
    items.length >= 8 ||
    !p.onChange ||
    "selectedItem" in p === false ||
    (p.titleText !== undefined && typeof p.titleText !== "string") ||
    (p.label !== undefined && typeof p.label !== "string") ||
    !supports(p as Record<string, unknown>, DROPDOWN_ALLOWED)
  )
    return <OldDropdown {...props} />;
  const text = (item: unknown): string => (p.itemToString ? p.itemToString(item) : String(item));
  const labels = items.map(text);
  if (new Set(labels).size !== labels.length || labels.some(l => l === ""))
    return <OldDropdown {...props} />;
  const selected = items.findIndex(i => i === p.selectedItem);
  const select = (
    <DsSelect
      id={p.id}
      aria-label={typeof p.titleText === "string" ? p.titleText : (p.label as string | undefined)}
      disabled={p.disabled}
      placeholder={typeof p.label === "string" ? p.label : undefined}
      value={selected < 0 ? "" : String(selected)}
      options={labels.map((label, i) => ({ value: String(i), label }))}
      onValueChange={v => p.onChange?.({ selectedItem: items[Number(v)] })}
    />
  );
  return (
    <Wrap className={p.className}>
      {typeof p.titleText === "string" && !p.hideLabel ? (
        <Field label={p.titleText}>{select}</Field>
      ) : (
        select
      )}
    </Wrap>
  );
}) as typeof OldDropdown;

const TOGGLE_ALLOWED = [
  "id",
  "size",
  "labelText",
  "labelA",
  "labelB",
  "toggled",
  "defaultToggled",
  "onToggle",
  "disabled",
  "className",
  "aria-label",
] as const;

/**
 * The old Carbon toggle, drawn as the design-system switch when the toggle is on. Needs a text
 * label and a plain on/off; its On/Off captions and size are the library's to decide.
 */
export const Toggle: React.FC<React.ComponentProps<typeof OldToggle>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as Record<string, unknown>;
  if (!v2 || !supports(p, TOGGLE_ALLOWED) || typeof p.labelText !== "string") {
    return <OldToggle {...props} />;
  }
  // No visible label: the switch is named by its aria-label (read aloud, not drawn). With neither
  // (or with state captions the library does not draw) the old toggle stays.
  const aria = typeof p["aria-label"] === "string" ? (p["aria-label"] as string) : "";
  if (p.labelText === "" && (aria === "" || p.labelA || p.labelB)) return <OldToggle {...props} />;
  return (
    <Wrap className={p.className}>
      <DsSwitch
        label={p.labelText === "" ? <span className="sr-only">{aria}</span> : p.labelText}
        checked={p.toggled === undefined ? undefined : Boolean(p.toggled)}
        defaultChecked={p.defaultToggled === undefined ? undefined : Boolean(p.defaultToggled)}
        disabled={Boolean(p.disabled)}
        onCheckedChange={p.onToggle as ((checked: boolean) => void) | undefined}
      />
    </Wrap>
  );
};

const SWITCHER_ALLOWED = [
  "size",
  "selectedIndex",
  "onChange",
  "children",
  "className",
  "aria-label",
] as const;

/**
 * The old Carbon content switcher, drawn as the design-system segmented control when the toggle is
 * on. Each child must be a `Switch` with a text `name` and `text` and no label of its own; the
 * old `onChange` payload (`name`, `index`, `text`) is kept. The panels stay where the screen
 * draws them, so the library control gets no panel content.
 */
export const ContentSwitcher: React.FC<React.ComponentProps<typeof OldContentSwitcher>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as {
    selectedIndex?: number;
    onChange?: (e: { name: string; index: number; text: string }) => void;
    children?: React.ReactNode;
    className?: string;
    "aria-label"?: string;
  };
  const kids = React.Children.toArray(p.children);
  const switches = kids.flatMap(c =>
    React.isValidElement(c)
      ? [
          c.props as {
            name?: unknown;
            text?: unknown;
            disabled?: boolean;
            "aria-label"?: string;
          },
        ]
      : [],
  );
  const ok =
    kids.length > 0 &&
    switches.length === kids.length &&
    switches.every(
      s =>
        typeof s.name === "string" &&
        s.name !== "" &&
        typeof s.text === "string" &&
        s["aria-label"] === undefined,
    ) &&
    new Set(switches.map(s => s.name)).size === switches.length &&
    typeof p.selectedIndex === "number" &&
    p.selectedIndex >= 0 &&
    p.selectedIndex < switches.length;
  if (!v2 || !ok || !supports(p as Record<string, unknown>, SWITCHER_ALLOWED))
    return <OldContentSwitcher {...props} />;
  return (
    <Wrap className={p.className}>
      <DsTabs
        variant="segmented"
        label={p["aria-label"] ?? "View"}
        value={String(switches[p.selectedIndex as number].name)}
        onValueChange={name => {
          const index = switches.findIndex(s => s.name === name);
          p.onChange?.({ name, index, text: String(switches[index]?.text ?? "") });
        }}
        items={switches.map(s => ({
          value: String(s.name),
          label: String(s.text),
          disabled: s.disabled,
          content: null,
        }))}
      />
    </Wrap>
  );
};

const MENU_ALLOWED = [
  "size",
  "flipped",
  "align",
  "renderIcon",
  "iconDescription",
  "children",
] as const;
const MENU_ITEM_ALLOWED = ["itemText", "onClick", "disabled", "isDelete"] as const;

/** The menu's items, looking through fragments and lists; undefined if any child is not a plain item. */
const menuItems = (children: React.ReactNode): React.ReactElement[] | undefined => {
  const out: React.ReactElement[] = [];
  let ok = true;
  const walk = (n: React.ReactNode) => {
    React.Children.forEach(n, c => {
      if (!React.isValidElement(c)) return;
      if (c.type === React.Fragment)
        return walk((c.props as { children?: React.ReactNode }).children);
      if (c.type === OldOverflowMenuItem) out.push(c);
      else ok = false;
    });
  };
  walk(children);
  return ok && out.length > 0 ? out : undefined;
};

/**
 * The old Carbon overflow menu, drawn as the design-system menu (a quiet icon button that opens a
 * list) when the toggle is on. Needs an icon, a text label, and plain items (text, click, disabled,
 * delete); a custom class or anything else keeps the old menu.
 */
export const OverflowMenu: React.FC<React.ComponentProps<typeof OldOverflowMenu>> = props => {
  const v2 = useDesignSystemV2();
  const p = props as unknown as {
    renderIcon?: React.ElementType;
    iconDescription?: string;
    children?: React.ReactNode;
    "aria-label"?: string;
  };
  const items = v2 ? menuItems(p.children) : undefined;
  const label = p["aria-label"] ?? p.iconDescription;
  const Icon = p.renderIcon;
  if (
    !v2 ||
    !items ||
    !Icon ||
    typeof label !== "string" ||
    !supports(p as Record<string, unknown>, MENU_ALLOWED) ||
    !items.every(i => {
      const q = i.props as { itemText?: unknown; onClick?: (...a: unknown[]) => void };
      return (
        typeof q.itemText === "string" &&
        (q.onClick === undefined || q.onClick.length === 0) &&
        supports(q as Record<string, unknown>, MENU_ITEM_ALLOWED)
      );
    })
  )
    return <OldOverflowMenu {...props} />;
  return (
    <DsMenu
      trigger={
        <DsButton
          variant="ghost"
          size="sm"
          iconOnly
          aria-label={label}
          icon={<Icon size={16} aria-hidden />}
        />
      }
      items={items.map((i, n) => {
        const q = i.props as {
          itemText: string;
          onClick?: () => void;
          disabled?: boolean;
          isDelete?: boolean;
        };
        return {
          id: String(i.key ?? n),
          label: q.itemText,
          onSelect: () => q.onClick?.(),
          danger: q.isDelete,
          disabled: q.disabled,
        };
      })}
    />
  );
};

const TOOLTIP_ALLOWED = ["label", "align", "autoAlign", "children"] as const;

/**
 * The old Carbon tooltip, drawn as the design-system tooltip when the toggle is on. It needs a text
 * label and one plain element (button, span...) that is not disabled: a disabled control never
 * fires hover, so those keep the old tooltip. The preferred side is the library's own.
 */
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
    <TooltipProvider>
      <DsTooltip label={p.label}>{child}</DsTooltip>
    </TooltipProvider>
  );
};
