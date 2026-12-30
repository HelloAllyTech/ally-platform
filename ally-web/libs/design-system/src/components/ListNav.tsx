import type { ReactNode } from "react";

import { ChevronsLeft, ChevronsRight } from "lucide-react";

import { cx } from "../lib/cx";

export interface ListNavItem {
  id: string;
  label: string;
  icon?: ReactNode;
  /** A small status at the end of the row: a dot, a tick, a lock. Give it its own screen-reader text. */
  mark?: ReactNode;
  /** Shown a step in, as a part of the item above it. */
  indent?: boolean;
  testId?: string;
}

export interface ListNavProps {
  /** Names the navigation for screen readers. */
  label: string;
  items: ListNavItem[];
  /** The open item, or null when none is. */
  current: string | null;
  onSelect: (id: string) => void;
  /** Folded: icons only (the label stays as the tooltip and the accessible name). */
  collapsed?: boolean;
  /** Give it to show the fold button; leave it out where the list cannot fold. */
  onCollapse?: (collapsed: boolean) => void;
  /** The fold button's words: `hideLabel` while open, `showLabel` while folded. */
  hideLabel?: string;
  showLabel?: string;
  testId?: string;
}

/**
 * A vertical list of places to go, one open at a time, each with an icon and a status mark, that
 * can fold to icons. For a section navigator beside a long form, not for the app's main menu.
 */
export function ListNav({
  label,
  items,
  current,
  onSelect,
  collapsed = false,
  onCollapse,
  hideLabel = "Hide",
  showLabel = "Show",
  testId,
}: ListNavProps) {
  return (
    <nav aria-label={label} data-testid={testId} className="flex flex-col gap-ds-2">
      <ul className="m-0 flex list-none flex-col gap-ds-1 p-0">
        {items.map(item => {
          const active = current === item.id;
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-current={active ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                onClick={() => onSelect(item.id)}
                data-testid={item.testId}
                className={cx(
                  "ds-type-body-compact flex min-h-ds-control w-full cursor-pointer items-center gap-ds-3 px-ds-3 text-left text-ds-ink",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ds-accent",
                  item.indent && !collapsed && "pl-ds-8",
                  active ? "bg-ds-accent-soft font-semibold" : "hover:bg-ds-sunken",
                )}
              >
                {item.icon && (
                  <span aria-hidden className="inline-flex shrink-0 text-ds-ink-2">
                    {item.icon}
                  </span>
                )}
                <span className={collapsed ? "sr-only" : "min-w-0 flex-1 truncate"}>
                  {item.label}
                </span>
                {item.mark && (
                  <span className="ml-auto inline-flex shrink-0 items-center">{item.mark}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {onCollapse && (
        <button
          type="button"
          aria-expanded={!collapsed}
          title={collapsed ? showLabel : undefined}
          onClick={() => onCollapse(!collapsed)}
          className="ds-type-caption flex min-h-ds-control cursor-pointer items-center gap-ds-2 px-ds-3 text-ds-muted hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
        >
          {collapsed ? (
            <ChevronsRight aria-hidden className="h-4 w-4" />
          ) : (
            <ChevronsLeft aria-hidden className="h-4 w-4" />
          )}
          <span className={collapsed ? "sr-only" : undefined}>
            {collapsed ? showLabel : hideLabel}
          </span>
        </button>
      )}
    </nav>
  );
}
