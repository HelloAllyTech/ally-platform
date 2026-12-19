import type { ReactNode } from "react";

import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { ChevronDown } from "lucide-react";

export interface AccordionItem {
  value: string;
  title: ReactNode;
  content: ReactNode;
}

export function Accordion({
  items,
  defaultValue,
}: {
  items: AccordionItem[];
  defaultValue?: string;
}) {
  return (
    <AccordionPrimitive.Root
      type="single"
      collapsible
      defaultValue={defaultValue}
      className="divide-y divide-ds-line rounded-ds-card border border-ds-line bg-ds-surface"
    >
      {items.map(i => (
        <AccordionPrimitive.Item key={i.value} value={i.value}>
          <AccordionPrimitive.Header>
            <AccordionPrimitive.Trigger className="ds-type-label group flex w-full items-center justify-between gap-ds-3 p-ds-4 text-left text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ds-accent">
              {i.title}
              <ChevronDown
                aria-hidden
                className="h-4 w-4 shrink-0 text-ds-muted transition-transform duration-ds-base ease-ds-liquid group-data-[state=open]:rotate-180"
              />
            </AccordionPrimitive.Trigger>
          </AccordionPrimitive.Header>
          <AccordionPrimitive.Content className="ds-type-body-compact px-ds-4 pb-ds-4 text-ds-ink-2">
            {i.content}
          </AccordionPrimitive.Content>
        </AccordionPrimitive.Item>
      ))}
    </AccordionPrimitive.Root>
  );
}
