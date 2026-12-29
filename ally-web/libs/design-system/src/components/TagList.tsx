import { cx } from "../lib/cx";

export interface TagListItem {
  id: string | number;
  name: string;
}

export interface TagListProps {
  items: TagListItem[];
  /** How many tags show; the rest fold into a "+N" tag. Default 2. */
  maxVisible?: number;
  /** `sm` for dense cards, `md` for reading text. */
  size?: "sm" | "md";
  /** Names the list for assistive technology, e.g. "Trigger warnings". */
  "aria-label"?: string;
}

/**
 * A wrapped row of soft tags with the overflow folded into "+N" (its title and label list the
 * hidden names). A long tag truncates instead of widening the row.
 */
export function TagList({
  items,
  maxVisible = 2,
  size = "sm",
  "aria-label": ariaLabel,
}: TagListProps) {
  const visible = items.slice(0, maxVisible);
  const hidden = items.slice(maxVisible);
  const tag = cx(
    "inline-flex min-w-0 max-w-full items-center rounded-ds-full border border-ds-line bg-ds-sunken px-ds-2 py-px text-ds-ink-2",
    size === "sm" ? "ds-type-caption" : "ds-type-body-compact",
  );
  return (
    <ul aria-label={ariaLabel} className="m-0 flex list-none flex-wrap gap-ds-1 p-0">
      {visible.map(item => (
        <li key={item.id} className={cx(tag, "overflow-hidden")}>
          <span className="truncate">{item.name}</span>
        </li>
      ))}
      {hidden.length > 0 && (
        <li
          className={cx(tag, "shrink-0 justify-center")}
          title={hidden.map(item => item.name).join(", ")}
          aria-label={`${hidden.length} more: ${hidden.map(item => item.name).join(", ")}`}
        >
          +{hidden.length}
        </li>
      )}
    </ul>
  );
}
