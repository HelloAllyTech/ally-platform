import React, { useCallback, useRef } from "react";

import { Upload } from "@carbon/icons-react";

import { Button } from "@components/design-system-v2/adapters/Button";
import { en } from "@constants";

import { DEFAULT_MAX_FILE_BYTES } from "./handbookStatus";

/**
 * The file chooser behind every "Add documents" button: Carbon's Button opens a visually hidden
 * input. The input is the browser's only way to open the system file dialog; it is never shown
 * and never styled. `accept` is a hint to the dialog, not the check: the upload hook checks the
 * extension itself, because a dropped file skips the dialog altogether.
 */
export const useFilePicker = (onFiles: (files: File[]) => void) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const open = useCallback(() => inputRef.current?.click(), []);

  const input = (
    <input
      ref={inputRef}
      type="file"
      multiple
      accept=".pdf,.epub,application/pdf,application/epub+zip"
      className="hidden"
      data-testid="handbook-file-input"
      aria-label={en.handbook.drop.zoneLabel}
      tabIndex={-1}
      onChange={event => {
        const picked = Array.from(event.target.files ?? []);
        // Cleared so choosing the same file again still fires a change.
        event.target.value = "";
        onFiles(picked);
      }}
    />
  );

  return { open, input };
};

interface DropZoneProps {
  onChoose: () => void;
}

/**
 * The big drop target of the first visit and of an empty Documents tab. Dropping works anywhere on
 * the page (`useFileDrop`); this is where the eye goes, with the one button and the promise that
 * the documents themselves are never kept. The hidden input is rendered once, by the page.
 */
export const DropZone: React.FC<DropZoneProps> = ({ onChoose }) => {
  const copy = en.handbook.drop;
  return (
    <section
      className="flex flex-col items-center gap-3 border border-dashed border-neutral-400 bg-neutral-50 px-6 py-10 text-center"
      aria-label={copy.zoneLabel}
      data-testid="handbook-dropzone"
    >
      <Upload size={32} aria-hidden className="text-typography-600" />
      <p className="text-lg text-typography-900">{copy.title}</p>
      <p className="text-sm text-typography-600">{copy.or}</p>
      <Button kind="primary" onClick={onChoose}>
        {copy.choose}
      </Button>
      <p className="text-xs text-typography-600">
        {copy.limits(Math.round(DEFAULT_MAX_FILE_BYTES / 1024 / 1024))}
      </p>
      <p className="max-w-[60ch] text-sm text-typography-700" data-testid="handbook-privacy-line">
        {copy.privacy}
      </p>
    </section>
  );
};
