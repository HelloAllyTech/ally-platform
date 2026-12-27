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
  /** Keep the table wide and scroll sideways, for grids with many columns (pin the first ones). */
  wide?: boolean;
  /** Let the page scroll the rows, so the sticky header sticks to the page instead of to the table. */
  pageScroll?: boolean;
}

export function TableFrame({
  dense,
  stickyHeader,
  bare,
  wide,
  pageScroll,
  children,
  ...props
}: TableFrameProps & { children?: ReactNode }) {
  return (
    <div
      className={cx(
        "bg-ds-surface",
        !pageScroll && "overflow-auto",
        !bare && "rounded-ds-card border border-ds-line",
        stickyHeader && "max-h-full",
      )}
    >
      <table
        {...stripStyle(props)}
        data-dense={dense ? "" : undefined}
        data-sticky={stickyHeader ? "" : undefined}
        className={cx(
          "ds-type-body-compact group w-full text-left",
          wide ? "min-w-[1800px] border-separate border-spacing-0" : "border-collapse",
          "[&[data-sticky]_thead]:sticky [&[data-sticky]_thead]:top-0 [&[data-sticky]_thead]:z-20",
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
  /** Marks the row the keyboard cursor is on. */
  current?: boolean;
  /**
   * Clicking the row is a mouse shortcut only: the row gets no focus stop and no Enter handling,
   * because a button inside it already does the same thing for the keyboard.
   */
  mouseOnly?: boolean;
}

export function TableRow({
  selected,
  header,
  dimmed,
  current,
  mouseOnly,
  onClick,
  onKeyDown,
  children,
  ...props
}: TableRowProps) {
  const clickable = Boolean(onClick) && !mouseOnly;
  return (
    <tr
      {...stripStyle(props)}
      tabIndex={clickable ? 0 : props.tabIndex}
      onClick={onClick}
      data-clickable={onClick ? "" : undefined}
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
        current && "outline outline-2 -outline-offset-2 outline-ds-accent",
        mouseOnly &&
          onClick &&
          "cursor-pointer transition-colors duration-ds-fast hover:bg-ds-sunken",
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
/** Columns that stay in view while the table scrolls sideways. `first` hugs the edge; `second` sits
 * after it (phones pin only `first`, so the data columns keep room). */
type Pin = "first" | "second";
const PIN: Record<Pin, string> = {
  first: "sticky left-0 z-10 w-40 min-w-40 bg-ds-surface",
  second: "md:sticky md:left-40 z-10 w-[280px] min-w-[280px] border-r border-ds-line bg-ds-surface",
};
const WIDTH = {
  /** Takes the width the other columns leave (cells truncate what does not fit). */
  fill: "w-full",
  /** Shrinks to its content and never wraps (checkbox, status, actions columns). */
  shrink: "w-px whitespace-nowrap",
} as const;

export interface TableHeaderProps extends NoStyle<ThHTMLAttributes<HTMLTableCellElement>> {
  align?: Align;
  width?: keyof typeof WIDTH;
  /** Makes the header a sort button: `none` shows it as sortable, `asc`/`desc` as the active sort. */
  sort?: "none" | "asc" | "desc";
  onSort?: () => void;
  /** Keeps this column in view while the table scrolls sideways. */
  pin?: Pin;
}

export function TableHeader({
  align = "left",
  width,
  sort,
  onSort,
  pin,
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
        pin && PIN[pin],
        pin && "z-30",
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
  /** Keeps this column in view while the table scrolls sideways. */
  pin?: Pin;
  /** Marks a cell with an unsaved change. */
  changed?: boolean;
}

export function TableCell({
  align = "left",
  width,
  top,
  muted,
  pin,
  changed,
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
        width === "fill" && "max-w-0",
        pin && PIN[pin],
        changed && "bg-ds-warning-bg",
      )}
    >
      {children}
    </td>
  );
}
