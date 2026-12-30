import { useEffect, useState, type ReactNode } from "react";

import { cx } from "../lib/cx";

export interface CallSidebarTab {
  id: string;
  label: string;
  content: ReactNode;
  /** An unread count shown on the tab while it is not the open one. */
  badge?: number;
  badgeTestId?: string;
}

export interface CallSidebarProps {
  /** Always shown above the tabs, whichever is open. */
  header?: ReactNode;
  tabs: CallSidebarTab[];
  /** Told which tab is open, at first and whenever it changes. */
  onActiveChange?: (id: string | null) => void;
  testId?: string;
}

/** The panel beside a call: an optional header, then tabs, only one of which shows at a time. Fills its parent. */
export function CallSidebar({
  header,
  tabs,
  onActiveChange,
  testId = "call-sidebar",
}: CallSidebarProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const active = selected && tabs.some(t => t.id === selected) ? selected : (tabs[0]?.id ?? null);
  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);
  return (
    <div
      data-testid={testId}
      className="flex min-h-0 w-full flex-1 flex-col gap-ds-4 overflow-hidden rounded-ds-card bg-ds-immersive-surface p-ds-4"
    >
      {header}
      {active && (
        <>
          <div
            role="tablist"
            className="flex shrink-0 gap-ds-2 overflow-x-auto border-b border-ds-immersive-line"
          >
            {tabs.map(tab => {
              const isActive = tab.id === active;
              const badge = !isActive && tab.badge ? tab.badge : 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`${testId}-tab-${tab.id}`}
                  onClick={() => setSelected(tab.id)}
                  className={cx(
                    "ds-type-label relative shrink-0 cursor-pointer whitespace-nowrap px-ds-3 py-ds-2",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-immersive-ink",
                    isActive
                      ? "text-ds-immersive-ink"
                      : "text-ds-immersive-muted hover:text-ds-immersive-ink",
                  )}
                >
                  {tab.label}
                  {badge > 0 && (
                    <span
                      data-testid={tab.badgeTestId}
                      aria-label={`${badge} unread`}
                      className="ds-type-caption ml-ds-1 inline-flex min-w-5 items-center justify-center rounded-full bg-ds-immersive-accent px-ds-1 text-ds-immersive-on-accent"
                    >
                      {badge}
                    </span>
                  )}
                  {isActive && (
                    <span
                      aria-hidden
                      className="absolute bottom-0 left-0 h-0.5 w-full bg-ds-immersive-accent"
                    />
                  )}
                </button>
              );
            })}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tabs.map(tab =>
              tab.id === active ? (
                <div key={tab.id} data-testid={`${testId}-${tab.id}`} className="h-full">
                  {tab.content}
                </div>
              ) : null,
            )}
          </div>
        </>
      )}
    </div>
  );
}
