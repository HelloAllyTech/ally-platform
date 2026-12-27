import type {
  HTMLAttributes,
  ReactNode,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

/**
 * Composable table parts for pages that build rows and cells by hand (sorting, selection, inline
 * editors, expandable rows). Use the columns-and-rows `Table` when a plain list is enough.
 * Parts take no className or style: spacing, borders and type come from the tokens.
 */

export interface TableFrameProps extends NoStyle<TableHTMLAttributes<HTMLTableElement>> {
  /** Names the table for screen readers (required). */
  "aria-label": string;
  /** Denser rows, for tables inside side panels and cards. */
  dense?: boolean;
  /** Keep the header row visible while the body scrolls. */
  stickyHeader?: boolean;
  /** Drop the outer frame, for tables already inside a card. */
  bare?: boolean;
}

export function TableFrame({
  dense,
  stickyHeader,
  bare,
  children,
  ...props
}: TableFrameProps & { children?: ReactNode }) {
  return (
    <div
      className={cx(
        "overflow-auto bg-ds-surface",
        !bare && "rounded-ds-card border border-ds-line",
        stickyHeader && "max-h-full",
      )}
    >
      <table
        {...stripStyle(props)}
        data-dense={dense ? "" : undefined}
        data-sticky={stickyHeader ? "" : undefined}
        className={cx(
          "ds-type-body-compact group w-full border-collapse text-left",
          "[&[data-sticky]_thead]:sticky [&[data-sticky]_thead]:top-0 [&[data-sticky]_thead]:z-10",
        )}
      >
        {children}
      </table>
    </div>
  );
}

export function TableHead({
  children,
  ...props
}: NoStyle<HTMLAttributes<HTMLTableSectionElement>>) {
  return (
    <thead {...stripStyle(props)} className="bg-ds-surface">
      {children}
    </thead>
  );
}

export function TableBody({
  children,
  ...props
}: NoStyle<HTMLAttributes<HTMLTableSectionElement>>) {
  return <tbody {...stripStyle(props)}>{children}</tbody>;
}

export interface TableRowProps extends NoStyle<HTMLAttributes<HTMLTableRowElement>> {
  /** Highlights the row (a selected or active row). */
  selected?: boolean;
  /** Marks the header row, which gets the heavier rule. */
  header?: boolean;
  /** Shows the row at reduced emphasis: an inactive, archived or disabled record. */
  dimmed?: boolean;
}

export function TableRow({
  selected,
  header,
  dimmed,
  onClick,
  onKeyDown,
  children,
  ...props
}: TableRowProps) {
  const clickable = Boolean(onClick);
  return (
    <tr
      {...stripStyle(props)}
      tabIndex={clickable ? 0 : props.tabIndex}
      onClick={onClick}
      onKeyDown={e => {
        onKeyDown?.(e);
        if (clickable && e.key === "Enter" && e.target === e.currentTarget) {
          e.currentTarget.click();
        }
      }}
      aria-selected={selected}
      className={cx(
        "border-b border-ds-line last:border-b-0",
        header && "border-b-ds-line-strong",
        selected && "bg-ds-accent-soft",
        dimmed && "opacity-60",
        clickable &&
          "cursor-pointer transition-colors duration-ds-fast hover:bg-ds-sunken focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ds-accent",
      )}
    >
      {children}
    </tr>
  );
}

type Align = "left" | "center" | "right";
const ALIGN: Record<Align, string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};
const WIDTH = {
  /** Shrinks to its content and never wraps (checkbox, status, actions columns). */
  shrink: "w-px whitespace-nowrap",
} as const;

export interface TableHeaderProps extends NoStyle<ThHTMLAttributes<HTMLTableCellElement>> {
  align?: Align;
  width?: keyof typeof WIDTH;
  /** Makes the header a sort button: `none` shows it as sortable, `asc`/`desc` as the active sort. */
  sort?: "none" | "asc" | "desc";
  onSort?: () => void;
}

export function TableHeader({
  align = "left",
  width,
  sort,
  onSort,
  children,
  ...props
}: TableHeaderProps) {
  const ariaSort =
    sort === "asc"
      ? "ascending"
      : sort === "desc"
        ? "descending"
        : sort === "none"
          ? "none"
          : undefined;
  return (
    <th
      scope="col"
      {...stripStyle(props)}
      aria-sort={ariaSort}
      className={cx(
        "ds-type-label px-ds-3 py-ds-2 align-middle text-ds-muted group-data-[dense]:py-ds-1",
        ALIGN[align],
        width && WIDTH[width],
      )}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className="inline-flex items-center gap-ds-1 text-inherit hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent"
        >
          {children}
          <span aria-hidden="true">{sort === "asc" ? "↑" : sort === "desc" ? "↓" : "↕"}</span>
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export interface TableCellProps extends NoStyle<TdHTMLAttributes<HTMLTableCellElement>> {
  align?: Align;
  width?: keyof typeof WIDTH;
  /** Align content to the top, for rows with multi-line cells. */
  top?: boolean;
  /** Secondary text colour. */
  muted?: boolean;
}

export function TableCell({
  align = "left",
  width,
  top,
  muted,
  children,
  ...props
}: TableCellProps) {
  return (
    <td
      {...stripStyle(props)}
      className={cx(
        "px-ds-3 py-ds-2 group-data-[dense]:py-ds-1",
        top ? "align-top" : "align-middle",
        muted ? "text-ds-muted" : "text-ds-ink",
        ALIGN[align],
        width && WIDTH[width],
      )}
    >
      {children}
    </td>
  );
}
