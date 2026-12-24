import { useRef, type ReactNode } from "react";

import { Button, type ButtonSize, type ButtonVariant } from "./Button";

export interface FilePickerProps {
  /** The button text. */
  label: string;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  /** Forwarded to the hidden file input, so tests can reach it with `userEvent.upload`. */
  "data-testid"?: string;
}

/** The common "Choose file" button: a Button that opens a hidden native file input. For a drop
 *  zone use Upload. The input is reset after each pick so the same file can be chosen twice. */
export function FilePicker({
  label,
  accept,
  multiple,
  disabled,
  onFiles,
  variant = "secondary",
  size,
  icon,
  "data-testid": testId,
}: FilePickerProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        variant={variant}
        size={size}
        icon={icon}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        tabIndex={-1}
        aria-hidden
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
    </>
  );
}
