import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { Field, Input, Select, Switch, Textarea } from "@ally-ui-mono/design-system";
import {
  PublicRoadmapCategory,
  PublicRoadmapItem,
  PublicRoadmapItemInput,
  PublicRoadmapStage,
  useCreatePublicRoadmapItemMutation,
  useUpdatePublicRoadmapItemMutation,
} from "@api";
import { EntityField, EntitySidePanel } from "@components";
import { en } from "@constants";

import { ROADMAP_CATEGORIES, ROADMAP_LIMITS, ROADMAP_STAGES } from "./roadmap";

const strings = en.settings.roadmap;

/** Characters used of the allowed length, under a text field. */
const Counter: React.FC<{ used: number; max: number }> = ({ used, max }) => (
  <p className="ds-type-caption m-0 text-right text-ds-muted">
    {used}/{max}
  </p>
);

type FormState = {
  title: string;
  description: string;
  note: string;
  category: PublicRoadmapCategory;
  stage: PublicRoadmapStage;
  isPublic: boolean;
};

const toForm = (
  item: PublicRoadmapItem | null,
  defaults: { category: PublicRoadmapCategory; stage: PublicRoadmapStage },
): FormState =>
  item
    ? {
        title: item.title,
        description: item.description,
        note: item.note ?? "",
        category: item.category,
        stage: item.stage,
        isPublic: item.isPublic,
      }
    : { title: "", description: "", note: "", ...defaults, isPublic: true };

type RoadmapCardPanelProps = {
  isOpen: boolean;
  /** The card being edited, or null to add one. */
  item: PublicRoadmapItem | null;
  /** Where a new card starts — the stage whose "Add" was pressed, or the first cell. */
  defaults: { category: PublicRoadmapCategory; stage: PublicRoadmapStage };
  onClose: () => void;
};

/**
 * Adds or edits one roadmap card. Saving is publishing: there is no draft, so
 * the toast says where the card now stands (live or hidden) rather than just
 * "saved".
 */
export const RoadmapCardPanel: React.FC<RoadmapCardPanelProps> = ({
  isOpen,
  item,
  defaults,
  onClose,
}) => {
  const [createItem, { isLoading: isCreating }] = useCreatePublicRoadmapItemMutation();
  const [updateItem, { isLoading: isUpdating }] = useUpdatePublicRoadmapItemMutation();
  const isSaving = isCreating || isUpdating;

  const initial = useMemo(
    () => toForm(item, defaults),
    // `defaults` is a fresh object on every render of the tab; its two fields are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [item, defaults.category, defaults.stage],
  );
  const [form, setForm] = useState<FormState>(initial);

  // Reset to the card (or the blank form) each time the panel opens.
  const [synced, setSynced] = useState({ isOpen, initial });
  if (synced.isOpen !== isOpen || synced.initial !== initial) {
    setSynced({ isOpen, initial });
    if (isOpen) setForm(initial);
  }

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) =>
    setForm(prev => ({ ...prev, [field]: value }));

  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  // The inputs cap length themselves (maxCount), so only emptiness can be wrong here.
  const validation = !form.title.trim()
    ? strings.titleRequired
    : !form.description.trim()
      ? strings.descriptionRequired
      : null;

  const handleSave = async () => {
    if (validation || isSaving) return;
    const body: PublicRoadmapItemInput = {
      title: form.title.trim(),
      description: form.description.trim(),
      note: form.note.trim() || null,
      category: form.category,
      stage: form.stage,
      isPublic: form.isPublic,
    };
    try {
      if (item) await updateItem({ id: item.id, ...body }).unwrap();
      else await createItem(body).unwrap();
      toast.success(form.isPublic ? strings.savedLive : strings.savedHidden);
      onClose();
    } catch {
      toast.error(strings.saveFailed);
    }
  };

  return (
    <EntitySidePanel
      isOpen={isOpen}
      title={item ? strings.editPanelTitle : strings.addPanelTitle}
      dirty={dirty}
      saveDisabled={Boolean(validation) || isSaving}
      saveDisabledReason={validation ?? undefined}
      onClose={onClose}
      onSave={() => void handleSave()}
    >
      <EntityField label={strings.titleLabel} required>
        <Input
          id="roadmap-card-title"
          aria-label={strings.titleLabel}
          value={form.title}
          maxLength={ROADMAP_LIMITS.title}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => set("title", e.target.value)}
        />
        <Counter used={form.title.length} max={ROADMAP_LIMITS.title} />
      </EntityField>

      <EntityField label={strings.descriptionLabel} required help={strings.descriptionHelp}>
        <Textarea
          id="roadmap-card-description"
          aria-label={strings.descriptionLabel}
          rows={3}
          value={form.description}
          maxLength={ROADMAP_LIMITS.description}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
            set("description", e.target.value)
          }
        />
        <Counter used={form.description.length} max={ROADMAP_LIMITS.description} />
      </EntityField>

      <EntityField label={strings.noteLabel} help={strings.noteHelp}>
        <Input
          id="roadmap-card-note"
          aria-label={strings.noteLabel}
          value={form.note}
          maxLength={ROADMAP_LIMITS.note}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => set("note", e.target.value)}
        />
        <Counter used={form.note.length} max={ROADMAP_LIMITS.note} />
      </EntityField>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={strings.categoryLabel}>
          <Select
            value={form.category}
            onValueChange={value => set("category", value as PublicRoadmapCategory)}
            options={ROADMAP_CATEGORIES.map(category => ({
              value: category,
              label: strings.categories[category],
            }))}
          />
        </Field>
        <Field label={strings.stageLabel}>
          <Select
            value={form.stage}
            onValueChange={value => set("stage", value as PublicRoadmapStage)}
            options={ROADMAP_STAGES.map(stage => ({ value: stage, label: strings.stages[stage] }))}
          />
        </Field>
        {item && (
          <span className="text-xs text-typography-400 sm:col-span-2">{strings.placementHelp}</span>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Switch
          label={strings.visibleLabel}
          checked={form.isPublic}
          onCheckedChange={(checked: boolean) => set("isPublic", checked)}
        />
        <span className="ds-type-caption text-ds-muted">
          {form.isPublic ? strings.live : strings.hidden}
        </span>
        <span className="text-xs text-typography-400">{strings.visibleHelp}</span>
      </div>
    </EntitySidePanel>
  );
};
