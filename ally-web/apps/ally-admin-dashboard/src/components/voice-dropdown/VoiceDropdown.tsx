import { useEffect } from "react";

import { Controller } from "react-hook-form";

import { Dropdown } from "@ally-ui-mono/design-system";
import { useGetScenarioVoicesQuery } from "@api/simulationStudio";
import { en } from "@constants";
import { getSimulationVoiceOptions } from "@utils";

interface VoiceDropdownProps {
  id?: string;
  label?: string;
  formMethods: any;
  isMandatory?: boolean;
}

export const VoiceDropdown: React.FC<VoiceDropdownProps> = ({
  id = "voiceId",
  label = en.simulation.voice,
  formMethods,
  isMandatory,
}) => {
  const { data } = useGetScenarioVoicesQuery({});

  const {
    formState: { errors },
    setValue,
    getValues,
  } = formMethods;

  useEffect(() => {
    if (data && data.length > 0) {
      const currentValue = getValues(id);
      if (!currentValue) {
        const voiceOptions = getSimulationVoiceOptions(data);
        if (voiceOptions.length > 0) {
          setValue(id, voiceOptions[0].value);
        }
      }
    }
  }, [data, id, setValue, getValues]);

  return (
    <div className="flex flex-col gap-2">
      <label className="text-typography-900 text-base cursor-pointer flex items-center gap-1">
        {label}
        <span className="text-destructive-500">*</span>
      </label>
      <Controller
        name={id}
        control={formMethods.control}
        defaultValue={formMethods.getValues(id) ?? ""}
        rules={{ required: isMandatory ? `${label} is required` : false }}
        render={({ field }) => (
          <Dropdown
            id={id}
            aria-label={label}
            options={getSimulationVoiceOptions(data ?? [])}
            placeholder={en.common.select}
            value={field.value ?? ""}
            onValueChange={field.onChange}
          />
        )}
      />
      {errors[id]?.message.length && (
        <p className="text-destructive-500 text-sm">{errors[id].message}</p>
      )}
    </div>
  );
};
