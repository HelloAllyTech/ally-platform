import {
  createContext,
  forwardRef,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";

import { AlertCircle } from "lucide-react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

interface FieldCtx {
  id: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
}
const Ctx = createContext<FieldCtx | null>(null);

export interface FieldProps {
  label: string;
  /** Shown under the control while there is no error. */
  hint?: string;
  /** Validation message. Setting it marks the control invalid. */
  error?: string;
  required?: boolean;
  children: ReactNode;
}

/** Label above, control, then hint or error: the one form-row layout. */
export function Field({ label, hint, error, required = false, children }: FieldProps) {
  const id = useId();
  const msgId = `${id}-msg`;
  const message = error ?? hint;
  return (
    <Ctx.Provider
      value={{ id, describedBy: message ? msgId : undefined, invalid: Boolean(error), required }}
    >
      <div className="flex flex-col gap-ds-1">
        <label htmlFor={id} className="ds-type-label text-ds-ink">
          {label}
          {required && (
            <span aria-hidden className="text-ds-danger">
              {" "}
              *
            </span>
          )}
        </label>
        {children}
        {message && (
          <p
            id={msgId}
            role={error ? "alert" : undefined}
            className={cx(
              "ds-type-caption flex items-center gap-ds-1",
              error ? "text-ds-danger" : "text-ds-muted",
            )}
          >
            {error && <AlertCircle aria-hidden className="h-3.5 w-3.5 shrink-0" />}
            {message}
          </p>
        )}
      </div>
    </Ctx.Provider>
  );
}

export const useField = () => useContext(Ctx);

const CONTROL = cx(
  "w-full rounded-ds-control border bg-ds-surface px-ds-3 text-ds-ink placeholder:text-ds-muted ds-type-body-compact",
  "transition-[border-color,box-shadow] duration-ds-fast ease-ds-standard",
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ds-accent",
  "disabled:cursor-not-allowed disabled:bg-ds-sunken disabled:opacity-60",
);
const border = (invalid: boolean) =>
  invalid ? "border-ds-danger" : "border-ds-line-strong hover:border-ds-muted";

export type InputProps = NoStyle<InputHTMLAttributes<HTMLInputElement>>;

export const Input = forwardRef<HTMLInputElement, InputProps>((rawProps, ref) => {
  const props = stripStyle(rawProps);
  const f = useField();
  return (
    <input
      ref={ref}
      id={f?.id}
      aria-describedby={f?.describedBy}
      aria-invalid={f?.invalid || undefined}
      required={f?.required}
      {...props}
      className={cx(CONTROL, "h-ds-control", border(Boolean(f?.invalid)))}
    />
  );
});

export type TextareaProps = NoStyle<TextareaHTMLAttributes<HTMLTextAreaElement>>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>((rawProps, ref) => {
  const props = stripStyle(rawProps);
  const f = useField();
  return (
    <textarea
      ref={ref}
      id={f?.id}
      rows={4}
      aria-describedby={f?.describedBy}
      aria-invalid={f?.invalid || undefined}
      required={f?.required}
      {...props}
      className={cx(CONTROL, "min-h-24 resize-y py-ds-2", border(Boolean(f?.invalid)))}
    />
  );
});
