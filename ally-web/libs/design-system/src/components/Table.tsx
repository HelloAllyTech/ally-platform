import type { ReactNode } from "react";

import { cx } from "../lib/cx";

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  align?: "left" | "right";
}
export interface TableProps<T> {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
}

/** Hairline rows, sticky header, compact by default. `caption` names the table for screen readers. */
export function Table<T>({ caption, columns, rows, rowKey, onRowClick, empty }: TableProps<T>) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div className="overflow-auto rounded-ds-card border border-ds-line bg-ds-surface">
      <table className="ds-type-body-compact w-full border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-ds-surface">
          <tr className="border-b border-ds-line">
            {columns.map(c => (
              <th
                key={c.key}
                scope="col"
                className={cx(
                  "ds-type-label px-ds-3 py-ds-2 text-ds-muted",
                  c.align === "right" && "text-right",
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr
              key={rowKey(r)}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              onKeyDown={
                onRowClick
                  ? e => {
                      if (e.key === "Enter") onRowClick(r);
                    }
                  : undefined
              }
              className={cx(
                "border-b border-ds-line last:border-b-0",
                onRowClick &&
                  "cursor-pointer transition-colors duration-ds-fast hover:bg-ds-sunken focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ds-accent",
              )}
            >
              {columns.map(c => (
                <td
                  key={c.key}
                  className={cx("px-ds-3 py-ds-2 text-ds-ink", c.align === "right" && "text-right")}
                >
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
