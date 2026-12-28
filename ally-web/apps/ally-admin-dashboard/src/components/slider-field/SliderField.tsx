import { UseFormReturn, useController } from "react-hook-form";

import { Field, Slider } from "@ally-ui-mono/design-system";

interface SliderFieldProps {
  id: string;
  label: string;
  formMethods: UseFormReturn<any>;
  min?: number;
  max?: number;
  step?: number;
  /** Initial value used when the form has no stored value for this field. */
  defaultValue?: number;
  isMandatory?: boolean;
  note?: string;
}

const DEFAULT_MIN = 0;
const DEFAULT_MAX = 2;
const DEFAULT_STEP = 0.1;

export const SliderField = ({
  id,
  label,
  formMethods,
  min = DEFAULT_MIN,
  max = DEFAULT_MAX,
  step = DEFAULT_STEP,
  defaultValue,
  isMandatory,
  note,
}: SliderFieldProps) => {
  // Seed the controller's default so a brand-new simulation (no form reset)
  // still carries an explicit value and the slider renders pre-filled.
  const seededDefault = Number.isFinite(Number(defaultValue)) ? Number(defaultValue) : min;

  const {
    field: { value, onChange },
  } = useController({
    name: id,
    control: formMethods.control,
    defaultValue: seededDefault,
  });

  const numericValue = Number.isFinite(Number(value)) ? Number(value) : seededDefault;

  return (
    <div className="flex flex-col gap-3 py-2 w-full">
      <Field label={label} required={isMandatory} hint={note}>
        <Slider
          min={min}
          max={max}
          step={step}
          value={numericValue}
          onValueChange={onChange}
          showValue
          formatValue={v => v.toFixed(1)}
        />
        <div className="flex justify-between ds-type-caption text-ds-muted">
          <span>{min}</span>
          <span>{max}</span>
        </div>
      </Field>
    </div>
  );
};
