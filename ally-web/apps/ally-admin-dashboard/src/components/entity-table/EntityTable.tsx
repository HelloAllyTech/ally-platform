import React from "react";

import { Delete, Edit } from "@icons";

import {
  Button,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from "@ally-ui-mono/design-system";

export interface EntityTableColumn<T> {
  key: string;
  label: string;
  /** Custom cell renderer; falls back to String(row[key]). */
  render?: (row: T) => React.ReactNode;
  /**
   * Server-side sort key for this column. Omit and the header stays inert.
   *
   * Sorting is a SERVER concern here on purpose: every list using this table is server-paged, so
   * reordering the 25 rows on screen would present itself as sorting 342 and quietly be wrong. A
   * column is only sortable when the endpoint behind it can sort.
   */
  sortKey?: string;
}

export interface EntityTableSort {
  key: string;
  direction: "asc" | "desc";
}

/** An extra per-row action beyond Edit/Delete. */
export interface EntityTableAction<T> {
  /** Stable key, also used as the accessible label fallback. */
  key: string;
  label: string;
  icon: React.ReactNode;
  onClick: (row: T) => void;
  /** Hide this action for a given row — e.g. Retry only on a failed document. */
  hidden?: (row: T) => boolean;
}

interface EntityTableProps<T extends { id: string }> {
  columns: EntityTableColumn<T>[];
  rows: T[];
  /** Convenience sugar for the common Edit action. */
  onEdit?: (row: T) => void;
  /** Convenience sugar for the common Delete action. */
  onDelete?: (row: T) => void;
  /** Arbitrary extra actions, rendered before Edit/Delete. */
  actions?: EntityTableAction<T>[];
  /** Names the table for screen readers (e.g. "Message templates"). */
  label: string;
  /** Per-row class, e.g. dimming an archived row. */
  /** True for a row that should read as inactive or archived (shown at reduced emphasis). */
  isRowDimmed?: (row: T) => boolean;
  actionsLabel?: string;
  /** Current sort. Omit (with `onSortChange`) to leave every header inert. */
  sort?: EntityTableSort;
  onSortChange?: (sort: EntityTableSort) => void;
}

/**
 * Lightweight table with per-row actions, shared by the admin CRUD tabs.
 *
 * Promoted from AI Lab's LabTable rather than copied: it was already generic, and a second copy in
 * the WhatsApp bot tab would have been the largest duplication in that feature. Built on the shared
 * Legacy primitives so it reads like the rest of the admin app without pulling in the full
 * NotionTable machinery (react-table, resizing, editable cells) that a read-only server-paged list
 * does not need.
 *
 * `onEdit`/`onDelete` are kept as sugar so the AI Lab call sites are unchanged; `actions` is the
 * general form for anything else.
 */
export function EntityTable<T extends { id: string }>({
  columns,
  rows,
  label,
  onEdit,
  onDelete,
  actions,
  isRowDimmed,
  actionsLabel = "Actions",
  sort,
  onSortChange,
}: EntityTableProps<T>) {
  const hasActions = Boolean(onEdit || onDelete || actions?.length);

  // A column is sortable only when it declares a key AND the caller wired a handler. Both halves
  // matter: a header that looks clickable and does nothing is worse than a plain one.
  const sortableKeyOf = (col: EntityTableColumn<T>) =>
    onSortChange && col.sortKey ? col.sortKey : undefined;

  const toggleSort = (sortKey: string) => {
    // First click on a new column sorts descending. These are logs and worklists — newest, biggest,
    // worst first is what a reader wants from a column they just reached for.
    const direction = sort?.key === sortKey && sort.direction === "desc" ? "asc" : "desc";
    onSortChange?.({ key: sortKey, direction });
  };

  const sortStateOf = (isSorted: boolean, sortKey: string | undefined) =>
    isSorted ? (sort?.direction === "asc" ? "asc" : "desc") : sortKey ? "none" : undefined;

  return (
    <TableFrame aria-label={label}>
      <TableHead>
        <TableRow header>
          {columns.map(col => {
            const sortKey = sortableKeyOf(col);
            const isSorted = Boolean(sortKey && sort?.key === sortKey);
            return (
              <TableHeader
                key={col.key}
                sort={sortStateOf(isSorted, sortKey)}
                onSort={sortKey ? () => toggleSort(sortKey) : undefined}
              >
                {col.label}
              </TableHeader>
            );
          })}
          {hasActions && (
            <TableHeader align="right" width="shrink">
              {actionsLabel}
            </TableHeader>
          )}
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map(row => (
          <TableRow key={row.id} dimmed={isRowDimmed?.(row)}>
            {columns.map(col => (
              <TableCell key={col.key} top>
                {col.render
                  ? col.render(row)
                  : String((row as Record<string, unknown>)[col.key] ?? "")}
              </TableCell>
            ))}
            {hasActions && (
              <TableCell top align="right" width="shrink">
                <div className="flex items-center justify-end gap-ds-1">
                  {actions
                    ?.filter(action => !action.hidden?.(row))
                    .map(action => (
                      <Button
                        key={action.key}
                        variant="ghost"
                        size="sm"
                        iconOnly
                        onClick={() => action.onClick(row)}
                        aria-label={action.label}
                        title={action.label}
                        icon={action.icon}
                      />
                    ))}
                  {onEdit && (
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      onClick={() => onEdit(row)}
                      aria-label="Edit"
                      title="Edit"
                      icon={<Edit size={18} />}
                    />
                  )}
                  {onDelete && (
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      onClick={() => onDelete(row)}
                      aria-label="Delete"
                      title="Delete"
                      icon={<Delete size={18} />}
                    />
                  )}
                </div>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </TableFrame>
  );
}
