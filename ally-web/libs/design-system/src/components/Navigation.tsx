import { useState, type ReactNode } from "react";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Menu, X } from "lucide-react";

import { cx } from "../lib/cx";

export interface NavItem {
  id: string;
  label: string;
  icon?: ReactNode;
  href: string;
}
export interface NavSection {
  title?: string;
  items: NavItem[];
}
export interface SidebarProps {
  sections: NavSection[];
  activeId: string;
  /** Called on click; the host router decides what to do. Plain links still work without it. */
  onNavigate?: (item: NavItem) => void;
  header?: ReactNode;
  footer?: ReactNode;
}

function NavList({
  sections,
  activeId,
  onNavigate,
  after,
}: Pick<SidebarProps, "sections" | "activeId" | "onNavigate"> & { after?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-ds-4 overflow-auto p-ds-3">
      {sections.map((s, i) => (
        <div key={s.title ?? i} className="flex flex-col gap-ds-1">
          {s.title && (
            <p className="ds-type-caption px-ds-2 font-semibold uppercase text-ds-muted">
              {s.title}
            </p>
          )}
          {s.items.map(it => (
            <a
              key={it.id}
              href={it.href}
              aria-current={it.id === activeId ? "page" : undefined}
              onClick={e => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate(it);
                }
                after?.();
              }}
              className={cx(
                "ds-type-body-compact flex items-center gap-ds-2 rounded-ds-control px-ds-2 py-ds-2 text-ds-ink-2 transition-colors duration-ds-fast",
                "hover:bg-ds-sunken focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent",
                it.id === activeId && "bg-ds-accent-soft font-semibold text-ds-accent",
              )}
            >
              {it.icon}
              {it.label}
            </a>
          ))}
        </div>
      ))}
    </nav>
  );
}

/** Left sidebar on desktop; top bar with a drawer on phones. */
export function Sidebar({ header, footer, ...nav }: SidebarProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <aside className="hidden h-full w-64 shrink-0 flex-col border-r border-ds-line bg-ds-surface md:flex">
        {header && <div className="border-b border-ds-line p-ds-4">{header}</div>}
        <NavList {...nav} />
        {footer && <div className="border-t border-ds-line p-ds-3">{footer}</div>}
      </aside>
      <div className="flex items-center gap-ds-3 border-b border-ds-line bg-ds-surface p-ds-3 md:hidden">
        <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
          <DialogPrimitive.Trigger
            aria-label="Open menu"
            className="rounded-ds-control p-ds-2 text-ds-ink hover:bg-ds-sunken focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
          >
            <Menu aria-hidden className="h-5 w-5" />
          </DialogPrimitive.Trigger>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-ds-ink opacity-40" />
            <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-ds-surface shadow-ds-float">
              <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
              <DialogPrimitive.Description className="sr-only">
                Site navigation
              </DialogPrimitive.Description>
              <DialogPrimitive.Close
                aria-label="Close menu"
                className="absolute right-ds-3 top-ds-3 p-ds-2 text-ds-muted hover:text-ds-ink"
              >
                <X aria-hidden className="h-5 w-5" />
              </DialogPrimitive.Close>
              {header && <div className="border-b border-ds-line p-ds-4 pr-ds-12">{header}</div>}
              <NavList {...nav} after={() => setOpen(false)} />
              {footer && <div className="border-t border-ds-line p-ds-3">{footer}</div>}
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
        {header}
      </div>
    </>
  );
}
