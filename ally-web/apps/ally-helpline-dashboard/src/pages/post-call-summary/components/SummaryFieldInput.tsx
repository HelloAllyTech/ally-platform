import { FC, ReactNode } from "react";

import { Combobox, Dropdown, Input, Select, Textarea } from "@ally-ui-mono/design-system";
import { TextField } from "@components";
import { carbonField } from "@constants/carbonFieldStyles";
import { formFieldProtectionProps } from "@constants/formFieldProtection";
import { SummaryFieldKey } from "@types";

import { FieldType, SummaryField } from "../types";

/**
 * A server-searched list shrinks as the reader types, so the chosen option can drop out of it and
 * its label would vanish from the closed field. Keep it in the list.
 */
const withChosen = (options: string[], chosen: string | null | undefined): string[] =>
  chosen && !options.includes(chosen) ? [chosen, ...options] : options;

interface SummaryFieldInputProps {
  field: SummaryField;
  /** Display/edit value for the field ("--" placeholder is applied by the caller's value). */
  value: string | null;
  /** Whether the input is read-only/disabled. */
  disabled: boolean;
  /** Resolved options for Dropdown fields (already includes any dynamic options). */
  options?: string[];
  /** Whether to render the field label above a Multiline input (CallSummary's labelShownSections). */
  showLabel?: boolean;
  onChange: (key: string, value: string) => void;
  /** Search handler for the Location dropdown. */
  onSearch?: (query: string) => void;
  /** Enhance affordances (post-call summary only). */
  isEnhancing?: boolean;
  enhanceStartAdornment?: ReactNode;
  enhanceEndAdornment?: ReactNode;
  /**
   * Visual language. "default" (post-call summary page) is unchanged; "carbon"
   * renders IBM Carbon-style raw controls (label above, gray fill, bottom
   * border) for the manual "New note" drawer.
   */
  variant?: "default" | "carbon";
}

/**
 * Presentational renderer for a single built-in summary field. Extracted from
 * CallSummary so the post-call summary page and the manual "New note" drawer
 * render built-in fields identically. The host computes the value, disabled
 * state, dropdown options and (optionally) enhance affordances and passes them
 * in — this component only renders.
 */
const SummaryFieldInput: FC<SummaryFieldInputProps> = ({
  field,
  value,
  disabled,
  options,
  showLabel,
  onChange,
  onSearch,
  isEnhancing = false,
  enhanceStartAdornment,
  enhanceEndAdornment,
  variant = "default",
}) => {
  if (variant === "carbon") {
    const labelEl = <label className={carbonField.label}>{field.label}</label>;

    if (field.type === FieldType.Dropdown) {
      const dropdownOptions = [
        { value: "", label: field.placeholder ?? "--" },
        ...(options ?? []).map(opt => ({ value: opt, label: opt })),
      ];
      return (
        <div className={carbonField.group}>
          {labelEl}
          {dropdownOptions.length >= 8 ? (
            <Combobox
              id={`summary-field-${field.key}`}
              aria-label={field.label}
              disabled={disabled}
              value={value ?? ""}
              onValueChange={next => onChange(field.key, next)}
              options={dropdownOptions}
            />
          ) : (
            <Select
              id={`summary-field-${field.key}`}
              aria-label={field.label}
              disabled={disabled}
              value={value ?? ""}
              onValueChange={next => onChange(field.key, next)}
              options={dropdownOptions}
            />
          )}
        </div>
      );
    }

    if (field.type === FieldType.Multiline) {
      return (
        <div className={carbonField.group}>
          {labelEl}
          <Textarea
            id={`summary-field-${field.key}`}
            aria-label={field.label}
            disabled={disabled}
            rows={field.key === SummaryFieldKey.SessionSummary ? 8 : 4}
            placeholder={field.placeholder}
            value={value ?? ""}
            onChange={e => onChange(field.key, e.target.value)}
            {...formFieldProtectionProps}
          />
        </div>
      );
    }

    return (
      <div className={carbonField.group}>
        {labelEl}
        <Input
          type={field.type === FieldType.Number ? "number" : "text"}
          disabled={disabled}
          placeholder={field.placeholder}
          value={value ?? ""}
          onChange={e => onChange(field.key, e.target.value)}
          {...formFieldProtectionProps}
          // Scrolling over a focused number input silently changes its value
          // in the browser — blur so the page scrolls instead of the value.
          onWheel={e => {
            if (field.type === FieldType.Number) {
              e.currentTarget.blur();
            }
          }}
        />
      </div>
    );
  }

  switch (field.type) {
    case FieldType.Dropdown:
      return (
        <div className="flex gap-1 items-center">
          <span className="font-medium text-lg text-typography-800">{`${field.label}: `}</span>
          <div className="min-w-48">
            <Dropdown
              aria-label={field.label}
              disabled={disabled}
              placeholder={field.placeholder ?? "--"}
              value={value ?? undefined}
              onValueChange={selected => onChange(field.key, selected)}
              onQueryChange={field.key === SummaryFieldKey.Location ? onSearch : undefined}
              options={withChosen(options ?? [], value).map(label => ({ value: label, label }))}
            />
          </div>
        </div>
      );
    case FieldType.Multiline:
      return (
        <div className="flex flex-col gap-1">
          {showLabel && (
            <span className="font-medium text-lg text-typography-800">{`${field.label}: `}</span>
          )}
          {disabled ? (
            // Read-only display: a bordered, focusable textarea invites the
            // reader to click into it expecting to edit or select text, then
            // nothing happens — the dead-click source on /scribe-logs for
            // read-only narrative sections like "Objective Observations" and
            // "Plans for Next Call". Match the Text/Number case below and
            // render plain wrapping text instead.
            <span
              className={`font-primary whitespace-pre-wrap break-words ${
                field.isEditable ? "text-ds-ink" : "text-ds-muted"
              }`}
              style={{ fontSize: "16px" }}
            >
              {value || "--"}
            </span>
          ) : (
            <TextField
              value={isEnhancing ? "" : value || ""}
              onChange={e => onChange(field.key, e.target.value)}
              multiline
              rows={field.key === SummaryFieldKey.SessionSummary ? 10 : 4}
              className="w-full"
              inputStyles={{
                color: field.isEditable ? "var(--ds-ink)" : "var(--ds-muted)",
                fontSize: "16px",
                cursor: isEnhancing ? "not-allowed" : "auto",
              }}
              placeholder={isEnhancing ? "" : field.placeholder}
              showBorder={false}
              InputProps={{
                startAdornment: enhanceStartAdornment,
                endAdornment: enhanceEndAdornment,
              }}
            />
          )}
        </div>
      );
    case FieldType.Number:
    case FieldType.Text:
    default:
      return (
        <div>
          {/* items-start so the label stays aligned to the first line when a
              long value wraps to multiple lines. */}
          <div className="flex items-start">
            <span className="font-medium text-lg text-typography-800">{`${field.label}: `}</span>
            <div className="flex-1 min-w-0">
              {disabled ? (
                // Read-only display: render the value as wrapping text. A
                // single-line input truncates/scrolls long values (e.g. Intake
                // notes) sideways instead of wrapping. Its line box matches the
                // label's (text-lg = 28px) so, top-aligned, the two share a line
                // instead of the smaller value riding high; pl-1 restores the
                // gap the label's trailing space loses inside a flex row.
                <span
                  className={`block pl-1 font-primary whitespace-pre-wrap break-words ${
                    field.isEditable ? "text-ds-ink" : "text-ds-muted"
                  }`}
                  style={{ fontSize: "16px", lineHeight: "28px" }}
                >
                  {value ?? "--"}
                </span>
              ) : (
                <TextField
                  value={value ?? "--"}
                  onChange={e => onChange(field.key, e.target.value)}
                  placeholder={field.placeholder}
                  inputStyles={{
                    color: field.isEditable ? "var(--ds-ink)" : "var(--ds-muted)",
                    fontSize: "16px",
                  }}
                  InputProps={{ readOnly: disabled }}
                  showBorder={false}
                />
              )}
            </div>
          </div>
          {field.key === "clientId" && (
            <hr className="border-0 border-t" style={{ width: "90%", marginTop: "6px" }} />
          )}
        </div>
      );
  }
};

export default SummaryFieldInput;
