import { useField } from "./Field";

export interface SliderProps {
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  /** Needed unless the slider sits in a Field (whose label names it) or has an `id` with a label. */
  "aria-label"?: string;
  /** Defaults to the surrounding Field's id. */
  id?: string;
  /** Shows the current value next to the track. */
  showValue?: boolean;
  /** Turns the number into the text that is shown and announced (`aria-valuetext`). */
  formatValue?: (value: number) => string;
}

/** Single-value range input (a native `input[type=range]`, tinted with the accent token). */
export function Slider({
  value,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  "aria-label": ariaLabel,
  id: idProp,
  showValue = false,
  formatValue,
}: SliderProps) {
  const field = useField();
  const id = idProp ?? field?.id;
  if (!ariaLabel && !id) {
    throw new Error("Slider: needs an aria-label, an id with a label, or a Field");
  }
  const text = formatValue ? formatValue(value) : String(value);
  return (
    <div className="flex items-center gap-ds-3">
      <input
        type="range"
        id={id}
        aria-label={ariaLabel}
        aria-describedby={field?.describedBy}
        aria-valuetext={formatValue ? text : undefined}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={e => onValueChange(Number(e.target.value))}
        className="h-ds-control w-full accent-ds-accent disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent"
      />
      {showValue && (
        <output className="ds-type-body-compact min-w-ds-8 text-right text-ds-ink">{text}</output>
      )}
    </div>
  );
}
