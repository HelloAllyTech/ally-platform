import type { MouseEvent, ReactNode } from "react";

import { cx } from "../lib/cx";
import { useScrollFade } from "../lib/useScrollFade";

export interface TabNavItem {
  id: string;
  label: string;
  href: string;
  /** A count or Tag shown after the label, e.g. what waits on you. */
  badge?: ReactNode;
}
export interface TabNavProps {
  items: TabNavItem[];
  activeId: string;
  label: string;
  /** Called on a plain click so the host router can navigate; modified clicks open as links. */
  onNavigate?: (item: TabNavItem, event: MouseEvent<HTMLAnchorElement>) => void;
  /** Items shown after a flexible gap, at the right end (e.g. Settings). */
  endItems?: TabNavItem[];
  /** Something that is not a link, shown at the right end before `endItems` (e.g. a bell). */
  trailing?: ReactNode;
}

/**
 * Page sections that each have their own address: the underline look of `Tabs`, but the items are
 * links, so the browser's back button, new-tab and the URL all work. Use `Tabs` for sections that
 * share one address.
 */
export function TabNav({
  items,
  endItems = [],
  trailing,
  activeId,
  label,
  onNavigate,
}: TabNavProps) {
  const fade = useScrollFade<HTMLElement>();
  const link = (it: TabNavItem) => (
    <a
      key={it.id}
      href={it.href}
      aria-current={it.id === activeId ? "page" : undefined}
      onClick={e => {
        if (onNavigate && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
          e.preventDefault();
          onNavigate(it, e);
        }
      }}
      className={cx(
        "ds-type-label -mb-px inline-flex shrink-0 items-center gap-ds-2 whitespace-nowrap border-b-2 px-ds-3 py-ds-3 transition-colors duration-ds-base ease-ds-liquid",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent",
        it.id === activeId
          ? "border-ds-accent text-ds-ink"
          : "border-transparent text-ds-muted hover:text-ds-ink",
      )}
    >
      {it.label}
      {it.badge}
    </a>
  );
  return (
    <nav
      ref={fade.ref}
      onScroll={fade.onScroll}
      style={fade.style}
      aria-label={label}
      className="flex items-center overflow-x-auto border-b border-ds-line"
    >
      {items.map(link)}
      {(endItems.length > 0 || trailing) && <span className="min-w-4 flex-1" />}
      {trailing}
      {endItems.map(link)}
    </nav>
  );
}
