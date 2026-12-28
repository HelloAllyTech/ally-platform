import { useState, type KeyboardEvent } from "react";

import { Minus, Plus } from "lucide-react";

import { Button } from "./Button";
import { Input, useField } from "./Field";

export interface NumberFieldProps {
  value: number | null;
  /** Called with the new number, or null when the field is emptied. */
  onValueChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  /** Names the minus button, e.g. "Fewer seats". */
  decrementLabel: string;
  /** Names the plus button, e.g. "More seats". */
  incrementLabel: string;
  /** Needed unless the field sits in a Field (whose label names it) or has an `id` with a label. */
  "aria-label"?: string;
  /** Defaults to the surrounding Field's id. */
  id?: string;
  placeholder?: string;
  "data-testid"?: string;
}

const decimals = (n: number) => (String(n).split(".")[1] ?? "").length;

/** A number input with minus and plus buttons. ArrowUp and ArrowDown step it; what you type is
 *  read when you leave the field, then clamped to `min` and `max`. */
export function NumberField({
  value,
  onValueChange,
  min,
  max,
  step = 1,
  disabled = false,
  decrementLabel,
  incrementLabel,
  "aria-label": ariaLabel,
  id: idProp,
  placeholder,
  "data-testid": testId,
}: NumberFieldProps) {
  const field = useField();
  const id = idProp ?? field?.id;
  const [draft, setDraft] = useState<string | null>(null);
  if (!ariaLabel && !id) {
    throw new Error("NumberField: needs an aria-label, an id with a label, or a Field");
  }

  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  const commit = (n: number | null) => {
    if (n !== value) onValueChange(n);
  };
  const stepBy = (dir: 1 | -1) => {
    const base = value ?? (dir === 1 ? (min ?? 0) - step : (max ?? 0) + step);
    const precision = Math.max(decimals(step), decimals(base));
    setDraft(null);
    commit(clamp(Number((base + dir * step).toFixed(precision))));
  };
  const onBlur = () => {
    if (draft === null) return;
    const text = draft.trim().replace(",", ".");
    setDraft(null);
    if (text === "") return commit(null);
    const n = Number(text);
    if (Number.isFinite(n)) commit(clamp(n));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    stepBy(e.key === "ArrowUp" ? 1 : -1);
  };

  return (
    <div className="flex items-center gap-ds-2">
      <Button
        variant="secondary"
        size="xs"
        iconOnly
        aria-label={decrementLabel}
        icon={<Minus aria-hidden />}
        disabled={disabled || (value !== null && min !== undefined && value <= min)}
        onClick={() => stepBy(-1)}
      />
      <Input
        id={id}
        role="spinbutton"
        inputMode="decimal"
        aria-label={ariaLabel}
        aria-valuenow={value ?? undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        data-testid={testId}
        placeholder={placeholder}
        disabled={disabled}
        value={draft ?? (value === null ? "" : String(value))}
        onChange={e => setDraft(e.target.value)}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
      />
      <Button
        variant="secondary"
        size="xs"
        iconOnly
        aria-label={incrementLabel}
        icon={<Plus aria-hidden />}
        disabled={disabled || (value !== null && max !== undefined && value >= max)}
        onClick={() => stepBy(1)}
      />
    </div>
  );
}
