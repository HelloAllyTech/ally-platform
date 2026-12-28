import { useMemo, useState } from "react";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Search } from "lucide-react";

import { useRestoreFocus } from "../lib/useRestoreFocus";

export interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  onSelect: () => void;
}

/** Ctrl/⌘-K style palette: type to filter, arrows to move, Enter to run. The host decides when it opens. */
export function CommandPalette({
  open,
  onOpenChange,
  items,
  placeholder = "Type a command or search…",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  items: CommandItem[];
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const restoreFocus = useRestoreFocus(open);
  const shown = useMemo(() => {
    const s = q.trim().toLocaleLowerCase();
    return s ? items.filter(i => i.label.toLocaleLowerCase().includes(s)) : items;
  }, [items, q]);
  const run = (i: CommandItem) => {
    onOpenChange(false);
    setQ("");
    i.onSelect();
  };
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-ds-immersive-bg opacity-60" />
        <DialogPrimitive.Content
          onCloseAutoFocus={restoreFocus}
          className="fixed left-1/2 top-24 z-50 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-ds-card border border-ds-line bg-ds-surface shadow-ds-float"
        >
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Search for a page or action
          </DialogPrimitive.Description>
          <div className="flex items-center gap-ds-2 border-b border-ds-line px-ds-4">
            <Search aria-hidden className="h-4 w-4 text-ds-muted" />
            <input
              role="combobox"
              aria-label="Command"
              aria-expanded
              aria-controls="ds-cmd-list"
              aria-activedescendant={shown[active] ? `ds-cmd-${shown[active].id}` : undefined}
              value={q}
              placeholder={placeholder}
              onChange={e => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={e => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive(a => Math.min(a + 1, shown.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive(a => Math.max(a - 1, 0));
                } else if (e.key === "Enter" && shown[active]) {
                  e.preventDefault();
                  run(shown[active]);
                }
              }}
              className="ds-type-body h-12 flex-1 bg-transparent text-ds-ink outline-none placeholder:text-ds-muted"
            />
          </div>
          <ul
            id="ds-cmd-list"
            role="listbox"
            aria-label="Results"
            className="max-h-72 overflow-auto p-ds-2"
          >
            {shown.length === 0 && (
              <li className="ds-type-body-compact p-ds-3 text-ds-muted">Nothing found</li>
            )}
            {shown.map((i, n) => (
              <li
                key={i.id}
                id={`ds-cmd-${i.id}`}
                role="option"
                aria-selected={n === active}
                onMouseEnter={() => setActive(n)}
                onClick={() => run(i)}
                className={`ds-type-body-compact flex cursor-pointer items-center justify-between rounded-ds-sm px-ds-3 py-ds-2 text-ds-ink ${n === active ? "bg-ds-sunken" : ""}`}
              >
                {i.label}
                {i.hint && <span className="ds-type-caption text-ds-muted">{i.hint}</span>}
              </li>
            ))}
          </ul>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
