import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";

import { ArrowDown, ArrowUp, Filter, Info, Plus } from "lucide-react";

import { Button } from "./Button";
import {
  FilterPanel,
  SelectedFilters,
  type DataTableFilterOption,
  type DataTableFilterType,
} from "./DataTableFilters";
import { Spinner } from "./Loading";
import { Popover, Tooltip, TooltipProvider } from "./Tooltip";
import { cx } from "../lib/cx";

export type { DataTableFilterOption, DataTableFilterType };

/** Sort direction. `null` is "not sorted". */
export type DataTableSortDirection = "ASC" | "DESC" | null;

export interface DataTableSort {
  key: string;
  value: DataTableSortDirection;
}

/** The applied filters: one `{ key, value }` per column; a list value for ranges and multi-select. */
export type DataTableFilter = Array<{ key: string; value: string | string[] }>;

export interface DataTableColumn<T> {
  /** Unique, and the field of the row this column reads unless `render` says otherwise. */
  key: string;
  header: string;
  /** Drawn before the header text. */
  icon?: ReactNode;
  /** An explanation beside the header, for a metric whose definition or units are not obvious. */
  tooltip?: string;
  /** Replaces the whole header cell content (e.g. a select-all box). */
  headerNode?: ReactNode;
  sortable?: boolean;
  filterable?: boolean;
  filterType?: DataTableFilterType;
  filterOptions?: DataTableFilterOption[];
  /**
   * Offered as a filter but not drawn as a column: for a field that is filterable without being
   * shown.
   */
  hidden?: boolean;
  render?: (value: any, row: T) => ReactNode;
  /** A CSS width (`"13%"`, `"48px"`). Without one the columns share the width. */
  width?: string;
  /** A CSS minimum width, for a narrow control column that must not shrink. */
  minWidth?: string;
  /** Cuts off content that does not fit the cell instead of letting it widen the column. */
  clip?: boolean;
}

export interface DataTableProps<T> {
  /** Names the table for screen readers. */
  caption: string;
  columns: DataTableColumn<T>[];
  data: T[];
  initialSort?: DataTableSort;
  initialFilter?: DataTableFilter;
  /** Dims "load more" and shows a spinner there while the next page loads. */
  isLoading?: boolean;
  /** Shows the sort and filter chips above the table, with a "+ Filter" control. */
  showSelectedFilters?: boolean;
  onRowClick?: (row: T) => void;
  /** Shown in place of the rows when there are none. */
  empty?: ReactNode;
  /** Draws a "load more" row under the table; leave it out when there is nothing more to load. */
  onLoadMore?: () => void;
  loadMoreLabel?: string;
  /**
   * Called on mount and whenever the sort or the filters change. Sorting and filtering happen on the
   * server: the table reports the state and draws whatever rows it is given.
   */
  onFilterChange?: (state: { filter: DataTableFilter; sort: DataTableSort }) => void;
  /** Keys a row; defaults to its position. */
  rowKey?: (row: T, index: number) => string;
}

/** Each column's width is a share of the table, but never narrower than this in px. */
const MIN_COLUMN_WIDTH_PX = 140;
const NO_SORT: DataTableSort = { key: "", value: null };

function cellValue(row: Record<string, any>, key: string) {
  return row[key];
}

/**
 * A table whose rows come from the server: sortable and filterable columns (the table keeps the
 * sort and filter state and reports it through `onFilterChange`), sort and filter chips, a "load
 * more" row, and an empty state. The forwarded ref is the scrolling container, for a caller that has
 * to scroll it (to the end after "load more", say). Give the table's parent a height limit and a
 * flex column layout and the rows scroll under a fixed header.
 */
function DataTableInner<T extends Record<string, any>>(
  {
    caption,
    columns,
    data,
    initialSort,
    initialFilter,
    isLoading = false,
    showSelectedFilters = false,
    onRowClick,
    empty,
    onLoadMore,
    loadMoreLabel = "Load More",
    onFilterChange,
    rowKey,
  }: DataTableProps<T>,
  ref: Ref<HTMLDivElement | null>,
) {
  const [sort, setSort] = useState<DataTableSort>(initialSort ?? NO_SORT);
  const [filter, setFilter] = useState<DataTableFilter>(initialFilter ?? []);
  /** Which column's header popover is open, and whether it lists actions or holds the filter panel. */
  const [headerOpen, setHeaderOpen] = useState<{ key: string; view: "actions" | "filter" } | null>(
    null,
  );
  /** Which column's filter panel is open at the filter bar (the "+ Filter" control or a chip). */
  const [panel, setPanel] = useState<{ key: string } | null>(null);
  const [columnList, setColumnList] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => scrollRef.current, []);

  const visible = useMemo(() => columns.filter(c => !c.hidden), [columns]);
  const filterable = useMemo(() => columns.filter(c => c.filterable), [columns]);

  useEffect(() => {
    onFilterChange?.({ filter, sort });
    // The caller's handler is read when the state changes, not on its own identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, sort]);

  const applyFilter = (key: string, value: string | string[]) => {
    setFilter(prev => {
      if (!value || (Array.isArray(value) && value.length === 0)) {
        return prev.filter(f => f.key !== key);
      }
      return prev.some(f => f.key === key)
        ? prev.map(f => (f.key === key ? { key, value } : f))
        : [...prev, { key, value }];
    });
    setPanel(null);
    setHeaderOpen(null);
  };

  const filterPanel = (key: string | undefined) => {
    const column = key ? columns.find(c => c.key === key) : undefined;
    if (!column) return null;
    return (
      <FilterPanel
        key={column.key}
        column={column}
        initial={filter.find(f => f.key === column.key)?.value}
        onApply={value => applyFilter(column.key, value)}
      />
    );
  };

  const headerCell = (col: DataTableColumn<T>) => {
    const sorted = sort.key === col.key ? sort.value : null;
    const interactive = Boolean(col.sortable || col.filterable);
    const label = (
      <>
        {col.icon && <span className="mr-ds-2 inline-flex">{col.icon}</span>}
        <span>{col.header}</span>
        {sorted && (
          <span aria-hidden className="ml-ds-1">
            {sorted === "ASC" ? "↑" : "↓"}
          </span>
        )}
      </>
    );
    return (
      <th
        key={col.key}
        scope="col"
        aria-sort={sorted === "ASC" ? "ascending" : sorted === "DESC" ? "descending" : undefined}
        style={{ width: col.width, minWidth: col.minWidth }}
        className="ds-type-label min-w-24 px-ds-3 py-ds-2 text-left align-middle text-ds-muted"
      >
        {col.headerNode ? (
          <div className="flex items-center justify-center">{col.headerNode}</div>
        ) : (
          <div className="flex items-center gap-ds-1">
            {interactive ? (
              <Popover
                open={headerOpen?.key === col.key}
                onOpenChange={o => setHeaderOpen(o ? { key: col.key, view: "actions" } : null)}
                align="start"
                side="bottom"
                trigger={
                  <Button variant="ghost" size="sm" aria-label={`${col.header}: sort or filter`}>
                    {label}
                  </Button>
                }
              >
                {headerOpen?.view === "filter" ? (
                  filterPanel(col.key)
                ) : (
                  <div className="flex min-w-48 flex-col" role="menu">
                    {col.sortable && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          fullWidth
                          align="start"
                          role="menuitem"
                          icon={<ArrowUp aria-hidden size={16} />}
                          onClick={() => {
                            setSort({ key: col.key, value: "ASC" });
                            setHeaderOpen(null);
                          }}
                        >
                          Sort ascending
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          fullWidth
                          align="start"
                          role="menuitem"
                          icon={<ArrowDown aria-hidden size={16} />}
                          onClick={() => {
                            setSort({ key: col.key, value: "DESC" });
                            setHeaderOpen(null);
                          }}
                        >
                          Sort descending
                        </Button>
                      </>
                    )}
                    {col.filterable && (
                      <Button
                        variant="ghost"
                        size="sm"
                        fullWidth
                        align="start"
                        role="menuitem"
                        icon={<Filter aria-hidden size={16} />}
                        onClick={() => setHeaderOpen({ key: col.key, view: "filter" })}
                      >
                        Filter
                      </Button>
                    )}
                  </div>
                )}
              </Popover>
            ) : (
              <span className="inline-flex items-center">{label}</span>
            )}
            {col.tooltip && (
              <Tooltip label={col.tooltip}>
                <Button
                  variant="ghost"
                  size="xs"
                  iconOnly
                  aria-label={col.tooltip}
                  icon={<Info aria-hidden size={14} />}
                />
              </Tooltip>
            )}
          </div>
        )}
      </th>
    );
  };

  const addFilter = (
    <Popover
      open={columnList || panel !== null}
      onOpenChange={o => {
        if (!o) {
          setColumnList(false);
          setPanel(null);
        }
      }}
      align="start"
      side="bottom"
      trigger={
        <Button
          variant="ghost"
          size="sm"
          icon={<Plus aria-hidden size={16} />}
          onClick={() => {
            setPanel(null);
            setColumnList(true);
          }}
        >
          Filter
        </Button>
      }
    >
      {panel ? (
        filterPanel(panel.key)
      ) : (
        <div className="flex max-h-72 min-w-48 flex-col overflow-y-auto" role="menu">
          {filterable.map(col => (
            <Button
              key={col.key}
              variant="ghost"
              size="sm"
              fullWidth
              align="start"
              role="menuitem"
              onClick={() => {
                setColumnList(false);
                setPanel({ key: col.key });
              }}
            >
              {col.header}
            </Button>
          ))}
        </div>
      )}
    </Popover>
  );

  const tableMinWidth = visible.length * MIN_COLUMN_WIDTH_PX;

  return (
    <TooltipProvider>
      <div ref={scrollRef} className="min-h-0 min-w-full overflow-auto">
        {showSelectedFilters && (
          <SelectedFilters
            columns={columns}
            sort={sort}
            filter={filter}
            onEditFilter={key => setPanel({ key })}
            onRemoveSort={() => setSort(NO_SORT)}
            onRemoveFilter={key => setFilter(prev => prev.filter(f => f.key !== key))}
            addFilter={addFilter}
          />
        )}
        <table
          className="ds-type-body-compact w-full border-collapse text-left"
          style={{ minWidth: tableMinWidth }}
        >
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-10 bg-ds-surface">
            <tr className="border-b border-ds-line">{visible.map(headerCell)}</tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={visible.length} className="px-ds-4 py-ds-6 text-center text-ds-muted">
                  {/* The cell spans the table's full min-width, which on a phone is several screens
                      wide, so a centred message would land off-screen: below md it sticks to the
                      visible part of the scroller. */}
                  <div className="max-md:sticky max-md:left-ds-4 max-md:w-[calc(100vw-4rem)]">
                    {empty ?? "No data found."}
                  </div>
                </td>
              </tr>
            ) : (
              data.map((row, i) => (
                <tr
                  key={rowKey ? rowKey(row, i) : i}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={
                    onRowClick
                      ? e => {
                          if (e.key === "Enter" && e.target === e.currentTarget) onRowClick(row);
                        }
                      : undefined
                  }
                  tabIndex={onRowClick ? 0 : undefined}
                  className={cx(
                    "border-b border-ds-line",
                    onRowClick &&
                      "cursor-pointer transition-colors duration-ds-fast hover:bg-ds-sunken focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ds-accent",
                  )}
                >
                  {visible.map(col => (
                    <td
                      key={col.key}
                      style={{ width: col.width, minWidth: col.minWidth }}
                      className={cx(
                        "px-ds-3 py-ds-2 align-middle text-ds-ink",
                        col.clip && "max-w-0 overflow-hidden",
                      )}
                    >
                      {col.render
                        ? col.render(cellValue(row, col.key), row)
                        : String(cellValue(row, col.key) ?? "")}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
        {onLoadMore && (
          <div className="flex items-center py-ds-4">
            <Button
              variant="ghost"
              size="sm"
              icon={<Plus aria-hidden size={16} />}
              disabled={isLoading}
              onClick={onLoadMore}
            >
              {loadMoreLabel}
            </Button>
            {isLoading && (
              <span className="mx-ds-2 inline-flex">
                <Spinner label="Loading" size="sm" />
              </span>
            )}
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}

/** See {@link DataTableInner}. */
export const DataTable = forwardRef(DataTableInner) as <T extends Record<string, any>>(
  props: DataTableProps<T> & { ref?: Ref<HTMLDivElement | null> },
) => ReactElement | null;
