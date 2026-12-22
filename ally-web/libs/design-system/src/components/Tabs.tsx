import type { ReactNode } from "react";

import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cx } from "../lib/cx";

export interface TabItem {
  value: string;
  label: ReactNode;
  content: ReactNode;
  disabled?: boolean;
}
export interface TabsProps {
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** "segmented" is for switching a view of the same data; "underline" for sections of a page. */
  variant?: "underline" | "segmented";
  label: string;
}

export function Tabs({ items, variant = "underline", label, ...rest }: TabsProps) {
  const seg = variant === "segmented";
  return (
    <TabsPrimitive.Root defaultValue={rest.value ?? rest.defaultValue ?? items[0]?.value} {...rest}>
      <TabsPrimitive.List
        aria-label={label}
        className={cx(
          "flex",
          seg
            ? "w-fit gap-ds-1 rounded-ds-control bg-ds-sunken p-ds-1"
            : "gap-ds-5 border-b border-ds-line",
        )}
      >
        {items.map(t => (
          <TabsPrimitive.Trigger
            key={t.value}
            value={t.value}
            disabled={t.disabled}
            className={cx(
              "ds-type-label text-ds-muted transition-[color,background-color,box-shadow] duration-ds-base ease-ds-liquid disabled:opacity-50",
              "hover:text-ds-ink data-[state=active]:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent",
              seg
                ? "rounded-ds-sm px-ds-3 py-ds-1 data-[state=active]:bg-ds-surface"
                : "-mb-px border-b-2 border-transparent pb-ds-2 data-[state=active]:border-ds-accent",
            )}
          >
            {t.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {items.map(t => (
        <TabsPrimitive.Content
          key={t.value}
          value={t.value}
          className="pt-ds-4 focus-visible:outline-none"
        >
          {t.content}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  );
}
