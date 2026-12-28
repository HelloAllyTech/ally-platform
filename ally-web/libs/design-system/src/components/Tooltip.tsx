import type { ReactNode } from "react";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { HelpCircle } from "lucide-react";

const FLOAT =
  "z-50 rounded-ds-control border border-ds-line bg-ds-surface shadow-ds-float ds-type-caption text-ds-ink " +
  "data-[state=delayed-open]:animate-in data-[state=open]:animate-in";

export function TooltipProvider({ children }: { children: ReactNode }) {
  return <TooltipPrimitive.Provider delayDuration={300}>{children}</TooltipPrimitive.Provider>;
}

/**
 * A short note on hover or focus: a line of text, or a few lines of markup (a list, a caption with
 * its source). Anything with a link, or that must work on touch, belongs in HelpPopover.
 */
export function Tooltip({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content sideOffset={6} className={`${FLOAT} max-w-64 px-ds-2 py-ds-1`}>
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/** A "?" button that opens richer help on click (works on touch). */
export function HelpPopover({ label = "Help", children }: { label?: string; children: ReactNode }) {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger
        aria-label={label}
        className="inline-flex h-6 w-6 items-center justify-center rounded-ds-full text-ds-muted hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
      >
        <HelpCircle aria-hidden className="h-4 w-4" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          sideOffset={6}
          collisionPadding={8}
          className={`${FLOAT} max-w-72 p-ds-3`}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/**
 * A floating panel anchored to any trigger, opened by click (works on touch). Use it for small
 * forms and pickers, such as a column filter; use HelpPopover for a "?" note. Controlled with
 * `open` and `onOpenChange`, or uncontrolled.
 */
export function Popover({
  trigger,
  children,
  open,
  onOpenChange,
  align = "start",
  side = "bottom",
}: {
  trigger: ReactNode;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
}) {
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          sideOffset={6}
          collisionPadding={8}
          align={align}
          side={side}
          className={`${FLOAT} max-w-80 p-ds-3`}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
