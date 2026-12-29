import { FC, ReactNode } from "react";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Link } from "react-router-dom";

import { Tooltip } from "@ally-ui-mono/design-system";
import { NavigationItem } from "@components/types";

interface SortableNavItemProps {
  item: NavigationItem;
  icon: ReactNode;
  isActive: boolean;
  isExpanded: boolean;
  /** When true the row is draggable; clicking still navigates (press-and-drag). */
  canReorder: boolean;
  /** Called after a plain click navigates (closes the phone drawer). Modified clicks open a new tab and skip it. */
  onNavigate?: () => void;
  /**
   * Optional trailing status for the tab — a count of things waiting on you.
   * Rendered only in the expanded sidebar: a legible pill needs more room than
   * a 20px icon rail has, and a bare dot next to a glyph reads as decoration.
   */
  badge?: ReactNode;
}

/**
 * A single left-nav tab rendered as a sortable list item. It is a real link, so Cmd/Ctrl+click and
 * middle-click open it in a new tab, and the current page carries `aria-current="page"`.
 *
 * The whole row is the drag source (no separate handle). A `PointerSensor` with
 * an activation distance lives in the parent `DndContext`, so a quick click
 * navigates while a press-and-drag past the threshold reorders — and dnd-kit
 * suppresses the trailing click after a real drag.
 */
export const SortableNavItem: FC<SortableNavItemProps> = ({
  item,
  icon,
  isActive,
  isExpanded,
  canReorder,
  onNavigate,
  badge,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !canReorder,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  // Attach drag attributes/listeners only when reordering is enabled. Object
  // spread tolerates `listeners` being undefined, and this keeps the sortable
  // ARIA semantics off rows for roles that can't reorder.
  // dnd-kit's `role="button"` would replace the link's role, so it is dropped.
  const dragAttributes: Omit<typeof attributes, "role"> & { role?: string } = { ...attributes };
  delete dragAttributes.role;
  const dragProps = canReorder ? { ...dragAttributes, ...listeners } : {};

  const link = (
    <Link
      to={item.path}
      aria-current={isActive ? "page" : undefined}
      // A native link drag would race dnd-kit's mouse sensor.
      draggable={false}
      onClick={event => {
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0)
          onNavigate?.();
      }}
      {...dragProps}
      className={`w-full flex items-center px-3 py-2 mb-0.5 rounded-none border-l-4 text-left transition-colors focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500 ${
        canReorder ? "cursor-grab active:cursor-grabbing" : ""
      } ${
        isActive
          ? "border-primary-500 bg-neutral-100 text-typography-900 font-medium "
          : "border-transparent text-typography-800 hover:bg-background-secondary hover:text-typography-900"
      }`}
      aria-label={!isExpanded ? item.label : undefined}
    >
      {/* S-165: as tall as the label (24px), so a row is the same height collapsed and expanded
            and the tabs don't slide under the pointer when the sidebar opens on hover. */}
      <span
        data-testid="nav-icon"
        className={`w-6 h-6 flex items-center justify-center ${isExpanded ? "mr-3" : "mx-auto"} ${isActive ? "text-typography-800" : "text-typography-600"}`}
      >
        {icon}
      </span>
      {isExpanded && (
        <span className="flex items-center gap-1.5 min-w-0 flex-1">
          <span className="text-base text-ellipsis overflow-hidden whitespace-nowrap">
            {item.label}
          </span>
          {badge && <span className="ml-auto shrink-0">{badge}</span>}
        </span>
      )}
    </Link>
  );

  // Collapsed to icons, the label is a tooltip on hover and keyboard focus (the native `title` it
  // replaces waits about a second and never shows on focus). Expanded, the row says it itself.
  return (
    <li ref={setNodeRef} style={style}>
      {isExpanded ? link : <Tooltip label={item.label}>{link}</Tooltip>}
    </li>
  );
};
