import { FC } from "react";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { Button, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { DragIndicator, WarningAlt } from "@assets";
import { TRACK_ITEM_TYPE_LABELS } from "@constants";
import { TrackItemFormValue } from "@types";

import type { OutlineDragData } from "./TrackOutlineRail";

interface ItemNodeProps {
  item: TrackItemFormValue;
  sectionIndex: number;
  itemIndex: number;
  isSelected: boolean;
  hasError: boolean;
  onSelect: () => void;
}

/** The outline's name for a component: its title, else its type and place. */
export const itemLabel = (item: TrackItemFormValue, itemIndex: number): string =>
  item.title?.trim() || `${TRACK_ITEM_TYPE_LABELS[item.type]} ${itemIndex + 1}`;

/** A single sortable item row inside a section in the outline rail. */
export const ItemNode: FC<ItemNodeProps> = ({
  item,
  sectionIndex,
  itemIndex,
  isSelected,
  hasError,
  onSelect,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.localId,
    data: { type: "item", sectionIndex } satisfies OutlineDragData,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const label = itemLabel(item, itemIndex);

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={`group flex items-center gap-1.5 pl-6 pr-2 py-1.5 max-lg:min-h-10 rounded-md cursor-pointer ${
        isSelected ? "bg-primary-50 text-primary-700" : "hover:bg-secondary-50 text-typography-800"
      }`}
    >
      <TooltipProvider>
        <Tooltip label="Drag to reorder this item, or into another section">
          <span className="cursor-grab active:cursor-grabbing opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
            <Button
              {...attributes}
              {...listeners}
              variant="ghost"
              size="sm"
              iconOnly
              icon={<DragIndicator className="w-3.5 h-3.5" />}
              onClick={event => event.stopPropagation()}
              aria-label="Reorder item"
            />
          </span>
        </Tooltip>
      </TooltipProvider>
      <span className="text-xs tracking-wide text-typography-400 flex-shrink-0">
        {TRACK_ITEM_TYPE_LABELS[item.type].slice(0, 4)}
      </span>
      <span className="text-sm truncate flex-1">{label}</span>
      {hasError && <WarningAlt className="w-3.5 h-3.5 text-destructive-500 flex-shrink-0" />}
    </div>
  );
};
