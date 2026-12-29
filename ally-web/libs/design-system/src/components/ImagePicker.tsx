import { useRef } from "react";

import { Trash2, UploadCloud } from "lucide-react";

import { Button } from "./Button";
import { FileInput, type FileInputHandle } from "./FileInput";
import { Image } from "./Image";
import { cx } from "../lib/cx";

export interface ImagePickerProps {
  /** The picture now chosen; empty shows an upload icon instead. */
  src?: string;
  /** `circle` for a person's picture, `square` for a logo or cover. */
  shape?: "circle" | "square";
  title: string;
  hint?: string;
  /** The button under the title, e.g. "Upload". */
  buttonLabel: string;
  /** Names the remove button on the picture, e.g. "Remove image". */
  removeLabel: string;
  /** File types the chooser offers. */
  accept?: string;
  disabled?: boolean;
  onFile: (file: File) => void;
  onRemove: () => void;
  /** Forwarded to the hidden file input, so tests can reach it with `userEvent.upload`. */
  "data-testid"?: string;
}

/**
 * A picture slot with its title, a hint and an upload button: click the picture or the button to
 * choose a file, hover the picture to remove it. It only shows and reports; checking and sending
 * the file is the caller's job (`useImageUpload` in `@ally-ui-mono/shared` does it).
 */
export function ImagePicker({
  src,
  shape = "square",
  title,
  hint,
  buttonLabel,
  removeLabel,
  accept = "image/jpeg,image/png",
  disabled = false,
  onFile,
  onRemove,
  "data-testid": testId,
}: ImagePickerProps) {
  const input = useRef<FileInputHandle>(null);
  const round = shape === "circle";
  return (
    <div className="flex gap-ds-5">
      <div
        onClick={() => {
          if (!disabled) input.current?.open();
        }}
        className={cx(
          "group relative flex h-[120px] w-[120px] shrink-0 cursor-pointer items-center justify-center overflow-hidden border-2 text-ds-muted",
          round
            ? "rounded-ds-full border-ds-line"
            : "rounded-ds-control border-dashed border-ds-line-strong",
        )}
      >
        {src ? (
          <>
            <Image src={src} alt={title} />
            <span
              aria-hidden
              className="absolute inset-0 bg-ds-ink opacity-0 transition-opacity duration-ds-fast group-hover:opacity-40 group-focus-within:opacity-40"
            />
            <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-ds-fast group-hover:opacity-100 group-focus-within:opacity-100">
              <Button
                variant="secondary"
                size="sm"
                iconOnly
                aria-label={removeLabel}
                icon={<Trash2 aria-hidden />}
                disabled={disabled}
                onClick={e => {
                  e.stopPropagation();
                  onRemove();
                }}
              />
            </span>
          </>
        ) : (
          <UploadCloud aria-hidden className="h-8 w-8" />
        )}
      </div>
      <div className="flex flex-col items-start gap-ds-2">
        <span className="ds-type-label text-ds-ink">{title}</span>
        {hint ? <span className="max-w-[10rem] ds-type-caption text-ds-muted">{hint}</span> : null}
        <Button
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={() => input.current?.open()}
        >
          {buttonLabel}
        </Button>
      </div>
      <FileInput
        ref={input}
        accept={accept}
        disabled={disabled}
        data-testid={testId}
        onFiles={files => onFile(files[0])}
      />
    </div>
  );
}
