import React, { useState } from "react";

import { MoreVertical } from "lucide-react";

import { Button, Menu, Dialog, Field, Input } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import type { RoadmapSavedView } from "@types";

/**
 * Making, changing and deleting your own views. Changing filters or sort on any view offers
 * "Save as a view"; on a view of your own it also offers "Update …" when it has changed, and a
 * menu to rename or delete it. The five default views can't be renamed or deleted. A view is yours
 * alone, on every device.
 */
export const SavedViewControls: React.FC<{
  /** Filters or sort have moved off what the current view is, so there is something to save. */
  canSaveAsView: boolean;
  active: RoadmapSavedView | null;
  isDirty: boolean;
  isSaving: boolean;
  onSave: (name: string) => void;
  onUpdate: () => void;
  onRename: (view: RoadmapSavedView, name: string) => Promise<boolean>;
  onDelete: (view: RoadmapSavedView) => Promise<boolean>;
}> = ({ canSaveAsView, active, isDirty, isSaving, onSave, onUpdate, onRename, onDelete }) => {
  const copy = en.roadmapV2.savedViews;
  const [dialog, setDialog] = useState<"save" | "rename" | "delete" | null>(null);
  const [name, setName] = useState("");
  const close = () => setDialog(null);

  return (
    <div className="flex items-center gap-1">
      {active && isDirty && (
        <Button variant="ghost" size="sm" onClick={onUpdate} disabled={isSaving}>
          {copy.update(active.name)}
        </Button>
      )}
      {(canSaveAsView || (active && isDirty)) && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setName("");
            setDialog("save");
          }}
          disabled={isSaving}
        >
          {copy.save}
        </Button>
      )}
      {active && (
        <Menu
          trigger={
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              aria-label={copy.menu(active.name)}
              icon={<MoreVertical aria-hidden />}
            />
          }
          items={[
            {
              id: "rename",
              label: copy.rename,
              onSelect: () => {
                setName(active.name);
                setDialog("rename");
              },
            },
            { id: "delete", label: copy.delete, danger: true, onSelect: () => setDialog("delete") },
          ]}
        />
      )}

      <Dialog
        open={dialog === "save"}
        onOpenChange={open => {
          if (!open) close();
        }}
        size="sm"
        title={copy.saveTitle}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              {copy.cancel}
            </Button>
            <Button
              disabled={!name.trim() || isSaving}
              onClick={() => {
                if (!name.trim()) return;
                onSave(name.trim());
                close();
              }}
            >
              {copy.saveConfirm}
            </Button>
          </>
        }
      >
        <NameField id="roadmap-view-name-save" value={name} onChange={setName} />
      </Dialog>
      <Dialog
        open={dialog === "rename" && !!active}
        onOpenChange={open => {
          if (!open) close();
        }}
        size="sm"
        title={copy.renameTitle}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              {copy.cancel}
            </Button>
            <Button
              disabled={!name.trim() || isSaving}
              onClick={async () => {
                if (!active || !name.trim()) return;
                if (await onRename(active, name.trim())) close();
              }}
            >
              {copy.renameConfirm}
            </Button>
          </>
        }
      >
        <NameField id="roadmap-view-name-rename" value={name} onChange={setName} />
      </Dialog>
      <Dialog
        open={dialog === "delete" && !!active}
        onOpenChange={open => {
          if (!open) close();
        }}
        size="sm"
        title={active ? copy.deleteTitle(active.name) : ""}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              {copy.cancel}
            </Button>
            <Button
              variant="danger"
              disabled={isSaving}
              onClick={async () => {
                if (active && (await onDelete(active))) close();
              }}
            >
              {copy.deleteConfirm}
            </Button>
          </>
        }
      >
        <p className="m-0 text-sm text-typography-primary">{copy.deleteBody}</p>
      </Dialog>
    </div>
  );
};

const NameField: React.FC<{ id: string; value: string; onChange: (value: string) => void }> = ({
  id,
  value,
  onChange,
}) => {
  const copy = en.roadmapV2.savedViews;
  return (
    <Field id={id} label={copy.nameLabel}>
      <Input
        placeholder={copy.namePlaceholder}
        value={value}
        maxLength={60}
        onChange={event => onChange(event.target.value)}
      />
    </Field>
  );
};
