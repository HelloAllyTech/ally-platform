import { FC, useRef, useState } from "react";

import { ImagePlus, Upload, X } from "lucide-react";

import { LandingImageUploader } from "./types";
import { cx } from "../../lib/cx";
import { Button } from "../Button";
import { FileInput, type FileInputHandle } from "../FileInput";

interface EditableImageProps {
  src: string | null;
  alt: string;
  editable: boolean;
  /** Called with the new address, or null when the image is removed. */
  onChange: (next: string | null) => void;
  onUpload?: LandingImageUploader;
  /** What the empty slot says while editing, for example "Add a hero image". */
  emptyLabel: string;
  className?: string;
  /** The image as the page shows it, so a wider or rounder frame can be styled. */
  imageClassName?: string;
  /** Hide the cross: for an image the page cannot do without. */
  removable?: boolean;
  /** For a slot too small for words (an avatar): the empty slot is an icon named by `emptyLabel`. */
  compact?: boolean;
}

const ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml";

/**
 * An image with its own controls. Hover shows a cross (remove) and an upload
 * (replace) button; an empty slot becomes an "add" target while editing. As a
 * visitor sees the page it is just the image, or nothing.
 */
export const EditableImage: FC<EditableImageProps> = ({
  src,
  alt,
  editable,
  onChange,
  onUpload,
  emptyLabel,
  className,
  imageClassName,
  removable = true,
  compact = false,
}) => {
  const input = useRef<FileInputHandle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!editable) {
    return src ? (
      <span className={className}>
        <img className={imageClassName} src={src} alt={alt} />
      </span>
    ) : null;
  }

  const pick = async ([file]: File[]) => {
    if (!file || !onUpload) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await onUpload(file));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The upload did not work");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span
      className={cx("group/img relative inline-block", busy && "opacity-60", className)}
      data-busy={busy}
    >
      {src ? (
        <img className={imageClassName} src={src} alt={alt} />
      ) : (
        <Button
          variant="secondary"
          size="sm"
          wrap
          iconOnly={compact}
          aria-label={compact ? emptyLabel : undefined}
          icon={compact ? <ImagePlus aria-hidden /> : undefined}
          onClick={() => input.current?.open()}
          disabled={busy || !onUpload}
        >
          {busy ? "Uploading…" : emptyLabel}
        </Button>
      )}
      {src && (
        <span className="absolute right-0 top-0 flex gap-ds-1 opacity-0 group-focus-within/img:opacity-100 group-hover/img:opacity-100">
          <Button
            variant="secondary"
            size="xs"
            iconOnly
            aria-label={`Replace image: ${emptyLabel}`}
            title="Replace"
            icon={<Upload aria-hidden />}
            onClick={() => input.current?.open()}
            disabled={busy || !onUpload}
          />
          {removable && (
            <Button
              variant="secondary"
              size="xs"
              iconOnly
              aria-label={`Remove image: ${emptyLabel}`}
              title="Remove"
              icon={<X aria-hidden />}
              onClick={() => onChange(null)}
              disabled={busy}
            />
          )}
        </span>
      )}
      <FileInput ref={input} accept={ACCEPT} onFiles={pick} />
      {error && (
        <span className="ds-type-caption mt-ds-1 block text-ds-danger" role="alert">
          {error}
        </span>
      )}
    </span>
  );
};
