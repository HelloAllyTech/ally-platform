import { FC, useState } from "react";

import { Input } from "@ally-ui-mono/design-system";

interface AttemptLimitFieldProps {
  /** The form's current limit; `null` = unlimited. */
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  /** What the server holds for this item; `undefined` when it has never been saved. */
  savedValue: number | null | undefined;
  /**
   * The course is published and this item exists on the server. The limit can
   * then only go up, through its own endpoint: the structure PUT treats it as
   * structural and 409s once learners are enrolled.
   */
  isLive: boolean;
  /** The caller may author courses (Create Courses). */
  canEdit: boolean;
}

/**
 * An attempt limit: an Unlimited checkbox beside a number box. Shared by every
 * component that has one (quiz, annotation) so the live-course rules match.
 *
 * Emptying the box while retyping must not read as "Unlimited" (that is the
 * checkbox's job), so an empty box is only a local draft: the form keeps its
 * last number until a new one is typed, and blur restores it.
 *
 * On a live course the floor is the saved limit + 1; an already-unlimited item
 * has nothing higher, so both controls lock.
 */
export const AttemptLimitField: FC<AttemptLimitFieldProps> = ({
  value,
  onChange,
  savedValue,
  isLive,
  canEdit,
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const saved = savedValue ?? null;
  const locked = isLive && (!canEdit || saved === null);
  const min = isLive && saved !== null ? saved + 1 : 1;
  const unlimited = value == null;

  return (
    <div className="flex items-center gap-2">
      <label className="flex items-center gap-1 text-xs text-typography-600">
        <input
          type="checkbox"
          checked={unlimited}
          disabled={locked}
          onChange={event => onChange(event.target.checked ? null : isLive ? saved : 1)}
        />
        Unlimited
      </label>
      <div className="w-24">
        <Input
          type="number"
          min={min}
          disabled={unlimited || locked}
          value={draft ?? value ?? ""}
          onChange={event => {
            const text = event.target.value;
            if (text === "") {
              setDraft("");
              return;
            }
            setDraft(null);
            onChange(Number(text));
          }}
          onBlur={() => {
            setDraft(null);
            // `min` only constrains the spinner and validity, not typing.
            if (isLive && value != null && value < min) {
              onChange(saved);
            }
          }}
          onWheel={event => event.currentTarget.blur()}
        />
      </div>
    </div>
  );
};
