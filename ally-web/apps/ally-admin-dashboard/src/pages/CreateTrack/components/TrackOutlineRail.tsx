import { FC, useState } from "react";

import {
  CollisionDetection,
  DndContext,
  DragEndEvent,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";

import { Document, Languages, Plus, Settings, WarningAlt } from "@assets";
import { TRACK_ITEM_TYPE_LABELS, en } from "@constants";
import { CompletionCriteria, TrackItemContent, TrackItemType, TrackSectionFormValue } from "@types";

import { ItemPosition } from "../trackFormUtils";
import { itemLabel } from "./ItemNode";
import { SectionNode } from "./SectionNode";
import {
  TrackSelection,
  isAllyNotesSelection,
  isLandingSelection,
  isSettingsSelection,
  isTranslationsSelection,
} from "./types";

/**
 * The course landing page shows only on a course's public share link (/course/:id); no screen in
 * the learner apps links to it, so the editor entry is hidden to keep trainers from thinking a
 * course is incomplete without one. Saved pages and the share link keep working. Flip to bring
 * the editor back.
 */
const SHOW_COURSE_LANDING_EDITOR = false;

interface TrackOutlineRailProps {
  sections: TrackSectionFormValue[];
  selection: TrackSelection;
  errorKeys: Set<string>;
  onSelectSettings: () => void;
  onSelectLanding: () => void;
  onSelectTranslations: () => void;
  /** Opens the notes for Ally. Omitted when this admin has no access to the Ally guide. */
  onSelectAllyNotes?: () => void;
  /** Published translation count, shown as a badge on the Languages node. */
  publishedLanguageCount: number;
  onSelectItem: (sectionIndex: number, itemIndex: number) => void;
  onAddSection: () => void;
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
  onRenameSection: (sectionIndex: number, title: string) => void;
  onReorderSections: (from: number, to: number) => void;
  /** A component was dragged to a new place, in its own section or another one. */
  onMoveItem: (from: ItemPosition, to: ItemPosition) => void;
}

/** What each draggable row carries, so one drag area can tell sections from components. */
export type OutlineDragData = { type: "section" } | { type: "item"; sectionIndex: number };

const dragType = (data: unknown): OutlineDragData["type"] | undefined =>
  (data as OutlineDragData | undefined)?.type;

/**
 * Sections only ever land among sections. A component lands on the component under the pointer,
 * else on the section under it (its header, empty space, or a collapsed or empty section), else
 * on the nearest component (keyboard drags have no pointer).
 */
export const outlineCollision: CollisionDetection = args => {
  const kind = dragType(args.active.data.current);
  const sections = args.droppableContainers.filter(c => dragType(c.data.current) === "section");
  if (kind !== "item") return closestCenter({ ...args, droppableContainers: sections });

  const items = args.droppableContainers.filter(c => dragType(c.data.current) === "item");
  const underPointer = pointerWithin(args);
  const isItem = (id: unknown) => items.some(c => c.id === id);
  const item = underPointer.find(hit => isItem(hit.id));
  if (item) return [item];
  const section = underPointer.find(hit => sections.some(c => c.id === hit.id));
  if (section) return [section];
  return closestCenter({ ...args, droppableContainers: items });
};

type OutlineDrop =
  | { kind: "section"; from: number; to: number }
  | { kind: "item"; from: ItemPosition; to: ItemPosition };

/**
 * Where a drag in the outline lands. A section moves among sections. A component dropped on
 * another component takes its place (in that component's section); dropped on a section
 * (header, empty space, or a collapsed or empty section) it goes last in that section.
 */
export const outlineDrop = (
  sections: TrackSectionFormValue[],
  active: { id: unknown; data: unknown },
  over: { id: unknown; data: unknown } | null,
): OutlineDrop | null => {
  if (!over || active.id === over.id) return null;

  if (dragType(active.data) === "section") {
    const from = sections.findIndex(section => section.localId === active.id);
    const to = sections.findIndex(section => section.localId === over.id);
    return from !== -1 && to !== -1 ? { kind: "section", from, to } : null;
  }

  const locate = (id: unknown): ItemPosition | null => {
    for (const [sectionIndex, section] of sections.entries()) {
      const itemIndex = section.items.findIndex(item => item.localId === id);
      if (itemIndex !== -1) return { sectionIndex, itemIndex };
    }
    return null;
  };
  const from = locate(active.id);
  if (!from) return null;
  if (dragType(over.data) === "item") {
    const to = locate(over.id);
    return to ? { kind: "item", from, to } : null;
  }
  const sectionIndex = sections.findIndex(section => section.localId === over.id);
  if (sectionIndex === -1 || sectionIndex === from.sectionIndex) return null;
  return {
    kind: "item",
    from,
    to: { sectionIndex, itemIndex: sections[sectionIndex].items.length },
  };
};

/** Left rail: Track settings node + dnd-sortable sections with their items. */
export const TrackOutlineRail: FC<TrackOutlineRailProps> = ({
  sections,
  selection,
  errorKeys,
  onSelectSettings,
  onSelectLanding,
  onSelectTranslations,
  onSelectAllyNotes,
  publishedLanguageCount,
  onSelectItem,
  onAddSection,
  onAddItem,
  onAddItemFromTemplate,
  onDeleteSection,
  onDuplicateSection,
  onRenameSection,
  onReorderSections,
  onMoveItem,
}) => {
  // Touch gets a press-and-hold on the drag handle, so a finger swiping the
  // outline scrolls it instead of starting a reorder.
  const sensors = useSensors(
    useSensor(MouseSensor),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // The component being dragged, drawn under the pointer so it can be carried into any section.
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const draggingItem = (() => {
    for (const section of sections) {
      const itemIndex = section.items.findIndex(item => item.localId === draggingItemId);
      if (itemIndex !== -1) return { item: section.items[itemIndex], itemIndex };
    }
    return null;
  })();

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingItemId(null);
    const { active, over } = event;
    const drop = outlineDrop(
      sections,
      { id: active.id, data: active.data.current },
      over ? { id: over.id, data: over.data.current } : null,
    );
    if (drop?.kind === "section") onReorderSections(drop.from, drop.to);
    if (drop?.kind === "item") onMoveItem(drop.from, drop.to);
  };

  const settingsHasError = errorKeys.has("settings");

  return (
    <div className="w-full lg:w-[300px] flex-shrink-0 border-b lg:border-b-0 lg:border-r border-border-light max-h-[50dvh] lg:max-h-none lg:h-full overflow-y-auto custom-scrollbar py-3 lg:p-3">
      <button
        type="button"
        onClick={onSelectSettings}
        className={`w-full flex items-center gap-2 px-2 py-2 max-lg:min-h-10 rounded-md mb-2 ${
          isSettingsSelection(selection)
            ? "bg-primary-50 text-primary-700"
            : "hover:bg-secondary-50 text-typography-800"
        }`}
      >
        <Settings className="w-4 h-4" />
        <span className="text-sm font-medium flex-1 text-left">Track settings</span>
        {settingsHasError && <WarningAlt className="w-3.5 h-3.5 text-destructive-500" />}
      </button>

      {SHOW_COURSE_LANDING_EDITOR && (
        <button
          type="button"
          onClick={onSelectLanding}
          className={`w-full flex items-center gap-2 px-2 py-2 max-lg:min-h-10 rounded-md mb-2 ${
            isLandingSelection(selection)
              ? "bg-primary-50 text-primary-700"
              : "hover:bg-secondary-50 text-typography-800"
          }`}
        >
          <Document className="w-4 h-4" />
          <span className="text-sm font-medium flex-1 text-left">{en.courseLanding.railLabel}</span>
        </button>
      )}

      <button
        type="button"
        onClick={onSelectTranslations}
        className={`w-full flex items-center gap-2 px-2 py-2 max-lg:min-h-10 rounded-md mb-2 ${
          isTranslationsSelection(selection)
            ? "bg-primary-50 text-primary-700"
            : "hover:bg-secondary-50 text-typography-800"
        }`}
      >
        <Languages className="w-4 h-4" />
        <span className="text-sm font-medium flex-1 text-left">Languages</span>
        {publishedLanguageCount > 0 && (
          <span className="rounded-full bg-success-50 px-1.5 py-0.5 text-xs text-success-700">
            {publishedLanguageCount}
          </span>
        )}
      </button>

      {onSelectAllyNotes && (
        <button
          type="button"
          onClick={onSelectAllyNotes}
          className={`w-full flex items-center gap-2 px-2 py-2 max-lg:min-h-10 rounded-md mb-2 ${
            isAllyNotesSelection(selection)
              ? "bg-primary-50 text-primary-700"
              : "hover:bg-secondary-50 text-typography-800"
          }`}
        >
          <Document className="w-4 h-4" />
          <span className="text-sm font-medium flex-1 text-left">
            {en.allyConsole.courseNotes.railLabel}
          </span>
        </button>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={outlineCollision}
        onDragStart={event =>
          setDraggingItemId(
            dragType(event.active.data.current) === "item" ? String(event.active.id) : null,
          )
        }
        onDragCancel={() => setDraggingItemId(null)}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={sections.map(section => section.localId)}
          strategy={verticalListSortingStrategy}
        >
          {sections.map((section, sectionIndex) => (
            <SectionNode
              key={section.localId}
              section={section}
              sectionIndex={sectionIndex}
              selection={selection}
              errorKeys={errorKeys}
              onSelectItem={onSelectItem}
              onAddItem={onAddItem}
              onAddItemFromTemplate={onAddItemFromTemplate}
              onDeleteSection={onDeleteSection}
              onDuplicateSection={onDuplicateSection}
              onRenameSection={onRenameSection}
            />
          ))}
        </SortableContext>
        <DragOverlay>
          {draggingItem && (
            <div
              data-testid="outline-drag-preview"
              className="flex items-center gap-1.5 pl-6 pr-2 py-1.5 rounded-md border border-primary-300 bg-white text-typography-800 cursor-grabbing"
            >
              <span className="text-xs tracking-wide text-typography-400 flex-shrink-0">
                {TRACK_ITEM_TYPE_LABELS[draggingItem.item.type].slice(0, 4)}
              </span>
              <span className="text-sm truncate flex-1">
                {itemLabel(draggingItem.item, draggingItem.itemIndex)}
              </span>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <button
        type="button"
        onClick={onAddSection}
        className="w-full inline-flex items-center justify-center gap-1 border border-dashed border-border-dark rounded-md py-2.5 lg:py-2 text-sm text-typography-600 hover:bg-secondary-50 mt-2"
      >
        <Plus className="w-4 h-4" />
        Add section
      </button>
    </div>
  );
};
