import { FC } from "react";

import { Button, Input } from "@ally-ui-mono/design-system";
import { TrashRed } from "@assets";
import { TextArea } from "@components/design-system-v2/adapters/Controls";
import { en, FORM_FIELD_IDS } from "@constants";
import { SimulationCustomField } from "@types";

import { ToggleSwitch } from "../toggle-switch/ToggleSwitch";

interface CustomFieldGroupProps {
  formMethods: any;
}

interface CustomFieldWithValue extends SimulationCustomField {
  value?: string;
  useInDefaultPrompt?: boolean;
}

export const CustomFieldGroup: FC<CustomFieldGroupProps> = ({ formMethods }) => {
  const { watch, setValue } = formMethods;
  const customFields: CustomFieldWithValue[] = watch(FORM_FIELD_IDS.CUSTOM_FIELDS) || [];

  const handleFieldChange = (id: string, value: string) => {
    const updatedFields = customFields.map(field =>
      field.id === id ? { ...field, value } : field,
    );
    setValue(FORM_FIELD_IDS.CUSTOM_FIELDS, updatedFields, { shouldDirty: true });
  };

  const handleNameChange = (id: string, name: string) => {
    const updatedFields = customFields.map(field => (field.id === id ? { ...field, name } : field));
    setValue(FORM_FIELD_IDS.CUSTOM_FIELDS, updatedFields, { shouldDirty: true });
  };

  const handleDeleteField = (id: string) => {
    const updatedFields = customFields.filter(field => field.id !== id);
    setValue(FORM_FIELD_IDS.CUSTOM_FIELDS, updatedFields, { shouldDirty: true });
  };

  const handleToggleField = (id: string, value: boolean) => {
    const updatedFields = customFields.map(field =>
      field.id === id ? { ...field, useInDefaultPrompt: value } : field,
    );
    setValue(FORM_FIELD_IDS.CUSTOM_FIELDS, updatedFields, { shouldDirty: true });
  };

  const handleAddField = () => {
    const newField: CustomFieldWithValue = {
      id: `${FORM_FIELD_IDS.CUSTOM_FIELDS}${customFields.length + 1}`,
      name: `Custom field ${customFields.length + 1}`,
      useInDefaultPrompt: true,
    };
    setValue(FORM_FIELD_IDS.CUSTOM_FIELDS, [...customFields, newField], { shouldDirty: true });
  };

  return (
    <div className="flex flex-col gap-6 w-full">
      {customFields?.map(field => {
        const useInDefaultPrompt = field.useInDefaultPrompt ?? true;

        return (
          <div key={field.id} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex-1">
                <Input
                  type="text"
                  aria-label={field.name || "Custom field"}
                  value={field.name}
                  onChange={e => handleNameChange(field.id, e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <ToggleSwitch
                  enabled={useInDefaultPrompt}
                  onChange={value => handleToggleField(field.id, value)}
                  label={`${useInDefaultPrompt ? "Disable" : "Enable"} ${field.name}`}
                />
                <Button
                  variant="ghost"
                  size="xs"
                  iconOnly
                  onClick={() => handleDeleteField(field.id)}
                  aria-label={`${en.common.delete} ${field.name}`}
                  icon={<TrashRed className="w-4 h-4 text-ds-danger" />}
                />
              </div>
            </div>
            <TextArea
              id={`custom-field-value-${field.id}`}
              labelText={field.name || "Custom field"}
              hideLabel
              value={field.value || ""}
              onChange={e => handleFieldChange(field.id, e.target.value)}
              rows={6}
            />
          </div>
        );
      })}

      {customFields.length < 3 ? (
        <div className="self-start">
          <Button variant="link" size="sm" onClick={() => handleAddField()}>
            + {en.simulation.newField}
          </Button>
        </div>
      ) : (
        <span className="text-ds-danger ds-type-caption">* {en.simulation.customFieldLimit}</span>
      )}
    </div>
  );
};
