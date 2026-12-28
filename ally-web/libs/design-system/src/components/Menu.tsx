import type { ReactNode } from "react";

import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";

import { cx } from "../lib/cx";

export interface MenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

/** Actions menu. `trigger` must be a single focusable element (usually a Button). */
export function Menu({ trigger, items }: { trigger: ReactNode; items: MenuItem[] }) {
  return (
    <DropdownPrimitive.Root>
      <DropdownPrimitive.Trigger asChild>{trigger}</DropdownPrimitive.Trigger>
      <DropdownPrimitive.Portal>
        <DropdownPrimitive.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className="z-50 min-w-44 rounded-ds-control border border-ds-line bg-ds-surface p-ds-1 shadow-ds-float"
        >
          {items.map(i => (
            <DropdownPrimitive.Item
              key={i.id}
              disabled={i.disabled}
              onSelect={i.onSelect}
              className={cx(
                "ds-type-body-compact flex cursor-pointer items-center gap-ds-2 rounded-ds-sm px-ds-2 py-ds-2 outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-ds-sunken",
                i.danger ? "text-ds-danger" : "text-ds-ink",
              )}
            >
              {i.icon}
              {i.label}
            </DropdownPrimitive.Item>
          ))}
        </DropdownPrimitive.Content>
      </DropdownPrimitive.Portal>
    </DropdownPrimitive.Root>
  );
}
