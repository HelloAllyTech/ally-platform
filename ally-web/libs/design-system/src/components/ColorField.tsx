import { useField } from "./Field";

export interface ColorFieldProps {
  /** A hex colour value; an empty string shows the browser's default colour. */
  value: string;
  onValueChange: (hex: string) => void;
  disabled?: boolean;
  /** Needed unless the field sits in a Field (whose label names it) or has an `id` with a label. */
  "aria-label"?: string;
  /** Defaults to the surrounding Field's id. */
  id?: string;
  "data-testid"?: string;
}

/** A native colour picker (`input[type=color]`) in the library's control look. */
export function ColorField({
  value,
  onValueChange,
  disabled = false,
  "aria-label": ariaLabel,
  id: idProp,
  "data-testid": testId,
}: ColorFieldProps) {
  const field = useField();
  const id = idProp ?? field?.id;
  if (!ariaLabel && !id) {
    throw new Error("ColorField: needs an aria-label, an id with a label, or a Field");
  }
  return (
    <input
      type="color"
      id={id}
      aria-label={ariaLabel}
      aria-describedby={field?.describedBy}
      aria-invalid={field?.invalid || undefined}
      data-testid={testId}
      value={value}
      disabled={disabled}
      onChange={e => onValueChange(e.target.value)}
      className="h-ds-control w-ds-12 cursor-pointer rounded-ds-control border border-ds-line-strong bg-ds-surface p-ds-1 hover:border-ds-muted disabled:cursor-not-allowed disabled:bg-ds-sunken disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ds-accent"
    />
  );
}
