import type { ReactNode } from "react";

import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cx } from "../lib/cx";
import { useScrollFade } from "../lib/useScrollFade";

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
  /** Fill the parent's height: the active panel takes the rest and scrolls on its own. */
  fill?: boolean;
}

export function Tabs({ items, variant = "underline", label, fill = false, ...rest }: TabsProps) {
  const seg = variant === "segmented";
  const fade = useScrollFade<HTMLDivElement>();
  return (
    <TabsPrimitive.Root
      defaultValue={rest.value ?? rest.defaultValue ?? items[0]?.value}
      className={fill ? "flex h-full flex-col" : undefined}
      {...rest}
    >
      <TabsPrimitive.List
        ref={fade.ref}
        onScroll={fade.onScroll}
        style={fade.style}
        aria-label={label}
        data-segmented={seg || undefined}
        className={cx(
          "flex max-w-full overflow-x-auto",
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
            data-segmented={seg || undefined}
            className={cx(
              "ds-type-label shrink-0 whitespace-nowrap text-ds-muted max-md:inline-flex max-md:min-h-ds-control max-md:items-center transition-[color,background-color,box-shadow] duration-ds-base ease-ds-liquid disabled:opacity-50",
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
          className={cx(
            "pt-ds-4 focus-visible:outline-none",
            fill && "min-h-0 flex-1 overflow-auto",
          )}
        >
          {t.content}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  );
}
