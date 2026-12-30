import React, { useLayoutEffect, useRef, useState } from "react";

import { en } from "@constants";

import { Button, Input, Textarea } from "../v2";

import "./agentChat.css";

interface ChatComposerProps {
  onSend: (text: string) => void;
  onStop: () => void;
  isStreaming: boolean;
  disabled?: boolean;
  placeholder?: string;
  /**
   * Leave the box editable while a reply streams, so the next message can be drafted (it still
   * can't be sent until the reply lands). The character interview works this way; Builder and
   * Course Copilot lock the box until the turn ends.
   */
  editableWhileStreaming?: boolean;
  /** Drop the top border when the page draws one around a footer the composer sits in. */
  borderless?: boolean;
  /**
   * Links and documents (the Good Bots copilot): a link in the draft offers a button to add it, and
   * a document can be chosen or dropped on the box. The page decides what adding means.
   */
  attach?: ChatComposerAttach;
}

export interface ChatComposerAttach {
  /** The link a draft offers to add, with its button label; null when there is none. */
  linkIn: (draft: string) => { url: string; label: string } | null;
  onLink: (url: string) => void;
  onFile: (file: File) => void;
  accept: string;
  busy?: boolean;
  strings: { file: string; fileHelp: string; adding: string; drop: string };
}

/**
 * The free-text way in — shared by Builder, Course Copilot and the character interview. Most turns
 * are answered from a question card instead; this is for what the agent hasn't thought to ask, and
 * for edits, which is why the placeholder can be supplied per feature or session state.
 *
 * Enter sends, Shift+Enter adds a newline, and while a turn streams the button becomes Stop (the
 * partial text is kept and marked as stopped, never thrown away).
 */
export const ChatComposer: React.FC<ChatComposerProps> = ({
  onSend,
  onStop,
  isStreaming,
  disabled = false,
  placeholder,
  editableWhileStreaming = false,
  borderless = false,
  attach,
}) => {
  const [value, setValue] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const strings = en.agentChat.chat;
  const link = attach && !isStreaming ? attach.linkIn(value) : null;

  // The box grows with the draft (the stylesheet caps it at six lines, then it scrolls).
  useLayoutEffect(() => {
    const box = field.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight}px`;
  }, [value]);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || isStreaming || disabled) return;
    setValue("");
    onSend(trimmed);
  };

  const row = (
    <div
      className={
        borderless ? "ally-chat__composer" : "ally-chat__composer ally-chat__composer--bordered"
      }
    >
      <Textarea
        ref={field}
        id="agent-chat-composer"
        aria-label={strings.messageLabel}
        className="ally-chat__field"
        rows={1}
        value={value}
        onChange={event => setValue(event.target.value)}
        placeholder={placeholder ?? strings.placeholder}
        disabled={disabled || (isStreaming && !editableWhileStreaming)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            submit();
          }
        }}
      />
      {isStreaming ? (
        <Button variant="danger" className="ally-chat__send" onClick={onStop}>
          {strings.stop}
        </Button>
      ) : (
        <Button
          variant="primary"
          className="ally-chat__send"
          disabled={disabled || !value.trim()}
          onClick={submit}
        >
          {strings.send}
        </Button>
      )}
    </div>
  );

  if (!attach) return row;
  return (
    <div
      className={dragging ? "ally-chat__attach ally-chat__attach--over" : "ally-chat__attach"}
      onDragOver={event => {
        if (!Array.from(event.dataTransfer?.types ?? []).includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => {
        const file = event.dataTransfer?.files?.[0];
        setDragging(false);
        if (!file) return;
        event.preventDefault();
        if (!attach.busy && !disabled) attach.onFile(file);
      }}
      data-testid="composer-attach"
    >
      <div className="ally-chat__attach-row">
        <Button
          variant="ghost"
          className="ally-chat__btn"
          disabled={disabled || attach.busy || isStreaming}
          title={attach.strings.fileHelp}
          onClick={() => fileInput.current?.click()}
        >
          {attach.busy ? attach.strings.adding : attach.strings.file}
        </Button>
        {link && (
          <Button
            variant="secondary"
            className="ally-chat__btn"
            disabled={disabled || attach.busy}
            onClick={() => {
              attach.onLink(link.url);
              setValue(v => v.replace(link.url, "").trim());
            }}
          >
            {link.label}
          </Button>
        )}
        {dragging && <span className="ally-chat__drop">{attach.strings.drop}</span>}
        {/* The file picker itself: hidden, opened by the button above. */}
        <Input
          ref={fileInput}
          type="file"
          hidden
          accept={attach.accept}
          aria-label={attach.strings.file}
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) attach.onFile(file);
          }}
        />
      </div>
      {row}
    </div>
  );
};
