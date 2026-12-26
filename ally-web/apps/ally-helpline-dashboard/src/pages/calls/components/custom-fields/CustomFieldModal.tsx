import { FC, useState, useEffect, useMemo } from "react";

import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";

import {
  Button as DsButton,
  Dialog,
  Field,
  RadioGroup,
  Select,
  Spinner,
  Switch as DsSwitch,
  Tooltip,
  TooltipProvider,
  Input,
} from "@ally-ui-mono/design-system";
import {
  useCreateCustomFieldDefinitionMutation,
  useUpdateCustomFieldDefinitionMutation,
  useGetEnabledCustomFieldTypesQuery,
} from "@api";
import { getSummarySections } from "@pages/post-call-summary/constants";
import {
  CustomFieldDefinition,
  CustomFieldEditPermission,
  CustomFieldType,
  SingleSelectOption,
  CreateCustomFieldDefinitionInput,
} from "@types";

interface CustomFieldModalProps {
  open: boolean;
  onClose: () => void;
  editingField?: CustomFieldDefinition;
}

const TYPES_WITH_OPTIONS = [CustomFieldType.SINGLE_SELECT, CustomFieldType.MULTI_SELECT];

const CustomFieldModal: FC<CustomFieldModalProps> = ({ open, onClose, editingField }) => {
  const { t } = useTranslation();
  const isEditing = Boolean(editingField);

  const EDIT_PERMISSION_LABELS: Record<CustomFieldEditPermission, string> = {
    [CustomFieldEditPermission.ADMIN_ONLY]: t("customFields.editPermissions.adminOnly"),
    [CustomFieldEditPermission.COUNSELLOR_ONLY]: t("customFields.editPermissions.counsellorOnly"),
    [CustomFieldEditPermission.BOTH]: t("customFields.editPermissions.both"),
  };

  const TYPE_LABELS: Record<CustomFieldType, string> = {
    [CustomFieldType.SINGLE_SELECT]: t("customFields.types.singleSelect"),
    [CustomFieldType.MULTI_SELECT]: t("customFields.types.multiSelect"),
    [CustomFieldType.DATE]: t("customFields.types.date"),
    [CustomFieldType.TEXT]: t("customFields.types.text"),
    [CustomFieldType.NUMBER]: t("customFields.types.number"),
    [CustomFieldType.BOOLEAN]: t("customFields.types.boolean"),
  };

  const [step, setStep] = useState<1 | 2>(isEditing ? 2 : 1);
  const [selectedType, setSelectedType] = useState<CustomFieldType>(
    editingField?.fieldType ?? CustomFieldType.SINGLE_SELECT,
  );
  const [name, setName] = useState(editingField?.name ?? "");
  const [sectionKey, setSectionKey] = useState(editingField?.sectionKey ?? "");
  const [editPermission, setEditPermission] = useState<CustomFieldEditPermission>(
    editingField?.editPermission ?? CustomFieldEditPermission.BOTH,
  );
  const [options, setOptions] = useState<SingleSelectOption[]>(
    editingField?.options ?? [{ id: uuidv4(), label: "", order: 0 }],
  );
  const [showInTable, setShowInTable] = useState<boolean>(editingField?.showInTable ?? true);
  const [filterable, setFilterable] = useState<boolean>(editingField?.filterable ?? true);
  const [required, setRequired] = useState<boolean>(editingField?.required ?? false);

  const sections = useMemo(() => getSummarySections(t), [t]);
  const { data: enabledTypes } = useGetEnabledCustomFieldTypesQuery();

  useEffect(() => {
    if (!isEditing && enabledTypes && enabledTypes.length > 0) {
      setSelectedType(prev =>
        enabledTypes.includes(prev) ? prev : (enabledTypes[0] as CustomFieldType),
      );
    }
  }, [enabledTypes, isEditing]);
  const [createDefinition, { isLoading: isCreating }] = useCreateCustomFieldDefinitionMutation();
  const [updateDefinition, { isLoading: isUpdating }] = useUpdateCustomFieldDefinitionMutation();

  const isSaving = isCreating || isUpdating;

  const handleAddOption = () => {
    setOptions(prev => [...prev, { id: uuidv4(), label: "", order: prev.length }]);
  };

  const handleDeleteOption = (id: string) => {
    setOptions(prev => {
      const filtered = prev.filter(o => o.id !== id);
      return filtered.map((o, i) => ({ ...o, order: i }));
    });
  };

  const handleOptionLabelChange = (id: string, label: string) => {
    setOptions(prev => prev.map(o => (o.id === id ? { ...o, label } : o)));
  };

  const handleMoveOption = (index: number, direction: "up" | "down") => {
    setOptions(prev => {
      const next = [...prev];
      const swapIndex = direction === "up" ? index - 1 : index + 1;
      if (swapIndex < 0 || swapIndex >= next.length) return prev;
      [next[index], next[swapIndex]] = [next[swapIndex], next[index]];
      return next.map((o, i) => ({ ...o, order: i }));
    });
  };

  const validate = () => {
    if (!name.trim()) return "Field name is required";
    if (!sectionKey) return "Section is required";
    if (TYPES_WITH_OPTIONS.includes(selectedType)) {
      if (options.length === 0) return "At least one option is required";
      if (options.some(o => !o.label.trim())) return "All options must have a label";
      if (options.some(o => o.label.length > 100))
        return "Option labels must be under 100 characters";
    }
    return null;
  };

  const handleSave = async () => {
    const error = validate();
    if (error) {
      toast.error(error);
      return;
    }

    try {
      if (isEditing && editingField) {
        await updateDefinition({
          id: editingField.id,
          name: name.trim(),
          sectionKey,
          editPermission,
          options: TYPES_WITH_OPTIONS.includes(selectedType) ? options : undefined,
          showInTable,
          filterable,
          required,
        }).unwrap();
        toast.success("Custom field updated");
      } else {
        const payload: CreateCustomFieldDefinitionInput = {
          name: name.trim(),
          fieldType: selectedType,
          sectionKey,
          editPermission,
          options: TYPES_WITH_OPTIONS.includes(selectedType) ? options : undefined,
          showInTable,
          filterable,
          required,
        };
        await createDefinition(payload).unwrap();
        toast.success("Custom field created");
      }
      onClose();
    } catch {
      toast.error("Failed to save custom field");
    }
  };

  const handleClose = () => {
    setStep(1);
    setName("");
    setSectionKey("");
    setEditPermission(CustomFieldEditPermission.BOTH);
    setOptions([{ id: uuidv4(), label: "", order: 0 }]);
    setShowInTable(true);
    setFilterable(true);
    setRequired(false);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={isOpen => {
        if (!isOpen) handleClose();
      }}
      title={isEditing ? t("customFields.editTitle") : t("customFields.addTitle")}
      size="md"
      footer={
        <>
          <DsButton variant="secondary" onClick={handleClose}>
            {t("customFields.cancel")}
          </DsButton>
          {step === 1 && !isEditing && (
            <DsButton variant="primary" onClick={() => setStep(2)}>
              {t("customFields.next")}
            </DsButton>
          )}
          {step === 2 && (
            <DsButton variant="primary" onClick={() => void handleSave()} disabled={isSaving}>
              {isSaving ? <Spinner size="sm" label="Saving" /> : t("customFields.save")}
            </DsButton>
          )}
        </>
      }
    >
      {step === 1 && (
        <div className="py-2">
          <RadioGroup
            label={t("customFields.selectFieldType")}
            value={selectedType}
            onValueChange={value => setSelectedType(value as CustomFieldType)}
            options={(enabledTypes ?? Object.values(CustomFieldType)).map(type => ({
              value: type,
              label: TYPE_LABELS[type as CustomFieldType] ?? type,
            }))}
          />
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-4 py-2">
          <Field label={t("customFields.fieldName")} id="cf-name">
            <Input
              value={name}
              onChange={e => setName(e.target.value)}
              maxLength={100}
              placeholder={t("customFields.fieldNamePlaceholder")}
            />
          </Field>

          {TYPES_WITH_OPTIONS.includes(selectedType) && (
            <div>
              <p className="text-sm font-medium text-typography-700 mb-2">
                {t("customFields.options")}
              </p>
              <TooltipProvider>
                <div className="flex flex-col gap-2">
                  {options.map((opt, idx) => (
                    <div key={opt.id} className="flex items-center gap-2">
                      <div className="flex-1">
                        <Input
                          id={`cf-option-${opt.id}`}
                          aria-label={`${t("customFields.options")} ${idx + 1}`}
                          value={opt.label}
                          onChange={e => handleOptionLabelChange(opt.id, e.target.value)}
                          placeholder={`${t("customFields.optionPlaceholder")} ${idx + 1}`}
                          maxLength={100}
                        />
                      </div>
                      <Tooltip label={t("customFields.moveUp")}>
                        <DsButton
                          variant="ghost"
                          size="sm"
                          iconOnly
                          aria-label={t("customFields.moveUp")}
                          icon={<ChevronUp size={16} aria-hidden />}
                          onClick={() => handleMoveOption(idx, "up")}
                          disabled={idx === 0}
                        />
                      </Tooltip>
                      <Tooltip label={t("customFields.moveDown")}>
                        <DsButton
                          variant="ghost"
                          size="sm"
                          iconOnly
                          aria-label={t("customFields.moveDown")}
                          icon={<ChevronDown size={16} aria-hidden />}
                          onClick={() => handleMoveOption(idx, "down")}
                          disabled={idx === options.length - 1}
                        />
                      </Tooltip>
                      <Tooltip label={t("customFields.deleteOption")}>
                        <DsButton
                          variant="ghost"
                          size="sm"
                          iconOnly
                          aria-label={t("customFields.deleteOption")}
                          icon={<Trash2 size={16} aria-hidden />}
                          onClick={() => handleDeleteOption(opt.id)}
                          disabled={options.length === 1}
                        />
                      </Tooltip>
                    </div>
                  ))}
                </div>
              </TooltipProvider>
              <div className="mt-2">
                <DsButton
                  variant="link"
                  size="sm"
                  icon={<Plus size={16} />}
                  onClick={handleAddOption}
                >
                  {t("customFields.addOption")}
                </DsButton>
              </div>
            </div>
          )}

          <Field label={t("customFields.section")}>
            <Select
              options={[
                { value: "", label: t("customFields.selectSection") },
                ...sections.map(section => ({ value: section.key, label: section.title })),
              ]}
              value={sectionKey}
              onValueChange={setSectionKey}
            />
          </Field>

          <Field label={t("customFields.whoCanEdit")}>
            <Select
              options={Object.entries(EDIT_PERMISSION_LABELS).map(([value, label]) => ({
                value,
                label,
              }))}
              value={editPermission}
              onValueChange={v => setEditPermission(v as CustomFieldEditPermission)}
            />
          </Field>

          <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2">
            <div>
              <p className="text-sm font-medium text-typography-700">
                {t("customFields.showAsTableColumn")}
              </p>
              <p className="text-xs text-typography-400">
                {t("customFields.showAsTableColumnDesc")}
              </p>
            </div>
            <DsSwitch
              label={<span className="sr-only">{t("customFields.showAsTableColumn")}</span>}
              checked={showInTable}
              onCheckedChange={checked => setShowInTable(checked)}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2">
            <div>
              <p className="text-sm font-medium text-typography-700">
                {t("customFields.allowFiltering")}
              </p>
              <p className="text-xs text-typography-400">{t("customFields.allowFilteringDesc")}</p>
            </div>
            <DsSwitch
              label={<span className="sr-only">{t("customFields.allowFiltering")}</span>}
              checked={filterable}
              onCheckedChange={checked => setFilterable(checked)}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2">
            <div>
              <p className="text-sm font-medium text-typography-700">
                {t("customFields.requireAnswer")}
              </p>
              <p className="text-xs text-typography-400">{t("customFields.requireAnswerDesc")}</p>
            </div>
            <DsSwitch
              label={<span className="sr-only">{t("customFields.requireAnswer")}</span>}
              checked={required}
              onCheckedChange={checked => setRequired(checked)}
            />
          </div>
        </div>
      )}
    </Dialog>
  );
};

export default CustomFieldModal;
