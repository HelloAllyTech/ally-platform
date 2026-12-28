import { forwardRef, useImperativeHandle, useRef } from "react";

export interface FileInputHandle {
  /** Opens the browser's file chooser. Call it from a click or key handler. */
  open: () => void;
}

export interface FileInputProps {
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  "aria-label"?: string;
  /** Forwarded to the hidden input, so tests can reach it with `userEvent.upload`. */
  "data-testid"?: string;
}

/** A hidden native file input for callers that open the chooser from their own UI (a menu item,
 *  a drop zone, a toolbar button): hold a ref and call `ref.current.open()`. It renders nothing
 *  visible. The input is reset after each pick so the same file can be chosen twice. */
export const FileInput = forwardRef<FileInputHandle, FileInputProps>(
  (
    { accept, multiple, disabled, onFiles, "aria-label": ariaLabel, "data-testid": testId },
    ref,
  ) => {
    const input = useRef<HTMLInputElement>(null);
    useImperativeHandle(ref, () => ({ open: () => input.current?.click() }), []);
    return (
      <input
        ref={input}
        type="file"
        hidden
        tabIndex={-1}
        aria-hidden
        aria-label={ariaLabel}
        data-testid={testId}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={e => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    );
  },
);
