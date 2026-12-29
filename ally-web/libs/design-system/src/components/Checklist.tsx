import { useMemo, useState } from "react";

import { Check, ListChecks, Triangle } from "lucide-react";

import { cx } from "../lib/cx";

export enum ChecklistMode {
  GUIDED = "GUIDED",
  UNGUIDED = "UNGUIDED",
  LIST = "LIST",
  OFF = "OFF",
}

export interface ChecklistItem {
  id: string;
  name?: string;
  rank?: number;
  score?: number;
  /** Explains the item; shown when a guided or list item is opened. */
  message?: string;
}

export interface ChecklistLabels {
  title: string;
  progress: string;
  of: string;
  completed: string;
}

export interface ChecklistProps {
  mode: ChecklistMode;
  items: ChecklistItem[];
  /** The ids of the items already done. */
  triggeredIds: string[];
  labels?: Partial<ChecklistLabels>;
  /** Leaves out the icon and title (redundant under a tab already called "Checklist"); the count stays. */
  hideHeader?: boolean;
}

const DEFAULTS: ChecklistLabels = {
  title: "Session Checklist",
  progress: "Progress",
  of: "of",
  completed: "completed",
};

/**
 * What the session should cover, ticked off as it happens. In guided and list modes each item can
 * be opened to read its explanation; in unguided mode an item shows only its rank until it is done.
 */
export function Checklist({
  mode,
  items,
  triggeredIds,
  labels,
  hideHeader = false,
}: ChecklistProps) {
  const t = {
    ...DEFAULTS,
    ...Object.fromEntries(Object.entries(labels ?? {}).filter(([, v]) => v !== undefined)),
  } as ChecklistLabels;
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const sorted = useMemo(
    () =>
      [...items].sort((a, b) => {
        const rankA = a.rank ?? Number.MAX_SAFE_INTEGER;
        const rankB = b.rank ?? Number.MAX_SAFE_INTEGER;
        if (rankA !== rankB) return rankA - rankB;
        return (b.score ?? 0) - (a.score ?? 0);
      }),
    [items],
  );

  if (mode === ChecklistMode.OFF) return null;

  const isList = mode === ChecklistMode.LIST;
  const explains = mode === ChecklistMode.GUIDED || isList;
  const done = sorted.filter(item => (item.id ? triggeredIds.includes(item.id) : false)).length;

  const count = (
    <span className="ds-type-body-compact italic text-ds-immersive-muted">
      {t.progress}: <span className="font-bold text-ds-immersive-live">{done}</span> {t.of}{" "}
      <span className="font-medium text-ds-immersive-ink">
        {sorted.length} {t.completed}
      </span>
    </span>
  );

  return (
    <div
      data-testid="checklist"
      className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-ds-card bg-ds-immersive-bg p-ds-4"
    >
      {hideHeader ? (
        !isList && <div className="mb-ds-4 pl-ds-1 pt-ds-2">{count}</div>
      ) : (
        <div
          className={cx(
            "mb-ds-6 flex gap-ds-4 pl-ds-1 pt-ds-2",
            isList ? "items-center" : "items-start",
          )}
        >
          <ListChecks
            aria-hidden
            className={cx("h-10 w-10 shrink-0 text-ds-immersive-ink", !isList && "mt-ds-1")}
          />
          <div className="flex flex-col gap-ds-1">
            <span className="ds-type-h4 text-ds-immersive-ink">{t.title}</span>
            {!isList && count}
          </div>
        </div>
      )}

      <ul className="flex flex-1 flex-col gap-ds-3 overflow-y-auto pr-ds-1">
        {sorted.map((item, index) => {
          const id = item.id || `item-${index}`;
          const triggered = item.id ? triggeredIds.includes(item.id) : true;
          const expanded = Boolean(open[id]);
          const canOpen = explains && Boolean(item.message);
          const text = explains || triggered ? item.name : (item.rank ?? "");
          return (
            <li key={id} className="overflow-hidden rounded-ds-card bg-ds-immersive-surface">
              <button
                type="button"
                aria-expanded={canOpen ? expanded : undefined}
                disabled={!canOpen}
                onClick={() => setOpen(prev => ({ ...prev, [id]: !prev[id] }))}
                className="flex w-full items-center justify-between p-ds-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-immersive-accent disabled:cursor-default"
              >
                <span className="flex items-center gap-ds-4">
                  {!isList && (
                    <span
                      className={cx(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-ds-full transition-colors duration-ds-base motion-reduce:transition-none",
                        triggered
                          ? "bg-ds-immersive-live text-ds-immersive-bg"
                          : "bg-ds-immersive-hover text-ds-immersive-line",
                      )}
                    >
                      <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} />
                      <span className="sr-only">{triggered ? t.completed : ""}</span>
                    </span>
                  )}
                  <span className="ds-type-body-compact font-medium text-ds-immersive-ink">
                    {text}
                  </span>
                </span>
                {canOpen && (
                  <Triangle
                    aria-hidden
                    className={cx(
                      "h-3 w-3 shrink-0 fill-current text-ds-immersive-muted",
                      !expanded && "rotate-180",
                    )}
                  />
                )}
              </button>
              {canOpen && expanded && (
                <p className="px-ds-4 pb-ds-4 pl-14 ds-type-caption text-ds-immersive-muted">
                  {item.message}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
