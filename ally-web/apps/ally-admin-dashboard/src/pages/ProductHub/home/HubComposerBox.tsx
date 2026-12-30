import React, { useCallback, useRef } from "react";

import { Button, Textarea } from "@ally-ui-mono/design-system";
import { useHubDictateMutation } from "@api/productHubIdeas";
import { DictationButton } from "@pages/ProductHub/dictation/DictationButton";

/**
 * The Hub's one composer box (chunk 10f): Home's and the idea page's are the same box. Type or
 * speak; Enter sends, Shift+Enter is a new line. Blank input is ignored [FP-3138], and the parent
 * keeps the words when a send fails. `note` is the short line under it: what sending does, or why
 * the box is off.
 */
export const HubComposerBox: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Spoken words, added to the box (editable) instead of sent. */
  onSpoken: (words: string) => void;
  onSend: () => void;
  placeholder: string;
  disabled?: boolean;
  busy?: boolean;
  sendLabel: string;
  /** Shown under the box while sending. */
  busyNote?: string;
  /** The quiet line under the box (what replying does, or why it's off). */
  note?: React.ReactNode;
  boxRef?: React.Ref<HTMLTextAreaElement>;
}> = ({
  id,
  label,
  value,
  onChange,
  onSpoken,
  onSend,
  placeholder,
  disabled = false,
  busy = false,
  sendLabel,
  busyNote,
  note,
  boxRef,
}) => {
  const [hubDictate] = useHubDictateMutation();
  const transport = useCallback((form: FormData) => hubDictate(form).unwrap(), [hubDictate]);
  const off = disabled || busy;
  // Live speech: the words so far show in the box after what was typed; the transcript that
  // arrives on stop replaces them (so nothing is added twice).
  const liveBase = useRef<string | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onLive = (words: string | null) => {
    if (words === null) {
      liveBase.current = valueRef.current;
      return;
    }
    if (liveBase.current === null || !words) return;
    onChange(appendSpoken(liveBase.current, words));
  };
  const onFinal = (words: string) => {
    const base = liveBase.current;
    liveBase.current = null;
    if (base === null) onSpoken(words);
    else onChange(appendSpoken(base, words));
  };
  return (
    <div className="flex flex-col gap-1.5">
      <form
        onSubmit={event => {
          event.preventDefault();
          onSend();
        }}
        className={`flex items-end gap-2 border border-border-light border-b-primary-500 p-2 [border-bottom-width:2px] has-[textarea:focus-visible]:outline has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-primary-500 ${
          disabled ? "bg-background-secondary" : "bg-white"
        }`}
      >
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        {/* The form draws the box, so the field inside it has no border or
            focus ring of its own; the ring goes round the form. */}
        <div className="min-w-0 flex-1 self-center px-1 [&_textarea:focus-visible]:outline-none">
          <Textarea
            bare
            autoGrow
            maxRows={8}
            id={id}
            ref={boxRef}
            rows={2}
            value={value}
            disabled={off}
            placeholder={placeholder}
            onChange={event => onChange(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                onSend();
              }
            }}
          />
        </div>
        <DictationButton
          onText={onFinal}
          onLive={onLive}
          size="composer"
          transport={transport}
          disabled={off}
          large={false}
          boxLabel={label}
        />
        {/* Its own box, so a narrow composer never squeezes it; the mic is the same 48 px. */}
        <span className="flex shrink-0">
          <Button
            type="submit"
            size="lg"
            iconOnly
            aria-label={sendLabel}
            disabled={off || !value.trim()}
            icon={
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            }
          />
        </span>
      </form>
      {busy && busyNote ? (
        <p role="status" className="m-0 text-sm text-typography-700">
          {busyNote}
        </p>
      ) : note ? (
        <div className="m-0 text-xs text-typography-700">{note}</div>
      ) : null}
    </div>
  );
};

/** Spoken words go after what's already typed, with a space between. */
export const appendSpoken = (prev: string, words: string) =>
  prev && !/\s$/.test(prev) ? `${prev} ${words}` : `${prev}${words}`;
