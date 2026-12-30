import React from "react";

import { Keyboard, MoreHorizontal, SlidersHorizontal, X } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { Button, Menu, Tag, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { en } from "@constants";

/**
 * Rows of controls on the Debriefs pages never wrap by accident (Gopi, 2026-11-13). A header,
 * toolbar, filter bar or tab row keeps its priority items on one line and puts the rest behind
 * "More"; a title truncates with its full text in a tooltip; keyboard hints live in a tooltip.
 * Below the legacy system's lg breakpoint (1056px) a header may split, on purpose, into a title row and an
 * action row. Card content (meta lines, chips, text) still wraps naturally.
 *
 * The breakpoint is the legacy system's 1056px, written `min-[1056px]:` / `max-[1055px]:`: Tailwind's own
 * `lg:` here is 1024px. A legacy OverflowMenuItem needs `!hidden`, since the legacy system's
 * `display: flex` on the option otherwise wins.
 */

type Heading = "h1" | "h2" | "h3" | "span" | "div";

/** A one-line title: an ellipsis when it runs out of room, the full text on hover. */
export const TruncatedTitle: React.FC<{
  as?: Heading;
  text: string;
  className?: string;
  testId?: string;
}> = ({ as: Tag = "span", text, className, testId }) => (
  <Tag title={text} data-testid={testId} className={`min-w-0 truncate ${className ?? ""}`}>
    {text}
  </Tag>
);

export type MoreAction = {
  id: string;
  label: string;
  /** A route to open, or a handler to run. */
  to?: string;
  onClick?: () => void;
  /** Shown in More only below lg, where the row has less room (the item is visible at lg). */
  belowLgOnly?: boolean;
};

/** True while the viewport is at least `px` wide. */
const useMinWidth = (px: number) => {
  const query = `(min-width: ${px}px)`;
  const supported = typeof window.matchMedia === "function";
  const [matches, setMatches] = React.useState(() => supported && window.matchMedia(query).matches);
  React.useEffect(() => {
    if (!supported) return undefined;
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, [query, supported]);
  return matches;
};

/** The "More ⋯" overflow at the end of a row: the actions after the first two or three. */
export const MoreActions: React.FC<{
  items: MoreAction[];
  testId?: string;
  label?: string;
}> = ({ items, testId, label = en.debriefs.rows.moreActions }) => {
  const navigate = useNavigate();
  const wide = useMinWidth(1056);
  if (items.length === 0) return null;
  // `belowLgOnly` items are visible in the row at lg and up, so More lists them only below it.
  const shown = items.filter(item => !(wide && item.belowLgOnly));
  return (
    <span className="inline-flex shrink-0" data-testid={testId}>
      <Menu
        trigger={
          <Button
            variant="ghost"
            size="md"
            iconOnly
            aria-label={label}
            icon={<MoreHorizontal aria-hidden />}
          />
        }
        items={shown.map(item => ({
          id: item.id,
          label: item.label,
          onSelect: () => (item.to ? navigate(item.to) : item.onClick?.()),
        }))}
      />
    </span>
  );
};

/** "More filters": opens the less-used filters, and says how many of them are set. */
export const MoreFiltersButton: React.FC<{
  open: boolean;
  onToggle: () => void;
  /** How many of the filters behind this button are set. */
  active: number;
  testId?: string;
  controls?: string;
}> = ({ open, onToggle, active, testId, controls }) => {
  const r = en.debriefs.rows;
  return (
    <div className="shrink-0">
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-controls={controls}
        aria-label={active ? r.moreFiltersCount(active) : r.moreFilters}
        onClick={onToggle}
        data-testid={testId}
        icon={<SlidersHorizontal aria-hidden="true" className="h-4 w-4" />}
      >
        {r.moreFilters}
        {active > 0 && (
          <span data-testid={testId ? `${testId}-count` : undefined}>
            <Tag tone="accent">{active}</Tag>
          </span>
        )}
      </Button>
    </div>
  );
};

export type FilterChip = { id: string; label: string; onRemove: () => void };

/** The set filters as removable chips, with Clear all. Nothing when no filter is set. */
export const FilterChips: React.FC<{
  chips: FilterChip[];
  onClearAll: () => void;
  testId?: string;
}> = ({ chips, onClearAll, testId }) => {
  const r = en.debriefs.rows;
  if (chips.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={r.activeFilters}
      className="flex flex-wrap items-center gap-2"
      data-testid={testId}
    >
      {chips.map(c => (
        <span
          key={c.id}
          className="inline-flex items-center gap-1"
          data-testid={testId ? `${testId}-${c.id}` : undefined}
        >
          <Tag>{c.label}</Tag>
          <Button
            variant="ghost"
            size="xs"
            iconOnly
            aria-label={r.remove(c.label)}
            title={r.remove(c.label)}
            onClick={c.onRemove}
            icon={<X aria-hidden="true" />}
          />
        </span>
      ))}
      <Button
        variant="link"
        size="sm"
        onClick={onClearAll}
        data-testid={testId ? `${testId}-clear` : undefined}
      >
        {r.clearAll}
      </Button>
    </div>
  );
};

/** Keyboard hints as an icon with a tooltip, never as inline text in a row. */
export const KeyboardHint: React.FC<{ keys: string; testId?: string }> = ({ keys, testId }) => (
  <TooltipProvider>
    <Tooltip label={keys}>
      <Button
        variant="ghost"
        size="sm"
        iconOnly
        aria-label={en.debriefs.rows.keyboard}
        data-keys={keys}
        data-testid={testId}
        icon={<Keyboard aria-hidden="true" className="h-[18px] w-[18px]" />}
      />
    </Tooltip>
  </TooltipProvider>
);
