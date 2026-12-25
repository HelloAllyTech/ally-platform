import { FC, ReactNode, useState, useEffect, useRef } from "react";

import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";

import { Checkbox, Combobox, Input, Select, Spinner } from "@ally-ui-mono/design-system";
import {
  DropdownField,
  FilterableMultiSelect,
  DatePicker,
  DatePickerInput,
} from "@ally-ui-mono/ui-shared";
import { useGetCustomFieldValuesQuery } from "@api";
import TextField from "@components/text-field";
import { Permissions } from "@constants";
import { carbonField } from "@constants/carbonFieldStyles";
import { formFieldProtectionProps } from "@constants/formFieldProtection";
import { useCustomFieldsEnabled } from "@hooks";
import { RootState } from "@store";
import { CustomFieldType, CustomFieldValue, SingleSelectOption } from "@types";

import {
  formatCustomFieldDate,
  normalizeCustomFieldDate,
  parseCustomFieldDate,
  toCustomFieldDate,
} from "./customFieldDate";
import { canEditCustomField, isBlankAnswer } from "./requiredFields";
import { optionLabel, resolveOptionId, resolveOptionIds } from "./selectValues";

interface CustomFieldValuesPanelProps {
  chatId: number;
  canEdit?: boolean;
  isCounsellor?: boolean;
  filterSectionKey?: string;
  // Controlled mode — when provided, skip internal fetch and use parent state
  externalFieldValues?: CustomFieldValue[];
  externalLocalValues?: Record<string, string | null>;
  onValueChange?: (fieldDefinitionId: string, value: string | null) => void;
  // Visual language. "default" is unchanged (post-call summary, call detail).
  // "carbon" renders IBM Carbon-style raw controls for the manual "New note" drawer.
  variant?: "default" | "carbon";
  /**
   * Show unanswered required fields as errors (red), after the counsellor
   * tried to finish. Before that they carry a quieter "Answer required" hint.
   */
  highlightMissing?: boolean;
}

const CustomFieldValuesPanel: FC<CustomFieldValuesPanelProps> = ({
  chatId,
  canEdit = true,
  isCounsellor,
  filterSectionKey,
  externalFieldValues,
  externalLocalValues,
  onValueChange,
  variant = "default",
  highlightMissing = false,
}) => {
  const { t } = useTranslation();
  const { permissions } = useSelector((state: RootState) => state.user);
  const isAdmin = permissions?.includes(Permissions.MANAGE_CUSTOM_FIELD_DEFINITIONS);
  const effectiveIsCounsellor = isCounsellor ?? !isAdmin;

  const isControlled =
    externalFieldValues !== undefined &&
    externalLocalValues !== undefined &&
    onValueChange !== undefined;

  // Standalone mode: fetch internally
  const { data: customFieldsEnabled, isLoading: isFeatureLoading } = useCustomFieldsEnabled({
    skip: isControlled,
  });
  const customFieldsActive = isControlled ? true : customFieldsEnabled !== false;
  const { data: fetchedFieldValues, isLoading } = useGetCustomFieldValuesQuery(chatId, {
    skip: isControlled || !chatId || !customFieldsActive,
  });

  // Standalone internal state
  const [localValues, setLocalValues] = useState<Record<string, string | null>>({});
  const seededChatIdRef = useRef<number | null>(null);

  // Seed once per chat so a background refetch doesn't overwrite in-progress edits.
  useEffect(() => {
    if (!isControlled && fetchedFieldValues && seededChatIdRef.current !== chatId) {
      const initial: Record<string, string | null> = {};
      fetchedFieldValues.forEach(f => {
        initial[f.fieldDefinitionId] = f.value ?? null;
      });
      setLocalValues(initial);
      seededChatIdRef.current = chatId;
    }
  }, [fetchedFieldValues, isControlled, chatId]);

  if (!isControlled && (isFeatureLoading || isLoading)) {
    if (filterSectionKey) return null;
    return (
      <div className="flex justify-center py-4">
        <Spinner label="Loading custom fields" size="sm" />
      </div>
    );
  }

  if (!isControlled && !customFieldsActive) return null;

  const allFieldValues = isControlled ? externalFieldValues : (fetchedFieldValues ?? []);
  const currentLocalValues = isControlled ? externalLocalValues : localValues;
  const handleChange = isControlled
    ? onValueChange
    : (id: string, val: string | null) => setLocalValues(prev => ({ ...prev, [id]: val }));

  if (!allFieldValues || allFieldValues.length === 0) return null;

  const visibleFieldValues = filterSectionKey
    ? allFieldValues.filter(f => f.sectionKey === filterSectionKey)
    : allFieldValues;

  if (visibleFieldValues.length === 0) return null;

  const canEditField = (field: CustomFieldValue): boolean =>
    canEditCustomField(field, {
      canEdit,
      isAdmin: Boolean(isAdmin),
      isCounsellor: effectiveIsCounsellor,
    });

  // A required field's label carries an asterisk wherever it is shown.
  const fieldLabel = (field: CustomFieldValue): string =>
    field.required ? `${field.name} *` : field.name;

  const renderField = (field: CustomFieldValue, isEditable: boolean, value: string | null) => {
    if (field.fieldType === CustomFieldType.TEXT || field.fieldType === CustomFieldType.NUMBER) {
      return (
        <div key={field.fieldDefinitionId}>
          <div className="flex items-center">
            <span className="font-medium text-lg text-typography-800 md:whitespace-nowrap">
              {`${fieldLabel(field)}: `}
            </span>
            <div className="flex-1 min-w-0">
              <TextField
                value={value ?? ""}
                onChange={e => handleChange(field.fieldDefinitionId, e.target.value || null)}
                type={field.fieldType === CustomFieldType.NUMBER ? "number" : "text"}
                inputStyles={{
                  color: isEditable ? "var(--ds-ink)" : "var(--ds-muted)",
                  fontSize: "16px",
                }}
                InputProps={{ readOnly: !isEditable }}
                showBorder={false}
              />
            </div>
          </div>
        </div>
      );
    }

    if (field.fieldType === CustomFieldType.SINGLE_SELECT) {
      const selectedLabel = optionLabel(field, value) ?? "--";
      return (
        <div key={field.fieldDefinitionId} className="flex gap-1 items-center">
          <span className="font-medium text-lg text-typography-800 md:whitespace-nowrap">
            {`${fieldLabel(field)}: `}
          </span>
          <DropdownField
            // The summary scrolls inside its own panel; an inline list near its
            // bottom edge is cut off (Tags → Name of Institution, Review Stage).
            portal
            disabled={!isEditable}
            value={selectedLabel}
            valueClassName={`${isEditable ? "text-typography-900" : "text-typography-800"} text-lg font-primary`}
            onChange={label => {
              const opt = field.options?.find(o => o.label === label);
              handleChange(field.fieldDefinitionId, opt?.id ?? null);
            }}
            options={(field.options ?? []).map(o => o.label)}
          />
        </div>
      );
    }

    if (field.fieldType === CustomFieldType.MULTI_SELECT) {
      const selectedIds = resolveOptionIds(field, value);
      const selectedOptions = (field.options ?? []).filter(o => selectedIds.includes(o.id));
      return (
        <div key={field.fieldDefinitionId}>
          <div className="flex items-center">
            <span className="font-medium text-lg text-typography-800 md:whitespace-nowrap">
              {`${fieldLabel(field)}: `}
            </span>
            {isEditable ? (
              <div className="flex-1 min-w-0">
                <FilterableMultiSelect
                  id={`cf-multi-${field.fieldDefinitionId}`}
                  items={field.options ?? []}
                  itemToString={(item: SingleSelectOption | null) => item?.label ?? ""}
                  selectedItems={selectedOptions}
                  placeholder="Select"
                  onChange={({ selectedItems }) => {
                    const ids = (selectedItems ?? []).map((o: SingleSelectOption) => o.id);
                    const stored = ids.length === 0 ? null : JSON.stringify(ids);
                    handleChange(field.fieldDefinitionId, stored);
                  }}
                />
              </div>
            ) : (
              <span className="text-lg font-primary text-typography-800">
                {selectedOptions.length > 0 ? selectedOptions.map(o => o.label).join(", ") : "—"}
              </span>
            )}
          </div>
        </div>
      );
    }

    if (field.fieldType === CustomFieldType.DATE) {
      // A DATE value is a calendar date stored as YYYY-MM-DD, so it is read
      // and written through these helpers rather than `new Date(value)` /
      // `toISOString()` — that pair used to store local midnight as an instant,
      // which in IST is 18:30 the previous day.
      const pickedDate = parseCustomFieldDate(value);
      return (
        <div key={field.fieldDefinitionId} className="flex items-center gap-1">
          <span className="font-medium text-lg text-typography-800 md:whitespace-nowrap">
            {`${fieldLabel(field)}: `}
          </span>
          {isEditable ? (
            <DatePicker
              datePickerType="single"
              value={pickedDate ? [pickedDate] : []}
              onChange={(dates: Date[]) => {
                const date = dates?.[0];
                handleChange(field.fieldDefinitionId, date ? toCustomFieldDate(date) : null);
              }}
            >
              <DatePickerInput
                id={`cf-date-${field.fieldDefinitionId}`}
                labelText={field.name}
                hideLabel
                placeholder="mm/dd/yyyy"
                {...formFieldProtectionProps}
              />
            </DatePicker>
          ) : (
            <span className="text-lg font-primary text-typography-800">
              {formatCustomFieldDate(value) ?? "—"}
            </span>
          )}
        </div>
      );
    }

    if (field.fieldType === CustomFieldType.BOOLEAN) {
      // Anything other than the literal "true"/"false" is unanswered, not a
      // "No" — same "--" no-selection convention as SINGLE_SELECT above.
      // Falling through to "No" for an unset value made every Yes/No field
      // look like it was already answered "No" before a counsellor ever
      // touched it.
      const boolLabel = value === "true" ? "Yes" : value === "false" ? "No" : "--";
      return (
        <div key={field.fieldDefinitionId} className="flex gap-1 items-center">
          <span className="font-medium text-lg text-typography-800 md:whitespace-nowrap">
            {`${fieldLabel(field)}: `}
          </span>
          <DropdownField
            portal
            disabled={!isEditable}
            value={boolLabel}
            valueClassName={`${isEditable ? "text-typography-900" : "text-typography-800"} text-lg font-primary`}
            onChange={v =>
              handleChange(
                field.fieldDefinitionId,
                v === "Yes" ? "true" : v === "No" ? "false" : null,
              )
            }
            options={["--", "Yes", "No"]}
          />
        </div>
      );
    }

    return null;
  };

  // IBM Carbon-style renderer (label above, gray fill, bottom border) for the
  // "New note" drawer. Uses raw controls but the SAME value encoding as
  // renderField (single-select stores option id, multi-select stores a JSON
  // id array, date stores ISO, boolean stores "true"/"false").
  const renderCarbonField = (
    field: CustomFieldValue,
    isEditable: boolean,
    value: string | null,
  ) => {
    const labelEl = <label className={carbonField.label}>{fieldLabel(field)}</label>;

    if (field.fieldType === CustomFieldType.TEXT || field.fieldType === CustomFieldType.NUMBER) {
      return (
        <div key={field.fieldDefinitionId} className={carbonField.group}>
          {labelEl}
          <Input
            type={field.fieldType === CustomFieldType.NUMBER ? "number" : "text"}
            disabled={!isEditable}
            value={value ?? ""}
            onChange={e => handleChange(field.fieldDefinitionId, e.target.value || null)}
            {...formFieldProtectionProps}
            // Scrolling over a focused number input silently changes its value
            // in the browser — blur so the page scrolls instead of the value.
            onWheel={e => {
              if (field.fieldType === CustomFieldType.NUMBER) {
                e.currentTarget.blur();
              }
            }}
          />
        </div>
      );
    }

    if (field.fieldType === CustomFieldType.SINGLE_SELECT) {
      return (
        <div key={field.fieldDefinitionId} className={carbonField.group}>
          {labelEl}
          {(() => {
            const selectOptions = [
              { value: "", label: "--" },
              ...(field.options ?? []).map(o => ({ value: o.id, label: o.label })),
            ];
            const props = {
              id: `cf-select-${field.fieldDefinitionId}`,
              "aria-label": field.name,
              options: selectOptions,
              value: resolveOptionId(field, value) ?? "",
              onValueChange: (v: string) => handleChange(field.fieldDefinitionId, v || null),
            };
            return selectOptions.length >= 8 ? (
              <Combobox {...props} disabled={!isEditable} />
            ) : (
              <Select {...props} disabled={!isEditable} />
            );
          })()}
        </div>
      );
    }

    if (field.fieldType === CustomFieldType.MULTI_SELECT) {
      const selectedIds = resolveOptionIds(field, value);
      const toggle = (id: string) => {
        const next = selectedIds.includes(id)
          ? selectedIds.filter(x => x !== id)
          : [...selectedIds, id];
        handleChange(field.fieldDefinitionId, next.length ? JSON.stringify(next) : null);
      };
      return (
        <div key={field.fieldDefinitionId} className={carbonField.group}>
          {labelEl}
          <div className="flex flex-col gap-2 bg-ds-sunken border-b border-ds-line-strong p-3">
            {(field.options ?? []).map(o => (
              <Checkbox
                key={o.id}
                label={o.label}
                disabled={!isEditable}
                checked={selectedIds.includes(o.id)}
                onCheckedChange={() => toggle(o.id)}
              />
            ))}
          </div>
        </div>
      );
    }

    if (field.fieldType === CustomFieldType.DATE) {
      return (
        <div key={field.fieldDefinitionId} className={carbonField.group}>
          {labelEl}
          <Input
            type="date"
            disabled={!isEditable}
            value={normalizeCustomFieldDate(value) ?? ""}
            onChange={e => handleChange(field.fieldDefinitionId, e.target.value || null)}
            {...formFieldProtectionProps}
          />
        </div>
      );
    }

    if (field.fieldType === CustomFieldType.BOOLEAN) {
      return (
        <div key={field.fieldDefinitionId} className={carbonField.group}>
          {labelEl}
          <Select
            id={`cf-bool-${field.fieldDefinitionId}`}
            aria-label={field.name}
            disabled={!isEditable}
            options={[
              { value: "", label: "--" },
              { value: "true", label: "Yes" },
              { value: "false", label: "No" },
            ]}
            value={value ?? ""}
            onValueChange={v => handleChange(field.fieldDefinitionId, v || null)}
          />
        </div>
      );
    }

    return null;
  };

  const baseRenderer = variant === "carbon" ? renderCarbonField : renderField;

  // An unanswered required field the counsellor can answer gets a hint under
  // it, red once they have tried to finish. Read-only viewers see the field as
  // it is: the answer isn't theirs to give.
  const renderer = (
    field: CustomFieldValue,
    isEditable: boolean,
    value: string | null,
  ): ReactNode => {
    const node = baseRenderer(field, isEditable, value);
    if (!node || !field.required || !isEditable || !isBlankAnswer(value)) return node;
    return (
      <div
        key={field.fieldDefinitionId}
        data-testid={`required-missing-${field.fieldDefinitionId}`}
        className={`flex flex-col gap-1 rounded-md ${highlightMissing ? "ring-1 ring-status-alarmDot p-1" : ""}`}
      >
        {node}
        <p
          className={`text-xs ${highlightMissing ? "text-status-alarmFg" : "text-status-ochreFg"}`}
        >
          {t("customFields.requiredUnanswered")}
        </p>
      </div>
    );
  };

  if (filterSectionKey) {
    return (
      <>
        {visibleFieldValues.map(field =>
          renderer(field, canEditField(field), currentLocalValues[field.fieldDefinitionId] ?? null),
        )}
      </>
    );
  }

  // Standalone mode: group by section
  type SectionGroup = { label: string; fields: CustomFieldValue[] };
  const groupedBySection = visibleFieldValues.reduce<Record<string, SectionGroup>>((acc, field) => {
    const key = field.sectionKey;
    if (!acc[key]) acc[key] = { label: field.sectionLabel, fields: [] };
    acc[key].fields.push(field);
    return acc;
  }, {});

  return (
    <div className="mt-4 border-t border-gray-100 pt-4">
      <p className="text-xs font-semibold text-typography-500 uppercase tracking-wide mb-3">
        Custom Fields
      </p>
      {Object.entries(groupedBySection).map(([sectionKey, { label, fields }]) => (
        <div key={sectionKey} className="mb-4">
          <p className="text-xs text-typography-400 mb-2">{label}</p>
          <div className="flex flex-col gap-3">
            {fields.map(field =>
              renderer(
                field,
                canEditField(field),
                currentLocalValues[field.fieldDefinitionId] ?? null,
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

export default CustomFieldValuesPanel;
