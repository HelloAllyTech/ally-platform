import "./pickers.css";

import React, { useId } from "react";

/**
 * CP1: the chat page Look tab's choosers, as design-system tiles (beside `ColourPicker` and
 * `DesignCard`). Presentation only: every label and value comes from the caller.
 */

export interface PresetTile {
  id: string;
  name: string;
  desc: string;
  suggestedFor: string;
  /** The look's own heading font and weight, for its name. */
  headFont: string;
  headWeight: number;
  /** Light and dark backgrounds, its colour, and its light and dark text. */
  lightBg: string;
  darkBg: string;
  accent: string;
  lightInk: string;
  darkInk: string;
}

/** The presets as cards: light and dark side by side, the name in the look's own heading font. */
export const PresetPicker: React.FC<{
  presets: PresetTile[];
  value: string;
  pickedLabel: string;
  disabled?: boolean;
  onChange: (id: string) => void;
}> = ({ presets, value, pickedLabel, disabled, onChange }) => (
  <div className="cp1-presets">
    {presets.map(p => {
      const picked = p.id === value;
      return (
        <button
          key={p.id}
          type="button"
          className="cp1-preset"
          aria-pressed={picked}
          disabled={disabled}
          onClick={() => onChange(p.id)}
          data-testid={`preset-${p.id}`}
        >
          <span
            className="cp1-preset__strip"
            aria-hidden="true"
            style={{
              background: `linear-gradient(90deg, ${p.lightBg} 0 50%, ${p.darkBg} 50% 100%)`,
            }}
          >
            <i style={{ background: p.accent, width: "60%" }} />
            <i style={{ background: p.lightInk, width: "80%" }} />
            <i style={{ background: p.darkInk, width: "40%", marginLeft: "auto" }} />
          </span>
          <span className="cp1-preset__meta">
            <span
              className="cp1-preset__name"
              style={{ fontFamily: p.headFont, fontWeight: p.headWeight }}
            >
              {p.name}
            </span>
            <span className="cp1-preset__desc">{p.desc}</span>
            <span className="cp1-preset__for">{p.suggestedFor}</span>
          </span>
          {picked && (
            <>
              <span className="cp1-preset__tick" aria-hidden="true">
                ✓
              </span>
              <span className="ally-sr-only">{pickedLabel}</span>
            </>
          )}
        </button>
      );
    })}
  </div>
);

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
