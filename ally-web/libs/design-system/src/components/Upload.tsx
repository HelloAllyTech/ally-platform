import { useId, useRef, useState } from "react";

import { UploadCloud } from "lucide-react";

import { cx } from "../lib/cx";

export interface UploadProps {
  label: string;
  accept?: string;
  multiple?: boolean;
  /** Bytes. Files over this are rejected with `onReject`. */
  maxSize?: number;
  onFiles: (files: File[]) => void;
  onReject?: (file: File, reason: "too-large" | "wrong-type") => void;
}

const matches = (f: File, accept?: string) =>
  !accept ||
  accept
    .split(",")
    .map(s => s.trim())
    .some(a =>
      a.startsWith(".")
        ? f.name.toLocaleLowerCase().endsWith(a.toLocaleLowerCase())
        : a.endsWith("/*")
          ? f.type.startsWith(a.slice(0, -1))
          : f.type === a,
    );

/** Drop zone that is also a real file button, so keyboard and touch users are not left out. */
export function Upload({ label, accept, multiple, maxSize, onFiles, onReject }: UploadProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (list: FileList | null) => {
    const ok: File[] = [];
    Array.from(list ?? []).forEach(f => {
      if (!matches(f, accept)) onReject?.(f, "wrong-type");
      else if (maxSize && f.size > maxSize) onReject?.(f, "too-large");
      else ok.push(f);
    });
    if (ok.length) onFiles(ok);
  };
  return (
    <div
      onDragOver={e => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
      className={cx(
        "flex flex-col items-center gap-ds-2 rounded-ds-card border border-dashed p-ds-8 text-center transition-colors duration-ds-base",
        over ? "border-ds-accent bg-ds-accent-soft" : "border-ds-line-strong bg-ds-surface",
      )}
    >
      <UploadCloud aria-hidden className="h-6 w-6 text-ds-muted" />
      <label
        htmlFor={id}
        className="ds-type-label cursor-pointer text-ds-accent underline underline-offset-4"
      >
        {label}
      </label>
      <p className="ds-type-caption text-ds-muted">or drop {multiple ? "files" : "a file"} here</p>
      <input
        ref={input}
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={e => {
          take(e.target.files);
          e.target.value = "";
        }}
        className="sr-only"
      />
    </div>
  );
}
