import { useState } from "react";

import { cx } from "../lib/cx";

export type ImageFit = "cover" | "contain";
export type ImageShape = "square" | "rounded" | "circle";

const FIT: Record<ImageFit, string> = { cover: "object-cover", contain: "object-contain" };
const SHAPE: Record<ImageShape, string> = {
  square: "",
  rounded: "rounded-ds-control",
  circle: "rounded-ds-full",
};

export interface ImageProps {
  src: string;
  /** Describes the picture; pass "" when it is purely decorative. */
  alt?: string;
  /** `cover` (default) crops to fill the box; `contain` shows the whole picture. */
  fit?: ImageFit;
  /** Corner style: `square` (default), `rounded` (the system's control radius) or `circle`. */
  shape?: ImageShape;
  /** Shown in place of the picture when `src` is empty or fails to load. */
  fallbackText?: string;
  /** Pass `eager` for a picture that is on screen at first paint. Lazy by default. */
  loading?: "lazy" | "eager";
  "data-testid"?: string;
}

/**
 * A picture that fills the box its parent gives it (the parent sets the size). When the address is
 * empty or the file fails to load, a quiet placeholder with `fallbackText` takes its place.
 */
export function Image({
  src,
  alt,
  fit = "cover",
  shape = "square",
  fallbackText = "Image not available",
  loading = "lazy",
  "data-testid": testId,
}: ImageProps) {
  // The address that failed: a new address gets a fresh try.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc !== src && src?.length > 0) {
    return (
      <img
        data-testid={testId}
        src={src}
        alt={alt}
        loading={loading}
        onError={() => setFailedSrc(src)}
        className={cx("block h-full w-full", FIT[fit], SHAPE[shape])}
      />
    );
  }
  return (
    <div
      data-testid={testId}
      className={cx(
        "flex h-full w-full items-center justify-center bg-ds-sunken text-center text-ds-muted ds-type-caption",
        SHAPE[shape],
      )}
    >
      <span>{fallbackText}</span>
    </div>
  );
}
