import { FC, useState } from "react";

import { ArrowDown, ArrowUp, Pencil, Table, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { toast } from "sonner";

import {
  Button as DsButton,
  Dialog,
  Spinner,
  Tooltip,
  TooltipProvider,
} from "@ally-ui-mono/design-system";
import {
  useGetCustomFieldDefinitionsQuery,
  useDeleteCustomFieldDefinitionMutation,
  useReorderCustomFieldDefinitionsMutation,
  useUpdateCustomFieldDefinitionMutation,
} from "@api";
import { Permissions } from "@constants";
import { useCustomFieldsEnabled } from "@hooks";
import { RootState } from "@store";
import { CustomFieldDefinition, CustomFieldScope, CustomFieldType } from "@types";

import CustomFieldModal from "./CustomFieldModal";

interface ConfirmDeleteDialogProps {
  field: CustomFieldDefinition | null;
  onConfirm: () => void;
  onCancel: () => void;
  isDeleting: boolean;
}

const ConfirmDeleteDialog: FC<ConfirmDeleteDialogProps> = ({
  field,
  onConfirm,
  onCancel,
  isDeleting,
}) => {
  const { t } = useTranslation();
  return (
    <Dialog
      open={Boolean(field)}
      onOpenChange={next => {
        if (!next) onCancel();
      }}
      title={t("customFields.deleteTitle")}
      size="sm"
      footer={
        <>
          <DsButton variant="secondary" onClick={onCancel}>
            {t("customFields.cancel")}
          </DsButton>
          <DsButton variant="danger" onClick={onConfirm} disabled={isDeleting} loading={isDeleting}>
            {t("customFields.delete")}
          </DsButton>
        </>
      }
    >
      <p className="text-sm text-typography-600">
        {t("customFields.deleteDesc", { name: field?.name })}
      </p>
    </Dialog>
  );
};

interface ManageCustomFieldsDialogProps {
  open: boolean;
  onClose: () => void;
}

const TYPE_LABELS: Record<CustomFieldType, string> = {
  [CustomFieldType.SINGLE_SELECT]: "Single Select",
  [CustomFieldType.MULTI_SELECT]: "Multi Select",
  [CustomFieldType.DATE]: "Date",
  [CustomFieldType.TEXT]: "Text",
  [CustomFieldType.NUMBER]: "Number",
  [CustomFieldType.BOOLEAN]: "Yes / No",
};

const ManageCustomFieldsDialog: FC<ManageCustomFieldsDialogProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const { permissions } = useSelector((state: RootState) => state.user);
  const canManage = permissions?.includes(Permissions.MANAGE_CUSTOM_FIELD_DEFINITIONS);

  const { data: customFieldsEnabled } = useCustomFieldsEnabled();
  const customFieldsActive = customFieldsEnabled !== false;

  const { data: rawDefinitions = [], isLoading } = useGetCustomFieldDefinitionsQuery(undefined, {
    skip: !customFieldsActive || !canManage,
  });
  // SUPER_ADMIN-scoped fields are managed only from scribe settings; the
  // calls table and call-detail page still display their values, but this
  // dialog must not list or expose them for in-app edit.
  const definitions = rawDefinitions.filter(d => d.scope !== CustomFieldScope.SUPER_ADMIN);
  const [deleteDefinition, { isLoading: isDeleting }] = useDeleteCustomFieldDefinitionMutation();
  const [updateDefinition] = useUpdateCustomFieldDefinitionMutation();
  const [reorderDefinitions] = useReorderCustomFieldDefinitionsMutation();

  const [fieldToDelete, setFieldToDelete] = useState<CustomFieldDefinition | null>(null);
  const [fieldToEdit, setFieldToEdit] = useState<CustomFieldDefinition | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);

  const handleDelete = async () => {
    if (!fieldToDelete || !canManage) return;
    try {
      await deleteDefinition(fieldToDelete.id).unwrap();
      toast.success("Custom field deleted");
    } catch {
      toast.error("Failed to delete custom field");
    } finally {
      setFieldToDelete(null);
    }
  };

  const handleToggleShowInTable = async (field: CustomFieldDefinition) => {
    if (!canManage) return;
    try {
      await updateDefinition({ id: field.id, showInTable: !field.showInTable }).unwrap();
    } catch {
      toast.error("Failed to update field visibility");
    }
  };

  const handleMove = async (index: number, direction: "up" | "down") => {
    if (!canManage) return;
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= definitions.length) return;

    const reordered = [...definitions];
    [reordered[index], reordered[swapIndex]] = [reordered[swapIndex], reordered[index]];

    try {
      await reorderDefinitions({ ids: reordered.map(f => f.id) }).unwrap();
    } catch {
      toast.error("Failed to reorder fields");
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={next => {
          if (!next) onClose();
        }}
        title={t("customFields.manageTitle")}
        size="sm"
        footer={
          <>
            <DsButton variant="secondary" onClick={onClose}>
              {t("customFields.close")}
            </DsButton>
            <DsButton variant="primary" onClick={() => setIsAddOpen(true)}>
              {t("customFields.addField")}
            </DsButton>
          </>
        }
      >
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Spinner label="Loading" />
          </div>
        ) : definitions.length === 0 ? (
          <p className="text-sm text-typography-500 text-center py-6">
            {t("customFields.noFields")}
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-gray-100">
            {definitions.map((field, index) => (
              <div key={field.id} className="flex items-center justify-between py-3 px-1">
                <div>
                  <p className="text-sm font-medium text-typography-800">{field.name}</p>
                  <p className="text-xs text-typography-400">
                    {TYPE_LABELS[field.fieldType]} · {field.sectionLabel ?? field.sectionKey}
                  </p>
                </div>
                <TooltipProvider>
                  <div className="flex gap-1 items-center">
                    <div className="flex flex-col">
                      <Tooltip label={t("customFields.moveUp")}>
                        <DsButton
                          variant="ghost"
                          size="sm"
                          iconOnly
                          aria-label={t("customFields.moveUp")}
                          icon={<ArrowUp size={16} />}
                          onClick={() => handleMove(index, "up")}
                          disabled={index === 0}
                        />
                      </Tooltip>
                      <Tooltip label={t("customFields.moveDown")}>
                        <DsButton
                          variant="ghost"
                          size="sm"
                          iconOnly
                          aria-label={t("customFields.moveDown")}
                          icon={<ArrowDown size={16} />}
                          onClick={() => handleMove(index, "down")}
                          disabled={index === definitions.length - 1}
                        />
                      </Tooltip>
                    </div>
                    <Tooltip
                      label={
                        field.showInTable
                          ? t("customFields.hideFromTable")
                          : t("customFields.showInTable")
                      }
                    >
                      <DsButton
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={
                          field.showInTable
                            ? t("customFields.hideFromTable")
                            : t("customFields.showInTable")
                        }
                        icon={
                          <Table
                            size={16}
                            className={
                              field.showInTable ? "text-primary-600" : "text-typography-400"
                            }
                          />
                        }
                        onClick={() => handleToggleShowInTable(field)}
                      />
                    </Tooltip>
                    <Tooltip label={t("customFields.edit")}>
                      <DsButton
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={t("customFields.edit")}
                        icon={<Pencil size={16} />}
                        onClick={() => setFieldToEdit(field)}
                      />
                    </Tooltip>
                    <Tooltip label={t("customFields.delete")}>
                      <DsButton
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={t("customFields.delete")}
                        icon={<Trash2 size={16} />}
                        onClick={() => setFieldToDelete(field)}
                      />
                    </Tooltip>
                  </div>
                </TooltipProvider>
              </div>
            ))}
          </div>
        )}
      </Dialog>

      <ConfirmDeleteDialog
        field={fieldToDelete}
        onConfirm={handleDelete}
        onCancel={() => setFieldToDelete(null)}
        isDeleting={isDeleting}
      />

      {fieldToEdit && (
        <CustomFieldModal
          open={Boolean(fieldToEdit)}
          onClose={() => setFieldToEdit(null)}
          editingField={fieldToEdit}
        />
      )}

      <CustomFieldModal open={isAddOpen} onClose={() => setIsAddOpen(false)} />
    </>
  );
};

export default ManageCustomFieldsDialog;
