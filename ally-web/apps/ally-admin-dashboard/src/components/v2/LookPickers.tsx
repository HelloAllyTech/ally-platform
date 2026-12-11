import "./pickers.css";

import React, { useId } from "react";

/** Colour swatches; each is named (the first is usually "{preset}'s colour"). */
export const SwatchPicker: React.FC<{
  label: string;
  swatches: { hex: string; name: string }[];
  value: string;
  disabled?: boolean;
  onChange: (hex: string) => void;
}> = ({ label, swatches, value, disabled, onChange }) => (
  <div className="cp1-swatches" role="group" aria-label={label}>
    {swatches.map(s => (
      <button
        key={s.hex}
        type="button"
        className="cp1-swatch"
        style={{ background: s.hex }}
        aria-pressed={value.toUpperCase() === s.hex.toUpperCase()}
        aria-label={s.name}
        disabled={disabled}
        onClick={() => onChange(s.hex)}
      />
    ))}
  </div>
);

export interface ChoiceRow {
  id: string;
  name: string;
  /** Drawn beside the name (a font sample). */
  sample?: string;
  sampleFont?: string;
  /** A short note at the end ("Calm's font"). */
  note?: string;
}

/**
 * Full-width rows: a single choice (`role="radio"`, for fonts) or a list of things to pick from
 * (plain buttons, for the welcome media).
 */
export const ChoiceRows: React.FC<{
  label: string;
  /** Show the label above the rows (a question the rows answer); otherwise it is read, not seen. */
  showLabel?: boolean;
  rows: ChoiceRow[];
  value?: string | null;
  radio?: boolean;
  disabled?: boolean;
  onChange: (id: string) => void;
}> = ({ label, showLabel = false, rows, value, radio = false, disabled, onChange }) => {
  const labelId = useId();
  return (
    <div className="ally-field">
      {showLabel && (
        <span id={labelId} className="ally-field__label">
          {label}
        </span>
      )}
      <div
        className="cp1-opts"
        role={radio ? "radiogroup" : "group"}
        aria-label={showLabel ? undefined : label}
        aria-labelledby={showLabel ? labelId : undefined}
      >
        {rows.map(r => (
          <button
            key={r.id}
            type="button"
            role={radio ? "radio" : undefined}
            aria-checked={radio ? r.id === value : undefined}
            className="cp1-opt"
            disabled={disabled}
            onClick={() => onChange(r.id)}
          >
            <span className="cp1-opt__name">{r.name}</span>
            {r.sample && (
              <span className="cp1-opt__sample" style={{ fontFamily: r.sampleFont }}>
                {r.sample}
              </span>
            )}
            {r.note && <span className="ally-small">{r.note}</span>}
          </button>
        ))}
      </div>
    </div>
  );
};
