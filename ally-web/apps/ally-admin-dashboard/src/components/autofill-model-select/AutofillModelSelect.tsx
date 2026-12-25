import { FC } from "react";

import { Combobox, Select } from "@ally-ui-mono/design-system";
import { useGetAutofillModelsQuery } from "@api";
import { DEFAULT_AUTOFILL_MODEL, FALLBACK_AUTOFILL_MODEL_OPTIONS } from "@constants";
import { AutofillModelOption } from "@types";

interface AutofillModelSelectProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Extra classes forwarded to the Select (e.g. width constraints). */
  className?: string;
}

export const AutofillModelSelect: FC<AutofillModelSelectProps> = ({
  value,
  onChange,
  disabled = false,
  className = "",
}) => {
  const { data: models, isLoading } = useGetAutofillModelsQuery();
  const options: AutofillModelOption[] =
    models?.length > 0 ? models : [...FALLBACK_AUTOFILL_MODEL_OPTIONS];
  const effectiveValue = options.some(opt => opt.value === value) ? value : DEFAULT_AUTOFILL_MODEL;

  const openaiOptions = options.filter(opt => opt.provider === "openai");
  const anthropicOptions = options.filter(opt => opt.provider === "anthropic");

  const selectOptions = [
    ...openaiOptions.map(opt => ({ value: opt.value, label: `OpenAI: ${opt.label}` })),
    ...anthropicOptions.map(opt => ({ value: opt.value, label: `Anthropic: ${opt.label}` })),
  ];
  const isDisabled = disabled || isLoading;

  return (
    <div className={className} title={isLoading ? "Loading models..." : undefined}>
      {selectOptions.length >= 8 ? (
        <Combobox
          id="autofill-model-select"
          aria-label="Autofill model"
          options={selectOptions}
          value={effectiveValue}
          onValueChange={onChange}
          disabled={isDisabled}
        />
      ) : (
        <Select
          id="autofill-model-select"
          aria-label="Autofill model"
          options={selectOptions}
          value={effectiveValue}
          onValueChange={onChange}
          disabled={isDisabled}
        />
      )}
    </div>
  );
};
