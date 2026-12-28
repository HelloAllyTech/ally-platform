import React, { useState } from "react";

import { Send, Square } from "lucide-react";

import { Button, Textarea } from "@ally-ui-mono/design-system";
import { characterInterviewStrings as strings } from "@constants";

interface ChatComposerProps {
  onSend: (message: string) => void;
  onStop: () => void;
  isStreaming: boolean;
  disabled?: boolean;
}

/** Pinned composer: Enter sends, Shift+Enter adds a newline, Stop aborts. */
export const ChatComposer: React.FC<ChatComposerProps> = ({
  onSend,
  onStop,
  isStreaming,
  disabled = false,
}) => {
  const [value, setValue] = useState("");

  const send = () => {
    const trimmed = value.trim();
    if (!trimmed || isStreaming || disabled) return;
    setValue("");
    onSend(trimmed);
  };

  return (
    <div className="flex items-end gap-2 border-t border-border-light pt-3">
      <div className="flex-1 min-w-0">
        <Textarea
          id="character-interview-composer"
          aria-label={strings.placeholder}
          value={value}
          onChange={event => setValue(event.target.value)}
          placeholder={strings.placeholder}
          disabled={disabled}
          rows={2}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
        />
      </div>
      {isStreaming ? (
        <div className="shrink-0">
          <Button
            variant="secondary"
            size="md"
            icon={<Square aria-hidden fill="currentColor" />}
            onClick={onStop}
          >
            {strings.stop}
          </Button>
        </div>
      ) : (
        <div className="shrink-0">
          <Button
            variant="primary"
            size="md"
            icon={<Send aria-hidden />}
            disabled={disabled || !value.trim()}
            onClick={send}
          >
            {strings.send}
          </Button>
        </div>
      )}
    </div>
  );
};
