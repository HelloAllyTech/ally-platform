import { FC, useState } from "react";

import { useDndContext } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { Button, Input, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { ArrowDown, DragIndicator, Plus, Trash, WarningAlt } from "@assets";
import { CompletionCriteria, TrackItemContent, TrackItemType, TrackSectionFormValue } from "@types";

import { ComponentTypePicker } from "./ComponentTypePicker";
import { ItemNode } from "./ItemNode";
import { TrackSelection, isSameItemSelection } from "./types";

import type { OutlineDragData } from "./TrackOutlineRail";

interface SectionNodeProps {
  section: TrackSectionFormValue;
  sectionIndex: number;
  selection: TrackSelection;
  /** Node keys (item:{s}:{i} / section:{s}) that currently carry publish errors. */
  errorKeys: Set<string>;
  onSelectItem: (sectionIndex: number, itemIndex: number) => void;
  onAddItem: (sectionIndex: number, type: TrackItemType) => void;
  onAddItemFromTemplate: (
    sectionIndex: number,
    type: TrackItemType,
    content: TrackItemContent,
    completionCriteria: CompletionCriteria | null,
    title: string,
  ) => void;
  onDeleteSection: (sectionIndex: number) => void;
  onDuplicateSection: (sectionIndex: number) => void;
  /** The trainer retyped the section's title, which learners see in place of "Section N". */
  onRenameSection: (sectionIndex: number, title: string) => void;
}

export const SectionNode: FC<SectionNodeProps> = ({
  section,
  sectionIndex,
  selection,
  errorKeys,
  onSelectItem,
  onAddItem,
  onAddItemFromTemplate,
  onDeleteSection,
  onDuplicateSection,
  onRenameSection,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [showPicker, setShowPicker] = useState(false);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.localId,
    data: { type: "section" } satisfies OutlineDragData,
  });

  // Light up this section while a component from another section is over it, so the trainer
  // sees where it will land.
  const { active, over } = useDndContext();
  const activeData = active?.data.current as OutlineDragData | undefined;
  const overData = over?.data.current as OutlineDragData | undefined;
  const isDropTarget =
    activeData?.type === "item" &&
    activeData.sectionIndex !== sectionIndex &&
    (over?.id === section.localId ||
      (overData?.type === "item" && overData.sectionIndex === sectionIndex));

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const sectionHasError = errorKeys.has(`section:${sectionIndex}`);

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`outline-section-${sectionIndex}`}
      data-drop-target={isDropTarget || undefined}
      className={`mb-1 rounded-md ${isDropTarget ? "bg-primary-50 ring-1 ring-primary-300" : ""}`}
    >
      <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-md hover:bg-secondary-50 group">
        <TooltipProvider>
          <Tooltip label="Drag to reorder this section">
            <span className="cursor-grab active:cursor-grabbing opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
              <Button
                {...attributes}
                {...listeners}
                variant="ghost"
                size="sm"
                iconOnly
                icon={<DragIndicator className="w-3.5 h-3.5" />}
                aria-label="Reorder section"
              />
            </span>
          </Tooltip>
        </TooltipProvider>
        <Button
          variant="ghost"
          size="sm"
          iconOnly
          icon={
            <ArrowDown
              className={`w-4 h-4 transition-transform ${collapsed ? "-rotate-90" : ""}`}
            />
          }
          onClick={() => setCollapsed(prev => !prev)}
          aria-label={collapsed ? "Expand section" : "Collapse section"}
        />
        <TooltipProvider>
          <Tooltip label="Learners see this name for the section, not a number. It stays with the section when you reorder.">
            <div className="min-w-0 flex-1">
              <Input
                type="text"
                value={section.title ?? ""}
                onChange={event => onRenameSection(sectionIndex, event.target.value)}
                placeholder={`Section ${sectionIndex + 1}`}
                aria-label={`Section ${sectionIndex + 1} title`}
              />
            </div>
          </Tooltip>
        </TooltipProvider>
        {sectionHasError && <WarningAlt className="w-3.5 h-3.5 text-destructive-500" />}
        <span className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onDuplicateSection(sectionIndex)}
            aria-label="Duplicate section"
          >
            Duplicate
          </Button>
        </span>
        <span className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            icon={<Trash className="w-3.5 h-3.5" />}
            onClick={() => onDeleteSection(sectionIndex)}
            aria-label="Delete section"
          />
        </span>
      </div>

      {!collapsed && (
        <div className="flex flex-col gap-0.5">
          <SortableContext
            items={section.items.map(item => item.localId)}
            strategy={verticalListSortingStrategy}
          >
            {section.items.map((item, itemIndex) => (
              <ItemNode
                key={item.localId}
                item={item}
                sectionIndex={sectionIndex}
                itemIndex={itemIndex}
                isSelected={isSameItemSelection(selection, sectionIndex, itemIndex)}
                hasError={errorKeys.has(`item:${sectionIndex}:${itemIndex}`)}
                onSelect={() => onSelectItem(sectionIndex, itemIndex)}
              />
            ))}
          </SortableContext>

          <div className="relative pl-6">
            <Button
              variant="link"
              size="sm"
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => setShowPicker(prev => !prev)}
            >
              Add component
            </Button>
            {showPicker && (
              <ComponentTypePicker
                onClose={() => setShowPicker(false)}
                onSelect={type => {
                  onAddItem(sectionIndex, type);
                  setShowPicker(false);
                }}
                onSelectTemplate={(type, content, completionCriteria, title) => {
                  onAddItemFromTemplate(sectionIndex, type, content, completionCriteria, title);
                  setShowPicker(false);
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
