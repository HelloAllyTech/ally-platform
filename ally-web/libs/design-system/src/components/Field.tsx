import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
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
  /** Sits right after the label, e.g. a help tooltip button. */
  labelAddon?: ReactNode;
  /** Fixes the control's id (for tests and deep links); otherwise one is generated. */
  id?: string;
  children: ReactNode;
}

/** Label above, control, then hint or error: the one form-row layout. */
export function Field({
  label,
  hint,
  error,
  required = false,
  labelAddon,
  id: idProp,
  children,
}: FieldProps) {
  const generated = useId();
  const id = idProp ?? generated;
  const msgId = `${id}-msg`;
  const message = error ?? hint;
  const labelEl = (
    <label htmlFor={id} data-ds="field-label" className="ds-type-label text-ds-ink">
      {label}
      {required && (
        <span aria-hidden className="text-ds-danger">
          {" "}
          *
        </span>
      )}
    </label>
  );
  return (
    <Ctx.Provider
      value={{ id, describedBy: message ? msgId : undefined, invalid: Boolean(error), required }}
    >
      <div className="flex flex-col gap-ds-1">
        {labelAddon ? (
          <span className="inline-flex items-center gap-ds-1">
            {labelEl}
            {labelAddon}
          </span>
        ) : (
          labelEl
        )}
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
/** Borderless and transparent, for fields that sit inside another widget or edit text in place. */
const BARE = cx(
  "w-full border-0 bg-transparent px-0 text-ds-ink placeholder:text-ds-muted ds-type-body-compact",
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ds-accent",
  "disabled:cursor-not-allowed disabled:opacity-60",
);
const border = (invalid: boolean) =>
  invalid
    ? "border-ds-danger"
    : "border-ds-line-strong [@media(hover:hover)]:hover:border-ds-muted";

export type InputProps = NoStyle<InputHTMLAttributes<HTMLInputElement>> & {
  /** No border, background, side padding: for an input embedded in a composite widget (a search
   *  row, a tag input, a table cell) or an inline-edit field. Keeps the focus outline. */
  bare?: boolean;
  /** One big centred box for a single character of a code (a one-time passcode): a row of these
   *  makes the code field. */
  code?: boolean;
  /** Code, IDs, URLs and the like: the monospace face, so it can be read exactly. */
  mono?: boolean;
};

export const Input = forwardRef<HTMLInputElement, InputProps>((rawProps, ref) => {
  const { bare = false, code = false, mono = false, ...props } = stripStyle(rawProps);
  const f = useField();
  return (
    <input
      ref={ref}
      id={f?.id}
      aria-describedby={f?.describedBy}
      aria-invalid={f?.invalid || undefined}
      required={f?.required}
      {...props}
      className={
        code
          ? cx(
              "h-14 w-full max-w-14 rounded-none border border-ds-line bg-ds-surface px-0 text-center text-3xl font-medium text-ds-ink sm:h-16 sm:max-w-16",
              "placeholder:text-ds-muted placeholder:font-normal",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ds-accent",
              "disabled:cursor-not-allowed disabled:opacity-60",
            )
          : bare
            ? cx(BARE, "h-ds-control", mono && "font-ds-mono")
            : cx(CONTROL, "h-ds-control", mono && "font-ds-mono", border(Boolean(f?.invalid)))
      }
    />
  );
});

export type TextareaProps = NoStyle<TextareaHTMLAttributes<HTMLTextAreaElement>> & {
  /** No border, background, side padding or minimum height (starts at one row). */
  bare?: boolean;
  /** The height follows the content (starts at one row unless `rows` says otherwise). */
  autoGrow?: boolean;
  /** With `autoGrow`: the most rows it grows to before it scrolls. */
  maxRows?: number;
  /** Takes font, size, line height and colour from its parent and drops all padding, so it lines up
   *  with a mirrored copy of its text drawn behind it (highlights, ghost text) or edits a heading in
   *  place. Implies `bare`. */
  inherit?: boolean;
  /** With `inherit`: no focus outline, for when the widget around it draws the focus itself. */
  quiet?: boolean;
  /** With `inherit`: the typed text is invisible (only the caret shows) because the mirror behind
   *  it draws the text. */
  ghost?: boolean;
  /** With `inherit`: fills the height of its parent instead of sizing by rows. */
  fill?: boolean;
  /** Code-style text, for prompts, templates and other literal text. */
  mono?: boolean;
  /** With `maxLength`: a "n / max" count under the field, turning to the danger colour at the limit. */
  counter?: boolean;
};

const FALLBACK_LINE_HEIGHT = 20;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>((rawProps, ref) => {
  const {
    bare: bareProp = false,
    autoGrow = false,
    maxRows,
    onInput,
    inherit = false,
    quiet = false,
    ghost = false,
    fill = false,
    mono = false,
    counter = false,
    ...props
  } = stripStyle(rawProps);
  const bare = bareProp || inherit;
  const f = useField();
  const el = useRef<HTMLTextAreaElement | null>(null);
  const setRefs = useCallback(
    (node: HTMLTextAreaElement | null) => {
      el.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  const resize = useCallback(() => {
    const node = el.current;
    if (!autoGrow || !node) return;
    node.style.height = "auto";
    let height = node.scrollHeight;
    let capped = false;
    if (maxRows) {
      const cs = getComputedStyle(node);
      const line = parseFloat(cs.lineHeight) || FALLBACK_LINE_HEIGHT;
      const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const max = line * maxRows + pad;
      if (height > max) {
        height = max;
        capped = true;
      }
    }
    node.style.height = `${height}px`;
    node.style.overflowY = capped ? "auto" : "hidden";
  }, [autoGrow, maxRows]);
  useLayoutEffect(resize, [resize, props.value]);
  const field = (
    <textarea
      ref={setRefs}
      id={f?.id}
      rows={bare || autoGrow ? 1 : 4}
      aria-describedby={f?.describedBy}
      aria-invalid={f?.invalid || undefined}
      required={f?.required}
      {...props}
      onInput={e => {
        resize();
        onInput?.(e);
      }}
      className={
        inherit
          ? cx(
              "m-0 block w-full resize-none border-0 bg-transparent p-0 font-[inherit] text-[length:inherit] leading-[inherit] tracking-[inherit]",
              "disabled:cursor-not-allowed disabled:opacity-60",
              ghost
                ? "text-transparent caret-ds-ink placeholder:text-ds-muted"
                : "text-[color:inherit] placeholder:text-current placeholder:opacity-40",
              quiet
                ? "focus:outline-none"
                : "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ds-accent",
              fill && "h-full",
            )
          : bare
            ? cx(
                BARE,
                "min-h-0 py-0",
                autoGrow ? "resize-none" : "resize-y",
                mono && "font-ds-mono",
              )
            : cx(
                CONTROL,
                autoGrow ? "resize-none py-ds-2" : "min-h-24 resize-y py-ds-2",
                border(Boolean(f?.invalid)),
                mono && "font-ds-mono",
              )
      }
    />
  );
  if (!counter || props.maxLength == null) return field;
  const length = String(props.value ?? "").length;
  return (
    <div className="flex w-full flex-col">
      {field}
      <div
        className={cx(
          "mt-ds-1 text-right ds-type-caption",
          length >= props.maxLength ? "text-ds-danger" : "text-ds-muted",
        )}
      >
        {length} / {props.maxLength}
      </div>
    </div>
  );
});
