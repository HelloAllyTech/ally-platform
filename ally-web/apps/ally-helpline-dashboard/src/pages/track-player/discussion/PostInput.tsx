import { FC, useId, useState } from "react";

import { useTranslation } from "react-i18next";

import { Button, Textarea } from "@ally-ui-mono/design-system";

interface PostInputProps {
  maxLength: number;
  placeholder: string;
  /** Accessible name for the textarea. */
  ariaLabel: string;
  submitLabel: string;
  isSubmitting?: boolean;
  initialValue?: string;
  autoFocus?: boolean;
  rows?: number;
  /** Resolve `true` on success — the input then clears (or the caller unmounts it). */
  onSubmit: (content: string) => Promise<boolean>;
  onCancel?: () => void;
}

/**
 * Plain-text composer used for new posts, replies and inline edits. A
 * character counter tracks `maxLength`; submit is disabled when the text is
 * blank or over the limit.
 */
export const PostInput: FC<PostInputProps> = ({
  maxLength,
  placeholder,
  ariaLabel,
  submitLabel,
  isSubmitting = false,
  initialValue = "",
  autoFocus = false,
  rows = 3,
  onSubmit,
  onCancel,
}) => {
  const { t } = useTranslation();
  const counterId = useId();
  const [value, setValue] = useState(initialValue);

  const isOverLimit = value.length > maxLength;
  const canSubmit = value.trim().length > 0 && !isOverLimit && !isSubmitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    const ok = await onSubmit(value.trim());
    if (ok) setValue("");
  };

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        aria-label={ariaLabel}
        aria-describedby={counterId}
        value={value}
        onChange={event => setValue(event.target.value)}
        placeholder={placeholder}
        rows={rows}
        autoFocus={autoFocus}
      />
      <div className="flex items-center justify-between gap-3">
        <span
          id={counterId}
          aria-live="polite"
          className={`text-xs ${isOverLimit ? "text-destructive-500" : "text-typography-500"}`}
        >
          {t("tracks2.discussion.charCount", { count: value.length, max: maxLength })}
        </span>
        <div className="flex items-center gap-2">
          {onCancel && (
            <Button variant="ghost" size="sm" onClick={onCancel}>
              {t("tracks2.discussion.cancel")}
            </Button>
          )}
          <Button size="sm" onClick={handleSubmit} disabled={!canSubmit}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};
